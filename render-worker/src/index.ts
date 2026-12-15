import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertSafeMediaUrl, validateTimelineUrls } from './security.js';
import { mixAudioAndMux } from './audioMix.js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SUPABASE_SCHEMA = process.env.NEXT_PUBLIC_SUPABASE_SCHEMA || 'public';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const WORKER_ID = `${os.hostname()}-${process.pid}`;
const CONCURRENCY = Math.max(1, parseInt(process.env.RENDER_WORKER_CONCURRENCY || '1', 10));

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('[RenderWorker] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
  db: { schema: SUPABASE_SCHEMA },
});

function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !accessKeyId || !secretAccessKey) return null;

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

async function uploadMp4ToStorage(localPath: string, key: string): Promise<string> {
  const buffer = await fs.readFile(localPath);
  const r2 = getR2Client();
  const r2Domain = (process.env.R2_PUBLIC_DOMAIN || process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || '').replace(/\/$/, '');

  if (r2 && r2Domain) {
    const bucket = process.env.R2_BUCKET_NAME || 'virale';
    await r2.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: 'video/mp4',
      })
    );
    return `${r2Domain}/${key}`;
  }

  const { error } = await supabase.storage
    .from('media')
    .upload(key, buffer, { contentType: 'video/mp4', upsert: true });
  if (error) throw error;

  const { data } = supabase.storage.from('media').getPublicUrl(key);
  return data.publicUrl;
}

async function updateJobProgress(jobId: string, progress: number, statusMessage: string) {
  await supabase
    .from('render_jobs')
    .update({ progress, status_message: statusMessage, updated_at: new Date().toISOString() })
    .eq('id', jobId);
}

function runHyperframesRender(htmlPath: string, outPath: string, fps: number, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      'npx',
      ['hyperframes', 'render', htmlPath, '--output', outPath, '--width', '1080', '--height', '1920', '--fps', String(fps)],
      { cwd: path.dirname(htmlPath), stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let stderr = '';
    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/(\d{1,3})%/);
      if (match) {
        const rawPct = parseInt(match[1], 10);
        const mapped = Math.min(84, Math.max(15, 15 + Math.round(rawPct * 0.69)));
        onProgress(mapped);
      }
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`hyperframes render failed (${code}): ${stderr.slice(-800)}`));
    });
    proc.on('error', reject);
  });
}

async function idempotentRefund(job: any, reason: string) {
  const amount = Number(job.credits_charged) || 0;
  if (!job.user_id || amount <= 0) return;

  const { data: claimed } = await supabase
    .from('render_jobs')
    .update({ credits_refunded: true })
    .eq('id', job.id)
    .eq('credits_refunded', false)
    .select('id');

  if (!claimed || claimed.length === 0) return;

  const { data: prof } = await supabase
    .from('profiles')
    .select('credits_balance')
    .eq('id', job.user_id)
    .single();

  if (prof) {
    await supabase
      .from('profiles')
      .update({ credits_balance: (prof.credits_balance || 0) + amount })
      .eq('id', job.user_id);

    await supabase.from('credits_transactions').insert({
      user_id: job.user_id,
      amount,
      transaction_type: 'REFUND',
      description: reason,
      project_id: job.project_id,
      metadata: { jobId: job.id },
    });
  }
}

async function notifyTelegramResult(chatId: string | null | undefined, videoUrl: string, localSizeBytes: number) {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return;
  try {
    const caption = '🎬 Ваш ролик готов в Virali AI (1080p)!';
    if (localSizeBytes <= 48 * 1024 * 1024) {
      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendVideo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          video: videoUrl,
          caption,
          supports_streaming: true,
        }),
      });
    } else {
      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `${caption}\n\nСкачать 1080p MP4:\n${videoUrl}`,
        }),
      });
    }
  } catch (e) {
    console.warn('[RenderWorker] Telegram notify failed:', e);
  }
}

