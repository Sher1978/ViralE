import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { checkPlanEntitlement, getPlanConfig } from '@/lib/pricing';
import { SYSTEM_SKILL_PRESETS } from '@/lib/skills/systemPresets';
import { sanitizeDesignTokens, sanitizePacingMetrics } from '@/lib/skills/skillService';

export async function GET() {
  try {
    const { user, supabase } = await getAuthContext();

    const [{ data: profile }, { data: skills, error }] = await Promise.all([
      supabase.from('profiles').select('tier').eq('id', user.id).single(),
      supabase
        .from('user_montage_skills')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false }),
    ]);

    if (error) throw error;

    const plan = getPlanConfig(profile?.tier);

    return NextResponse.json({
      success: true,
      skills: skills || [],
      systemPresets: SYSTEM_SKILL_PRESETS,
      quota: {
        used: (skills || []).length,
        max: plan.maxSkills,
        planId: plan.id,
      },
    });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const [{ data: profile }, { count }] = await Promise.all([
      supabase.from('profiles').select('tier').eq('id', user.id).single(),
      supabase
        .from('user_montage_skills')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id),
    ]);

    const entitlement = checkPlanEntitlement(profile, 'create_skill', {
      currentSkillsCount: count ?? 0,
    });
    if (!entitlement.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: entitlement.reason,
          requiredPlan: entitlement.requiredPlan,
          code: 'PLAN_ENTITLEMENT_REQUIRED',
        },
        { status: 403 }
      );
    }

    const name = String(body?.name || '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: 'Skill name is required' }, { status: 400 });
    }

    const { data: created, error } = await supabase
      .from('user_montage_skills')
      .insert({
        user_id: user.id,
        name,
        description: body.description || '',
        thumbnail_url: body.thumbnail_url || null,
        source_refs: Array.isArray(body.source_refs) ? body.source_refs : [],
        skill_markdown: String(body.skill_markdown || ''),
        pacing_metrics: sanitizePacingMetrics(body.pacing_metrics),
        design_tokens: sanitizeDesignTokens(body.design_tokens),
        scene_recipes: Array.isArray(body.scene_recipes) ? body.scene_recipes : [],
        layout_grammar: body.layout_grammar || {
          talkingHeadModes: ['full_screen', 'pip_circle_left', 'split_top_bottom', 'floating_hud'],
          facelessStrategy: 'hybrid',
          allowReactionGifs: false,
        },
        learned_rules: Array.isArray(body.learned_rules) ? body.learned_rules : [],
        is_default: Boolean(body.is_default),
      })
      .select('*')
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, skill: created });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
