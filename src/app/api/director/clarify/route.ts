import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getAuthContext } from '@/lib/auth';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import { getProviderKeyPool, runWithKeyPool } from '@/lib/ai/keyPool';
import { getSkillWithAssets } from '@/lib/skills/skillService';

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();
    const words = Array.isArray(body?.words) ? body.words : [];
    const inputMode = body?.inputMode || 'talking_head';
    const skillId = body?.skillId;

    const { skill, brandAssets } = await getSkillWithAssets(supabase, user.id, skillId);
    const transcriptText = words.map((w: any) => w.word || w.text || '').join(' ').slice(0, 1800);

    const fallbackQuestions = [
      {
        id: 'hook_accent',
        question: 'На чём сделать главный визуальный акцент в первые 3 секунды?',
        options: [
          { id: 'stat_or_quote', label: 'Крупная цитата или цифра + Punch Zoom', recommended: true },
          { id: 'clean_speaker', label: 'Только спикер и динамичные субтитры' },
          { id: 'broll_hook', label: 'Яркий B-Roll поверх первых слов' },
        ],
      },
      {
        id: 'assets_usage',
        question: brandAssets.length > 0
          ? `У вас загружено ${brandAssets.length} брендовых ассетов. Вплести их в ролик?`
          : 'Какой тип B-Roll перебивок использовать для динамики?',
        options: brandAssets.length > 0
          ? [
              { id: 'use_brand_assets', label: 'Да, обязательно показать мои материалы', recommended: true },
              { id: 'stocks_only', label: 'Только стоки / инфографика' },
            ]
          : [
              { id: 'stocks_and_motion', label: 'Стоковое видео + моушн-карточки', recommended: true },
              { id: 'motion_only', label: 'Только чистая типографика и графики' },
            ],
      },
      {
        id: 'music_mood',
        question: 'Добавить фоновую музыку с авто-приглушением под голос?',
        options: [
          { id: 'ducking_on', label: 'Да, лёгкий фоновый бит (-18 dB)', recommended: true },
          { id: 'voice_sfx_only', label: 'Только голос + звуковые эффекты (SFX)' },
        ],
      },
    ];

    if (!transcriptText || (getProviderKeyPool('gemini').length === 0 && getProviderKeyPool('groq').length === 0)) {
      return NextResponse.json({ success: true, questions: fallbackQuestions });
    }

    const prompt = `Ты — ассистент режиссёра монтажа (правило Don't Guess).
Скилл: "${skill.name}", режим: ${inputMode}, брендовых ассетов: ${brandAssets.length}.
Текст ролика: "${transcriptText}"

Сформулируй 2-3 коротких уточняющих вопроса с 2-3 вариантами ответа (первый вариант пометь recommended: true), чтобы монтаж сразу попал в цель.
Верни СТРОГО JSON: {"questions": [{"id": "...", "question": "...", "options": [{"id": "...", "label": "...", "recommended": true}]}]}`;

    if (getProviderKeyPool('gemini').length > 0) {
      try {
        const { result: parsed } = await runWithKeyPool({
          provider: 'gemini',
          tier: 'free',
          operation: 'Уточняющие вопросы (Gemini)',
          userId: user.id,
          fn: async (apiKey) => {
            const ai = new GoogleGenAI({ apiKey });
            const modelName = normalizeModelName(getCandidateModels('fast')[0]);
            const res = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: { responseMimeType: 'application/json', temperature: 0.4 },
            });
            return JSON.parse((res.text || '{}').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
          },
        });
        if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          return NextResponse.json({ success: true, questions: parsed.questions.slice(0, 3) });
        }
      } catch { /* try Groq next */ }
    }

    if (getProviderKeyPool('groq').length > 0) {
      try {
        const { result: parsed } = await runWithKeyPool({
          provider: 'groq',
          tier: 'free',
          operation: 'Уточняющие вопросы (Groq)',
          userId: user.id,
          fn: async (apiKey) => {
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [{ role: 'user', content: prompt }],
                response_format: { type: 'json_object' },
                temperature: 0.4,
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
        if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          return NextResponse.json({ success: true, questions: parsed.questions.slice(0, 3) });
        }
      } catch { /* fallback gracefully */ }
    }

    return NextResponse.json({ success: true, questions: fallbackQuestions });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