async function processJob(job: any) {
  const workDir = path.join(os.tmpdir(), `virali_job_${job.id}`);
  await fs.mkdir(workDir, { recursive: true });

  try {
    validateTimelineUrls(job.timeline_json);
    if (!job.compiled_html_url) {
      throw new Error('Missing compiled_html_url on render job');
    }
    assertSafeMediaUrl(job.compiled_html_url);

    await updateJobProgress(job.id, 10, 'Загрузка HyperFrames-сцены...');
    const htmlRes = await fetch(job.compiled_html_url);
    if (!htmlRes.ok) throw new Error(`Failed to fetch HTML bundle: ${htmlRes.status}`);
    const htmlContent = await htmlRes.text();

    const htmlPath = path.join(workDir, 'index.html');
    const videoOnlyPath = path.join(workDir, 'video_only.mp4');
    const finalPath = path.join(workDir, 'output.mp4');
    await fs.writeFile(htmlPath, htmlContent, 'utf8');

    const fps = Number(job.timeline_json?.fps) === 60 ? 60 : 30;
    let lastReportedPct = 15;
    await updateJobProgress(job.id, 15, 'Покадровый рендеринг HyperFrames (1080p)...');

    await runHyperframesRender(htmlPath, videoOnlyPath, fps, (pct) => {
      if (pct >= lastReportedPct + 10) {
        lastReportedPct = pct;
        updateJobProgress(job.id, pct, `Рендеринг кадров (${pct}%)...`).catch(() => {});
      }
    });

    await updateJobProgress(job.id, 86, 'Студийное сведение звука и нормализация...');
    await mixAudioAndMux({
      workDir,
      videoOnlyPath,
      finalOutputPath: finalPath,
      timeline: job.timeline_json,
    });

    await updateJobProgress(job.id, 95, 'Загрузка готового MP4 в облако...');
    const stat = await fs.stat(finalPath);
    const outputUrl = await uploadMp4ToStorage(finalPath, `renders/${job.user_id}/${job.id}.mp4`);

    await supabase
      .from('render_jobs')
      .update({
        status: 'completed',
        progress: 100,
        status_message: 'Готово! Видео скомпилировано в 1080p.',
        output_url: outputUrl,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    if (job.project_id) {
      await supabase
        .from('projects')
        .update({ final_video_url: outputUrl, status: 'completed', updated_at: new Date().toISOString() })
        .eq('id', job.project_id);
    }

    await notifyTelegramResult(job.config_json?.telegram_chat_id, outputUrl, stat.size);
    console.log(`[RenderWorker] Completed job ${job.id} -> ${outputUrl}`);
  } catch (err: any) {
    console.error(`[RenderWorker] Job ${job.id} failed:`, err);
    await supabase
      .from('render_jobs')
      .update({
        status: 'failed',
        error_log: err?.message || String(err),
        status_message: 'Ошибка рендера. Кредиты автоматически возвращены.',
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    await idempotentRefund(job, `Авто-возврат за сбой рендера (${job.id})`);
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

let shuttingDown = false;
let activeCount = 0;

async function pollLoop() {
  console.log(`[RenderWorker] Started ${WORKER_ID} (concurrency=${CONCURRENCY})`);
  while (!shuttingDown) {
    if (activeCount < CONCURRENCY) {
      try {
        const { data: claimed, error } = await supabase.rpc('claim_next_render_job', {
          p_worker_id: WORKER_ID,
        });
        if (!error && Array.isArray(claimed) && claimed.length > 0) {
          const job = claimed[0];
          activeCount++;
          processJob(job).finally(() => {
            activeCount--;
          });
          continue;
        }
      } catch (e) {
        console.warn('[RenderWorker] Poll error:', e);
      }
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

function handleShutdown() {
  console.log('[RenderWorker] Received shutdown signal, finishing active jobs...');
  shuttingDown = true;
}

process.on('SIGTERM', handleShutdown);
process.on('SIGINT', handleShutdown);

pollLoop().catch((e) => {
  console.error('[RenderWorker] Fatal error:', e);
  process.exit(1);
});
