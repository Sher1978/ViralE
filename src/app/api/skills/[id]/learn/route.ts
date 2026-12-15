import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAuthContext } from '@/lib/auth';
import { compactLearnedRules } from '@/lib/skills/skillService';
import type { LearnedRule, LearnedRuleCategory } from '@/lib/types/montageSkill';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const ruleText = String(body?.rule || '').trim();
    if (!ruleText) {
      return NextResponse.json({ success: false, error: 'Rule text is required' }, { status: 400 });
    }

    const { data: skill, error: fetchErr } = await supabase
      .from('user_montage_skills')
      .select('id, learned_rules')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (fetchErr || !skill) {
      return NextResponse.json({ success: false, error: 'Skill not found' }, { status: 404 });
    }

    const category: LearnedRuleCategory = ['layout', 'typography', 'pacing', 'audio', 'broll', 'colors'].includes(body?.category)
      ? body.category
      : 'layout';

    const newRule: LearnedRule = {
      id: crypto.randomUUID(),
      date: new Date().toISOString().slice(0, 10),
      rule: ruleText,
      category,
      sourceProjectId: body?.sourceProjectId || undefined,
    };

    const nextRules = compactLearnedRules([...(skill.learned_rules || []), newRule], 30);

    const { data: updated, error: updateErr } = await supabase
      .from('user_montage_skills')
      .update({
        learned_rules: nextRules,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, skill: updated, learnedRule: newRule });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { user, supabase } = await getAuthContext();
    const { searchParams } = new URL(req.url);
    const ruleId = searchParams.get('ruleId');

    if (!ruleId) {
      return NextResponse.json({ success: false, error: 'ruleId is required' }, { status: 400 });
    }

    const { data: skill, error: fetchErr } = await supabase
      .from('user_montage_skills')
      .select('id, learned_rules')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (fetchErr || !skill) {
      return NextResponse.json({ success: false, error: 'Skill not found' }, { status: 404 });
    }

    const nextRules = (skill.learned_rules || []).filter((r: any) => r.id !== ruleId);

    const { data: updated, error: updateErr } = await supabase
      .from('user_montage_skills')
      .update({
        learned_rules: nextRules,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, skill: updated });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
