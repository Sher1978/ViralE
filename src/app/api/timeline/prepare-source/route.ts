import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { checkPlanEntitlement } from '@/lib/pricing';
import { buildJumpCutTimeline } from '@/lib/timeline/jumpCut';
import { getSkillWithAssets } from '@/lib/skills/skillService';
import { POST as transcribePost } from '@/app/api/ai/transcribe/route';
import { POST as ttsPost } from '@/app/api/ai/tts/route';
import type { InputMode, WordTiming } from '@/lib/types/viraliTimeline';

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    const mode: InputMode = ['talking_head', 'user_voice', 'ai_voice'].includes(body?.mode)
      ? body.mode
      : 'talking_head';
    const videoUrl = body?.videoUrl ? String(body.videoUrl).trim() : '';
    const audioUrl = body?.audioUrl ? String(body.audioUrl).trim() : '';
    const scriptText = body?.scriptText ? String(body.scriptText).trim() : '';
    const voiceId = body?.voiceId ? String(body.voiceId).trim() : 'alloy';
    const ttsTier = body?.ttsTier === 'premium' ? 'premium' : 'standard';
    const skillId = body?.skillId ? String(body.skillId).trim() : undefined;
    const enableJumpCut = body?.enableJumpCut !== false;
    const projectId = body?.projectId ? String(body.projectId) : undefined;

    const { data: profile } = await supabase
      .from('profiles')
      .select('tier, elevenlabs_api_key')
      .eq('id', user.id)
      .single();

    if (mode !== 'talking_head') {
      const voiceCheck = checkPlanEntitlement(profile, 'voice_mode');
      if (!voiceCheck.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: voiceCheck.reason,
            requiredPlan: voiceCheck.requiredPlan,
            code: 'PLAN_ENTITLEMENT_REQUIRED',
          },
          { status: 403 }
        );
      }
    }

    const { skill } = await getSkillWithAssets(supabase, user.id, skillId);
    const minPauseSec = skill.pacing_metrics?.minPauseToCutSec ?? 0.45;

    const origin = new URL(req.url).origin;
    const authHeader = req.headers.get('authorization') || '';
    const cookieHeader = req.headers.get('cookie') || '';

    // ── MODE 3: AI VOICE (TTS + Timestamps) ─────────────────────────────────
    if (mode === 'ai_voice') {
      if (!scriptText) {
        return NextResponse.json({ success: false, error: 'scriptText is required for ai_voice mode' }, { status: 400 });
      }

      const ttsReq = new NextRequest(`${origin}/api/ai/tts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        body: JSON.stringify({
          text: scriptText,
          voice_id: voiceId,
          tier: ttsTier,
          withTimestamps: true,
          projectId,
        }),
      });

      const ttsRes = await ttsPost(ttsReq);
      const ttsData = await ttsRes.json();
      if (!ttsRes.ok || !ttsData.success) {
        return NextResponse.json(
          { success: false, error: ttsData.error || 'TTS generation failed' },
          { status: ttsRes.status || 500 }
        );
      }

      return NextResponse.json({
        success: true,
        inputMode: 'ai_voice' as InputMode,
        masterAudioUrl: ttsData.audioUrl,
        words: ttsData.words || [],
        durationSec: ttsData.durationSec || 15,
        ttsTier: ttsData.ttsTier || ttsTier,
        removedPauseSec: 0,
      });
    }

    // ── MODE 1 & 2: TALKING HEAD / USER VOICE (Transcribe + Auto Jump-Cut) ──
    const mediaUrl = mode === 'talking_head' ? videoUrl : audioUrl;
    if (!mediaUrl) {
      return NextResponse.json(
        { success: false, error: `${mode === 'talking_head' ? 'videoUrl' : 'audioUrl'} is required` },
        { status: 400 }
      );
    }

    let words: WordTiming[] = Array.isArray(body?.existingWords) ? body.existingWords : [];
    let rawDurationSec = Number(body?.durationSec) || 0;

    if (words.length === 0) {
      const form = new FormData();
      form.append('fileUrl', mediaUrl);

      const trReq = new NextRequest(`${origin}/api/ai/transcribe`, {
        method: 'POST',
        headers: {
          ...(authHeader ? { Authorization: authHeader } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        body: form,
      });

      const trRes = await transcribePost(trReq);
      const trData = await trRes.json();
      if (!trRes.ok) {
        return NextResponse.json(
          { success: false, error: trData.error || 'Transcription failed' },
          { status: trRes.status || 500 }
        );
      }

      rawDurationSec = Number(trData.durationSec) || rawDurationSec;
      if (Array.isArray(trData.words) && trData.words.length > 0) {
        words = trData.words;
      } else if (Array.isArray(trData.transcript)) {
        words = trData.transcript.map((s: any) => ({
          word: String(s.text || '').trim(),
          startSec: Number(s.start) || 0,
          endSec: Number(s.end) || Number(s.start) || 0,
          accent: Boolean(s.accent),
        })).filter((w: WordTiming) => w.word.length > 0);
      }
    }

    const jumped = buildJumpCutTimeline(words, rawDurationSec, {
      enabled: enableJumpCut,
      minPauseSec,
    });

    return NextResponse.json({
      success: true,
      inputMode: mode,
      masterVideoUrl: mode === 'talking_head' ? videoUrl : undefined,
      masterAudioUrl: mediaUrl,
      words: jumped.words,
      keepSegments: jumped.keepSegments,
      durationSec: jumped.trimmedDurationSec,
      originalDurationSec: jumped.originalDurationSec,
      removedPauseSec: jumped.removedSec,
    });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
