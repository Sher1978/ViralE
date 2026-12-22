import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { deductCredits, refundCredits } from '@/lib/credits';
import { calculateRenderCost, getPlanConfig } from '@/lib/pricing';
import { storageService } from '@/lib/services/storageService';
import { compileTimelineToHyperframesHtml } from '@/lib/hyperframes/compiler';
import { validateAndFixTimeline } from '@/lib/timeline/qaValidator';
import type { ViraliTimeline } from '@/lib/types/viraliTimeline';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let chargedUserId: string | null = null;
  let chargedAmount = 0;
  let projectId: string | undefined;

  try {
    const { user, supabase } = await getAuthContext();
    const body = await req.json();

    projectId = body?.projectId ? String(body.projectId) : undefined;
    const versionId = body?.versionId ? String(body.versionId) : undefined;
    const rawTimeline = body?.timeline as ViraliTimeline;

    if (!rawTimeline || !rawTimeline.durationSec) {
      return NextResponse.json({ success: false, error: 'Valid ViraliTimeline is required' }, { status: 400 });
    }

    if (projectId) {
      const { data: project, error: projErr } = await supabase
        .from('projects')
        .select('id, user_id')
        .eq('id', projectId)
        .single();

      if (projErr || !project || project.user_id !== user.id) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('tier, credits_balance, telegram_chat_id, telegram_id, elevenlabs_api_key')
      .eq('id', user.id)
      .single();

    const plan = getPlanConfig(profile?.tier);
    const hasByok = {
      elevenlabs: Boolean(profile?.elevenlabs_api_key && profile.elevenlabs_api_key.trim().length > 0),
    };

    const validatedTimeline = validateAndFixTimeline(
      {
        ...rawTimeline,
        watermark: plan.watermark,
        fps: plan.maxFps,
      },
      undefined,
      { applyAnticipation: false }
    );

    const { totalCredits, breakdown } = calculateRenderCost(validatedTimeline, profile?.tier, hasByok);

    if (totalCredits > 0) {
      await deductCredits(supabaseAdmin, user.id, totalCredits, 'HYPERFRAMES_RENDER', projectId, false, {
        breakdown,
        skillId: validatedTimeline.skillId,
      });
      chargedUserId = user.id;
      chargedAmount = totalCredits;
    }

    // Compile deterministic render HTML bundle & upload to R2
    const compiledHtml = compileTimelineToHyperframesHtml(validatedTimeline, { mode: 'render' });
    const htmlBlob = new Blob([compiledHtml], { type: 'text/html' });
    const compiledHtmlUrl = await storageService.uploadFileDirect(
      htmlBlob,
      `renders/html/${user.id}/${Date.now()}.html`,
      'media'
    );

    if (!compiledHtmlUrl) {
      throw new Error('Failed to upload compiled HyperFrames bundle to storage');
    }

    const telegramChatId = profile?.telegram_chat_id || (profile?.telegram_id ? String(profile.telegram_id) : null);

    const { data: job, error: jobErr } = await supabaseAdmin
      .from('render_jobs')
      .insert({
        project_id: projectId || null,
        version_id: versionId || null,
        user_id: user.id,
        engine: 'hyperframes',
        skill_id: validatedTimeline.skillId && !validatedTimeline.skillId.startsWith('preset_')
          ? validatedTimeline.skillId
          : null,
        status: 'queued',
        render_type: 'pro',
        progress: 0,
        status_message: 'В очереди на облачный рендер (Hetzner Worker)...',
        timeline_json: validatedTimeline,
        compiled_html_url: compiledHtmlUrl,
        credits_charged: chargedAmount,
        credits_refunded: false,
        config_json: {
          telegram_chat_id: telegramChatId,
          breakdown,
        },
      })
      .select('id, status, progress, status_message, created_at')
      .single();

    if (jobErr || !job) {
      throw jobErr || new Error('Failed to create render job');
    }

    return NextResponse.json({
      success: true,
      jobId: job.id,
      status: job.status,
      creditsCharged: chargedAmount,
      breakdown,
    });
  } catch (error: any) {
    if (chargedUserId && chargedAmount > 0) {
      await refundCredits(
        supabaseAdmin,
        chargedUserId,
        chargedAmount,
        'Авто-возврат: ошибка постановки задачи рендера',
        projectId
      ).catch(() => {});
    }

    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json({ success: false, error: 'Недостаточно кредитов для рендера' }, { status: 402 });
    }
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');
    const projectId = searchParams.get('projectId');

    if (!jobId && !projectId) {
      return NextResponse.json({ success: false, error: 'jobId or projectId is required' }, { status: 400 });
    }

    const query = supabase
      .from('render_jobs')
      .select('id, status, progress, status_message, output_url, error_log, credits_charged, credits_refunded, created_at, completed_at')
      .eq('user_id', user.id);

    const { data: job, error } = jobId
      ? await query.eq('id', jobId).single()
      : await query.eq('project_id', projectId!).eq('engine', 'hyperframes').order('created_at', { ascending: false }).limit(1).maybeSingle();

    if (error || !job) {
      return NextResponse.json({ success: false, error: 'Render job not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, job });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
