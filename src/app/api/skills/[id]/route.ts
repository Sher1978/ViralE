import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { findSystemPreset } from '@/lib/skills/systemPresets';
import {
  buildDemoTimelineForSkill,
  compactLearnedRules,
  sanitizeDesignTokens,
  sanitizePacingMetrics,
} from '@/lib/skills/skillService';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();

    if (id.startsWith('preset_')) {
      const preset = findSystemPreset(id);
      return NextResponse.json({
        success: true,
        skill: preset,
        demoTimeline: buildDemoTimelineForSkill(preset),
      });
    }

    const { data: skill, error } = await supabase
      .from('user_montage_skills')
      .select('*')
      .eq('id', id)
      .or(`user_id.eq.${user.id},is_public.eq.true`)
      .single();

    if (error || !skill) {
      return NextResponse.json({ success: false, error: 'Skill not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      skill,
      demoTimeline: buildDemoTimelineForSkill(skill as any),
    });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (id.startsWith('preset_')) {
      return NextResponse.json({ success: false, error: 'System presets cannot be edited directly' }, { status: 400 });
    }

    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (typeof body.name === 'string') updates.name = body.name.trim();
    if (typeof body.description === 'string') updates.description = body.description;
    if (typeof body.skill_markdown === 'string') updates.skill_markdown = body.skill_markdown;
    if (body.pacing_metrics) updates.pacing_metrics = sanitizePacingMetrics(body.pacing_metrics);
    if (body.design_tokens) updates.design_tokens = sanitizeDesignTokens(body.design_tokens);
    if (Array.isArray(body.scene_recipes)) updates.scene_recipes = body.scene_recipes;
    if (body.layout_grammar) updates.layout_grammar = body.layout_grammar;
    if (Array.isArray(body.learned_rules)) updates.learned_rules = compactLearnedRules(body.learned_rules);
    if (typeof body.is_default === 'boolean') updates.is_default = body.is_default;
    if (typeof body.is_public === 'boolean') updates.is_public = body.is_public;

    const { data: updated, error } = await supabase
      .from('user_montage_skills')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json({ success: false, error: error?.message || 'Skill not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      skill: updated,
      demoTimeline: buildDemoTimelineForSkill(updated as any),
    });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();

    const { error } = await supabase
      .from('user_montage_skills')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
