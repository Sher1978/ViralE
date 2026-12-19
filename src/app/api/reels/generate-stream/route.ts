import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { CREDIT_COSTS, deductCredits, refundCredits } from '@/lib/credits';
import { getExpertProfile } from '@/lib/experts/expertService';
import { SYSTEM_SCRIPT_TEMPLATES } from '@/lib/reels/systemTemplates';
import {
  extractProfileHighlights,
  generateReelsScriptWithProgress,
  selectOptimalStrategy,
  type ReelsProgressEvent,
} from '@/lib/ai/reelsEngine';
import type { AngleCell, HuntStage, ScriptTemplate } from '@/lib/types/expertProfile';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

async function loadTemplatesPool(supabase: any): Promise<ScriptTemplate[]> {
  try {
    const { data } = await supabase
      .from('script_templates')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);
    if (Array.isArray(data) && data.length > 0) {
      return [...(data as ScriptTemplate[]), ...SYSTEM_SCRIPT_TEMPLATES];
    }
  } catch {
    // Fallback to system templates if table is missing
  }
  return SYSTEM_SCRIPT_TEMPLATES;
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const topic = String(body?.topic || '').trim();
  if (!topic) {
    return NextResponse.json(
      { success: false, error: 'Укажите или надиктуйте тему ролика.' },
      { status: 400 }
    );
  }

  let user: any;
  let supabase: any;
  try {
    const auth = await getAuthContext();
    user = auth.user;
    supabase = auth.supabase;
  } catch {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const expertId: string | undefined = body?.expertId;
  const rawOverrides = body?.overrides || {};
  const huntOverride =
    rawOverrides.huntStage >= 1 && rawOverrides.huntStage <= 5
      ? (Number(rawOverrides.huntStage) as HuntStage)
      : null;
  const angleOverride = rawOverrides.angleCell ? (String(rawOverrides.angleCell) as AngleCell) : null;
  const templateOverride = rawOverrides.templateId ? String(rawOverrides.templateId) : null;
  const durationOverride = [15, 30, 45, 60].includes(Number(rawOverrides.durationSec))
    ? (Number(rawOverrides.durationSec) as 15 | 30 | 45 | 60)
    : null;

  const [{ data: profile }, expert, templatesPool] = await Promise.all([
    supabase
      .from('profiles')
      .select('synthetic_training_data, content_language, credits_balance')
      .eq('id', user.id)
      .single(),
    getExpertProfile(supabase, user.id, expertId),
    loadTemplatesPool(supabase),
  ]);

  const locale = body?.locale || profile?.content_language || 'ru';
  const apiKey =
    (profile?.synthetic_training_data as any)?.gemini_api_key ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        error:
          locale === 'en'
            ? 'GEMINI_API_KEY is not configured (add it in Profile → BYOK).'
            : 'Не настроен GEMINI_API_KEY (укажите ключ в Профиль → BYOK).',
      },
      { status: 400 }
    );
  }

  const cost = CREDIT_COSTS.GENERATE_SCRIPT;
  let chargedUserId: string | null = null;
  let chargedAmount = 0;

  if (cost > 0) {
    try {
      await deductCredits(
        supabaseAdmin,
        user.id,
        cost,
        'SCRIPT_GEN',
        body?.projectId
      );
      chargedUserId = user.id;
      chargedAmount = cost;
    } catch (e: any) {
      if (e?.message === 'INSUFFICIENT_CREDITS') {
        return NextResponse.json(
          {
            success: false,
            error:
              locale === 'en'
                ? 'Insufficient credits to generate a script.'
                : 'Недостаточно кредитов для генерации сценария.',
            code: 'INSUFFICIENT_CREDITS',
          },
          { status: 402 }
        );
      }
      return NextResponse.json(
        { success: false, error: e?.message || 'Credit deduction failed' },
        { status: 500 }
      );
    }
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ReelsProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // Client disconnected
        }
      };

      try {
        // Stage 1: Profile ingestion
        const highlights = extractProfileHighlights(expert, locale);
        send({
          stage: 'profile',
          message:
            locale === 'en'
              ? `Connected expert portrait (${expert.completeness_score}%)`
              : `Подключил портрет эксперта (${expert.completeness_score}%)`,
          highlights,
          completeness: expert.completeness_score || 0,
        });

        // Stage 2: Auto-Director selects optimal Hunt x TRIZ 3x3 x Template x Duration
        const strategy = await selectOptimalStrategy(
          topic,
          expert,
          templatesPool,
          {
            huntStage: huntOverride,
            angleCell: angleOverride,
            templateId: templateOverride,
            durationSec: durationOverride,
          },
          apiKey,
          locale
        );

        send({ stage: 'strategy', plan: strategy });

        const selectedTemplate =
          templatesPool.find((t) => t.id === strategy.templateId || t.slug === strategy.templateId) ||
          SYSTEM_SCRIPT_TEMPLATES[0];

        // Stage 3-5: Draft + Hooks + Critic + Auto-Polish
        const script = await generateReelsScriptWithProgress(
          {
            topic,
            huntStage: strategy.huntStage,
            angleCell: strategy.angleCell,
            templateId: selectedTemplate.id,
            durationSec: strategy.durationSec,
            locale,
          },
          expert,
          selectedTemplate,
          apiKey,
          send,
          strategy.reason
        );

        // Stage 6: Persist project & version
        send({
          stage: 'saving',
          message:
            locale === 'en'
              ? 'Saving script to your studio...'
              : 'Сохраняю сценарий в студию...',
        });

        const scriptDataPayload = {
          hook: script.hook,
          body: script.body,
          triz_inversion: script.triz_inversion,
          cta: script.cta,
          broll_prompt: script.broll_prompt,
          social_post: script.social_post,
          hook_variants: script.hookVariants,
          critic: script.critic,
          hunt_stage: script.huntStage,
          angle_cell: script.angleCell,
          template_name: script.templateName,
          strategy_reason: strategy.reason,
        };

        let projectId = body?.projectId as string | undefined;
        if (!projectId) {
          const baseInsert: Record<string, any> = {
            user_id: user.id,
            title: script.title,
            status: 'scripting',
            input_source: topic,
          };
          const extendedInsert = {
            ...baseInsert,
            expert_profile_id: expert.id,
            hunt_stage: strategy.huntStage,
            angle_cell: strategy.angleCell,
            duration_sec: strategy.durationSec,
            critic_score: script.critic.overallScore,
            critic_notes: script.critic,
          };

          let projRes = await supabase.from('projects').insert(extendedInsert).select('id').single();
          if (projRes.error) {
            projRes = await supabase.from('projects').insert(baseInsert).select('id').single();
          }
          if (projRes.data?.id) projectId = projRes.data.id;
        }

        let versionId: string | undefined;
        if (projectId) {
          const { count } = await supabase
            .from('project_versions')
            .select('id', { count: 'exact', head: true })
            .eq('project_id', projectId);

          const { data: ver } = await supabase
            .from('project_versions')
            .insert({
              project_id: projectId,
              script_data: scriptDataPayload,
              version_label: `v${(count || 0) + 1}`,
            })
            .select('id')
            .single();
          versionId = ver?.id;
        }

        send({
          stage: 'done',
          script,
          projectId: projectId || null,
          versionId: versionId || null,
          creditsCharged: chargedAmount,
          strategy,
        });
      } catch (error: any) {
        if (chargedUserId && chargedAmount > 0) {
          await refundCredits(
            supabaseAdmin,
            chargedUserId,
            chargedAmount,
            'Авто-возврат: ошибка потоковой генерации Reels Studio'
          ).catch(() => {});
        }
        send({
          stage: 'error',
          error:
            error?.message ||
            (locale === 'en' ? 'Generation failed' : 'Ошибка генерации сценария'),
        });
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
