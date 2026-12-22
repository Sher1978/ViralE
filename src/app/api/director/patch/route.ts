import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { getAuthContext } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { deductCredits, refundCredits } from '@/lib/credits';
import { getOperationCost } from '@/lib/pricing';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import { getAnthropicClient } from '@/lib/ai/anthropic';
import { getProviderKeyPool, reportPaidModelFallback, runWithKeyPool } from '@/lib/ai/keyPool';
import { compactLearnedRules } from '@/lib/skills/skillService';
import { validateAndFixTimeline } from '@/lib/timeline/qaValidator';
import type { LearnedRule, LearnedRuleCategory } from '@/lib/types/montageSkill';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let chargedUserId: string | null = null;
  let chargedAmount = 0;

  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const timeline = body?.timeline as ViraliTimeline;
    const timestampSec = Number(body?.timestampSec) || 0;
    const userNote = String(body?.userNote || '').trim();
    const sceneId = body?.sceneId ? String(body.sceneId) : undefined;
    const saveAsLearnedRule = Boolean(body?.saveAsLearnedRule);
    const skillId = body?.skillId ? String(body.skillId) : timeline?.skillId;
    const projectId = body?.projectId ? String(body.projectId) : undefined;

    if (!timeline || !userNote) {
      return NextResponse.json({ success: false, error: 'timeline and userNote are required' }, { status: 400 });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('tier')
      .eq('id', user.id)
      .single();

    const cost = getOperationCost('director_patch', profile?.tier);
    if (cost > 0) {
      await deductCredits(supabaseAdmin, user.id, cost, 'DIRECTOR_PATCH', projectId);
      chargedUserId = user.id;
      chargedAmount = cost;
    }

    // Isolate only elements near timestampSec ± 2.0s or matching sceneId
    const windowStart = Math.max(0, timestampSec - 2.0);
    const windowEnd = Math.min(timeline.durationSec, timestampSec + 2.5);

    const affectedOverlays = (timeline.overlayScenes || []).filter(
      (o) => o.id === sceneId || (o.endSec >= windowStart && o.startSec <= windowEnd)
    );
    const affectedCuts = (timeline.cameraTrack || []).filter(
      (c) => c.startSec + c.durationSec >= windowStart && c.startSec <= windowEnd
    );

    const prompt = `Ты — точечный редактор таймлайна ViraliTimeline.
Пользователь оставил правку на секунде ${timestampSec.toFixed(2)}s: "${userNote}".

ТЕКУЩИЕ ЭЛЕМЕНТЫ В ЭТОМ ОКНЕ:
overlayScenes: ${JSON.stringify(affectedOverlays)}
cameraTrack: ${JSON.stringify(affectedCuts)}

ЗАДАЧА:
1. Измени ТОЛЬКО элементы в этом окне согласно правке пользователя (остальной ролик не трогается). Если нужно, добавь новый overlayScene на [${Math.max(0, timestampSec).toFixed(2)}, ${Math.min(timeline.durationSec, timestampSec + 3).toFixed(2)}].
2. Сформулируй краткое универсальное правило на будущее (1 предложение на русском), чтобы больше не повторять ошибку, и выбери категорию ("layout" | "typography" | "pacing" | "audio" | "broll" | "colors").

Верни СТРОГО JSON:
{
  "patchedOverlays": [...],
  "patchedCameraCuts": [...],
  "learnedRule": { "rule": "...", "category": "layout" }
}`;

    let parsed: any = null;
    const freeErrors: string[] = [];

    // 1. Free Gemini Pool
    if (getProviderKeyPool('gemini').length > 0) {
      try {
        const { result } = await runWithKeyPool({
          provider: 'gemini',
          tier: 'free',
          operation: 'Патч сцены (Gemini)',
          userId: user.id,
          fn: async (apiKey) => {
            const ai = new GoogleGenAI({ apiKey });
            const modelName = normalizeModelName(getCandidateModels('fast')[0]);
            const res = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: { responseMimeType: 'application/json', temperature: 0.3 },
            });
            return JSON.parse((res.text || '{}').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
          },
        });
        parsed = result;
      } catch (err: any) {
        freeErrors.push(`Gemini: ${err?.message || err}`);
      }
    }

    // 2. Free Groq Pool
    if (!parsed && getProviderKeyPool('groq').length > 0) {
      try {
        const { result } = await runWithKeyPool({
          provider: 'groq',
          tier: 'free',
          operation: 'Патч сцены (Groq)',
          userId: user.id,
          fn: async (apiKey) => {
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [{ role: 'user', content: prompt }],
                response_format: { type: 'json_object' },
                temperature: 0.3,
              }),
            });
            if (!res.ok) {
              const err: any = new Error(`Groq (${res.status})`);
              err.status = res.status;
              throw err;
            }
            const json = await res.json();
            return JSON.parse((json.choices?.[0]?.message?.content || '{}').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
          },
        });
        parsed = result;
      } catch (err: any) {
        freeErrors.push(`Groq: ${err?.message || err}`);
      }
    }

    // 3. Paid Claude Fallback
    if (!parsed && getProviderKeyPool('anthropic').length > 0) {
      reportPaidModelFallback({
        operation: 'Патч сцены (Director Patch)',
        freeProvider: 'Gemini + Groq',
        paidProvider: 'Anthropic Claude',
        paidModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
        reason: freeErrors.join(' | ') || 'Бесплатные ключи не настроены',
        userId: user.id,
      });

      const { result } = await runWithKeyPool({
        provider: 'anthropic',
        tier: 'paid',
        operation: 'Патч сцены (Claude fallback)',
        userId: user.id,
        fn: async (apiKey) => {
          const anthropic = getAnthropicClient(apiKey);
          const msg = await anthropic.messages.create({
            model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
            max_tokens: 1500,
            messages: [{ role: 'user', content: prompt }],
          });
          const text = msg.content[0]?.type === 'text' ? msg.content[0].text : '{}';
          return JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
        },
      });
      parsed = result;
    }

    if (!parsed) {
      throw new Error(freeErrors.join(' | ') || 'No AI keys available for scene patch');
    }

    const affectedOverlayIds = new Set(affectedOverlays.map((o) => o.id));
    const untouchedOverlays = (timeline.overlayScenes || []).filter((o) => !affectedOverlayIds.has(o.id));
    const patchedOverlays = Array.isArray(parsed.patchedOverlays) ? parsed.patchedOverlays : affectedOverlays;

    const affectedCutIds = new Set(affectedCuts.map((c) => c.id));
    const untouchedCuts = (timeline.cameraTrack || []).filter((c) => !affectedCutIds.has(c.id));
    const patchedCuts = Array.isArray(parsed.patchedCameraCuts) ? parsed.patchedCameraCuts : affectedCuts;

    const updatedTimeline = validateAndFixTimeline(
      {
        ...timeline,
        overlayScenes: [...untouchedOverlays, ...patchedOverlays].sort((a, b) => a.startSec - b.startSec),
        cameraTrack: [...untouchedCuts, ...patchedCuts].sort((a, b) => a.startSec - b.startSec),
      },
      undefined,
      { applyAnticipation: false }
    );

    // Save learned rule into user_montage_skills if requested and skill is user-owned
    let savedRule: LearnedRule | null = null;
    if (saveAsLearnedRule && skillId && !skillId.startsWith('preset_')) {
      const ruleText = String(parsed?.learnedRule?.rule || userNote).trim();
      const cat: LearnedRuleCategory = ['layout', 'typography', 'pacing', 'audio', 'broll', 'colors'].includes(
        parsed?.learnedRule?.category
      )
        ? parsed.learnedRule.category
        : 'layout';

      const { data: skill } = await supabase
        .from('user_montage_skills')
        .select('id, learned_rules')
        .eq('id', skillId)
        .eq('user_id', user.id)
        .single();

      if (skill) {
        savedRule = {
          id: crypto.randomUUID(),
          date: new Date().toISOString().slice(0, 10),
          rule: ruleText,
          category: cat,
          sourceProjectId: projectId,
        };
        const nextRules = compactLearnedRules([...(skill.learned_rules || []), savedRule], 30);
        await supabase
          .from('user_montage_skills')
          .update({ learned_rules: nextRules, updated_at: new Date().toISOString() })
          .eq('id', skillId)
          .eq('user_id', user.id);
      }
    }

    return NextResponse.json({
      success: true,
      timeline: updatedTimeline,
      savedRule,
      creditsCharged: chargedAmount,
    });
  } catch (error: any) {
    if (chargedUserId && chargedAmount > 0) {
      await refundCredits(supabaseAdmin, chargedUserId, chargedAmount, 'Авто-возврат: ошибка патча сцены').catch(() => {});
    }
    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json({ success: false, error: 'Недостаточно кредитов для правки' }, { status: 402 });
    }
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
