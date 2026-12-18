import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { CREDIT_COSTS, deductCredits, refundCredits } from '@/lib/credits';
import { getExpertProfile } from '@/lib/experts/expertService';
import { SYSTEM_SCRIPT_TEMPLATES } from '@/lib/reels/systemTemplates';
import {
  generateContentSprint,
  generateHookVariants,
  generateReelsScript,
  rewriteReelsScript,
} from '@/lib/ai/reelsEngine';
import type { AngleCell, HuntStage, ScriptTemplate } from '@/lib/types/expertProfile';

export const maxDuration = 60;

async function resolveTemplate(
  supabase: any,
  templateId?: string | null
): Promise<ScriptTemplate | null> {
  if (!templateId) return SYSTEM_SCRIPT_TEMPLATES[0];

  const sysMatch = SYSTEM_SCRIPT_TEMPLATES.find(
    (t) => t.id === templateId || t.slug === templateId
  );
  if (sysMatch) return sysMatch;

  try {
    const { data } = await supabase
      .from('script_templates')
      .select('*')
      .eq('id', templateId)
      .single();
    if (data) return data as ScriptTemplate;
  } catch {
    // ignore missing table
  }
  return SYSTEM_SCRIPT_TEMPLATES[0];
}

export async function POST(req: NextRequest) {
  let chargedUserId: string | null = null;
  let chargedAmount = 0;

  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const mode: 'single' | 'hooks_ab' | 'rewrite' | 'sprint' = body?.mode || 'single';
    const expertId: string | undefined = body?.expertId;
    const topic = String(body?.topic || '').trim();
    const huntStage = (Number(body?.huntStage) || 2) as HuntStage;
    const angleCell = (body?.angleCell || 'system_present') as AngleCell;
    const templateId: string | undefined = body?.templateId;
    const durationSec = ([15, 30, 45, 60].includes(Number(body?.durationSec))
      ? Number(body.durationSec)
      : 45) as 15 | 30 | 45 | 60;

    if ((mode === 'single' || mode === 'sprint') && !topic) {
      return NextResponse.json({ success: false, error: 'Укажите тему ролика.' }, { status: 400 });
    }

    const [{ data: profile }, expert, template] = await Promise.all([
      supabase
        .from('profiles')
        .select('synthetic_training_data, content_language, credits_balance')
        .eq('id', user.id)
        .single(),
      getExpertProfile(supabase, user.id, expertId),
      resolveTemplate(supabase, templateId),
    ]);

    const locale = body?.locale || profile?.content_language || 'ru';
    const apiKey =
      (profile?.synthetic_training_data as any)?.gemini_api_key ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'Не настроен GEMINI_API_KEY (укажите ключ в Профиль → BYOK).' },
        { status: 400 }
      );
    }

    const cost =
      mode === 'hooks_ab' || mode === 'rewrite'
        ? CREDIT_COSTS.REGENERATE_BLOCK
        : mode === 'sprint'
          ? CREDIT_COSTS.GENERATE_SCRIPT * 2
          : CREDIT_COSTS.GENERATE_SCRIPT;

    if (cost > 0) {
      await deductCredits(
        supabaseAdmin,
        user.id,
        cost,
        mode === 'rewrite' || mode === 'hooks_ab' ? 'SCRIPT_REFINEMENT' : 'SCRIPT_GEN',
        body?.projectId
      );
      chargedUserId = user.id;
      chargedAmount = cost;
    }

    if (mode === 'hooks_ab') {
      const hooks = await generateHookVariants(body.currentScript, expert, huntStage, apiKey, locale);
      return NextResponse.json({ success: true, hooks, creditsCharged: chargedAmount });
    }

    if (mode === 'rewrite') {
      const rewritten = await rewriteReelsScript(
        body.currentScript,
        String(body?.instruction || 'Сделай живее и короче'),
        expert,
        apiKey,
        locale
      );
      if (body?.projectId && body?.versionId) {
        await supabase
          .from('project_versions')
          .update({ script_data: { ...body.currentScript, ...rewritten } })
          .eq('id', body.versionId);
      }
      return NextResponse.json({ success: true, script: rewritten, creditsCharged: chargedAmount });
    }

    if (mode === 'sprint') {
      const count = Number(body?.count) || 7;
      const items = await generateContentSprint(topic, expert, count, durationSec, apiKey, locale);
      return NextResponse.json({ success: true, sprint: items, creditsCharged: chargedAmount });
    }

    // mode === 'single'
    const script = await generateReelsScript(
      { topic, huntStage, angleCell, templateId: template?.id, durationSec, locale },
      expert,
      template,
      apiKey
    );

    // Save project & version so Teleprompter / AutoMontageHub / HeyGen / Faceless work immediately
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
        hunt_stage: huntStage,
        angle_cell: angleCell,
        duration_sec: durationSec,
        critic_score: script.critic.overallScore,
        critic_notes: script.critic,
      };

      let projRes = await supabase.from('projects').insert(extendedInsert).select('id').single();
      if (projRes.error) {
        // Fallback if 20261219 migration columns not yet applied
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

    return NextResponse.json({
      success: true,
      script,
      projectId,
      versionId,
      creditsCharged: chargedAmount,
    });
  } catch (error: any) {
    if (chargedUserId && chargedAmount > 0) {
      await refundCredits(
        supabaseAdmin,
        chargedUserId,
        chargedAmount,
        'Авто-возврат: ошибка генерации сценария в Reels Studio'
      ).catch(() => {});
    }
    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        { success: false, error: 'Недостаточно кредитов для генерации сценария.', code: 'INSUFFICIENT_CREDITS' },
        { status: 402 }
      );
    }
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message || 'Generation failed' }, { status });
  }
}
