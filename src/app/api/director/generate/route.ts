import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { checkPlanEntitlement, getPlanConfig } from '@/lib/pricing';
import { getSkillWithAssets } from '@/lib/skills/skillService';
import { runSkillDrivenDirector } from '@/lib/ai/director/skillDirector';
import type { InputMode } from '@/lib/types/viraliTimeline';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const inputMode: InputMode = ['talking_head', 'user_voice', 'ai_voice'].includes(body?.inputMode)
      ? body.inputMode
      : 'talking_head';
    const durationSec = Math.max(2, Number(body?.durationSec) || 15);
    const words = Array.isArray(body?.words) ? body.words : [];
    const masterAudioUrl = String(body?.masterAudioUrl || body?.masterVideoUrl || '');
    const masterVideoUrl = body?.masterVideoUrl ? String(body.masterVideoUrl) : undefined;
    const keepSegments = Array.isArray(body?.keepSegments) ? body.keepSegments : undefined;
    const ttsTier = body?.ttsTier;
    const skillId = body?.skillId ? String(body.skillId) : undefined;
    const clarifications = body?.clarifications || {};
    const userPrompt = body?.userPrompt ? String(body.userPrompt) : undefined;
    const includeSubtitles = body?.includeSubtitles !== false;

    const [{ data: profile }, { skill, brandAssets }] = await Promise.all([
      supabase.from('profiles').select('tier').eq('id', user.id).single(),
      getSkillWithAssets(supabase, user.id, skillId),
    ]);

    const plan = getPlanConfig(profile?.tier);
    const allowAiImages = checkPlanEntitlement(profile, 'ai_images_broll').allowed;
    const allowAiVideo = checkPlanEntitlement(profile, 'ai_video_broll').allowed;
    const allowCustomHtmlL2 = checkPlanEntitlement(profile, 'custom_html_scene').allowed;

    const timeline = await runSkillDrivenDirector({
      inputMode,
      durationSec,
      words,
      masterAudioUrl,
      masterVideoUrl,
      keepSegments,
      ttsTier,
      skill,
      brandAssets,
      clarifications,
      userPrompt,
      includeSubtitles,
      watermark: plan.watermark,
      fps: plan.maxFps,
      allowAiImages,
      allowAiVideo,
      allowCustomHtmlL2,
    });

    return NextResponse.json({
      success: true,
      timeline,
      skillUsed: { id: skill.id, name: skill.name },
    });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
