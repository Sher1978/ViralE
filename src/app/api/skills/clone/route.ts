import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { checkPlanEntitlement } from '@/lib/pricing';
import { supabaseAdmin } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const { shareSlug } = await req.json();

    if (!shareSlug) {
      return NextResponse.json({ success: false, error: 'shareSlug is required' }, { status: 400 });
    }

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

    const { data: source, error: srcErr } = await supabaseAdmin
      .from('user_montage_skills')
      .select('*')
      .eq('share_slug', String(shareSlug).trim())
      .eq('is_public', true)
      .single();

    if (srcErr || !source) {
      return NextResponse.json({ success: false, error: 'Shared skill not found' }, { status: 404 });
    }

    const { data: cloned, error: cloneErr } = await supabase
      .from('user_montage_skills')
      .insert({
        user_id: user.id,
        name: `${source.name} (Copy)`,
        description: source.description,
        thumbnail_url: source.thumbnail_url,
        source_refs: source.source_refs,
        skill_markdown: source.skill_markdown,
        pacing_metrics: source.pacing_metrics,
        design_tokens: source.design_tokens,
        scene_recipes: source.scene_recipes,
        layout_grammar: source.layout_grammar,
        learned_rules: [],
        cloned_from_skill_id: source.id,
      })
      .select('*')
      .single();

    if (cloneErr) throw cloneErr;

    await supabaseAdmin
      .from('user_montage_skills')
      .update({ usage_count: (source.usage_count || 0) + 1 })
      .eq('id', source.id);

    return NextResponse.json({ success: true, skill: cloned });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
