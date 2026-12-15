import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertSafeMediaUrl } from './security.js';

function runCmd(cmd: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-800)}`));
    });
    proc.on('error', reject);
  });
}

async function downloadFile(url: string, destPath: string): Promise<boolean> {
  try {
    assertSafeMediaUrl(url);
    const res = await fetch(url);
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(destPath, buf);
    return true;
  } catch {
    return false;
  }
}

export async function mixAudioAndMux(params: {
  workDir: string;
  videoOnlyPath: string;
  finalOutputPath: string;
  timeline: any;
}): Promise<void> {
  const { workDir, videoOnlyPath, finalOutputPath, timeline } = params;
  const audio = timeline?.audio || {};
  const masterUrl = audio.masterAudioUrl || audio.masterVideoUrl;

  if (!masterUrl) {
    // No master audio; just faststart copy
    await runCmd('ffmpeg', ['-y', '-i', videoOnlyPath, '-c:v', 'copy', '-movflags', '+faststart', finalOutputPath]);
    return;
  }

  const rawMasterPath = path.join(workDir, 'master_src.media');
  const downloaded = await downloadFile(masterUrl, rawMasterPath);
  if (!downloaded) {
    await runCmd('ffmpeg', ['-y', '-i', videoOnlyPath, '-c:v', 'copy', '-movflags', '+faststart', finalOutputPath]);
    return;
  }

  // 1. Extract and slice master speech track according to keepSegments (with 15ms crossfade)
  const speechWavPath = path.join(workDir, 'speech.wav');
  const keepSegments: Array<{ sourceStartSec: number; sourceEndSec: number }> = audio.keepSegments || [];

  if (keepSegments.length > 0 && keepSegments.length <= 40) {
    const segFiles: string[] = [];
    for (let i = 0; i < keepSegments.length; i++) {
      const seg = keepSegments[i];
      const segPath = path.join(workDir, `seg_${i}.wav`);
      const dur = Math.max(0.08, seg.sourceEndSec - seg.sourceStartSec);
      await runCmd('ffmpeg', [
        '-y',
        '-ss',
        seg.sourceStartSec.toFixed(3),
        '-t',
        dur.toFixed(3),
        '-i',
        rawMasterPath,
        '-vn',
        '-af',
        'afade=t=in:st=0:d=0.015,areverse,afade=t=in:st=0:d=0.015,areverse',
        '-ar',
        '48000',
        '-ac',
        '2',
        segPath,
      ]);
      segFiles.push(segPath);
    }

    const concatListPath = path.join(workDir, 'concat.txt');
    await fs.writeFile(concatListPath, segFiles.map((f) => `file '${f}'`).join('\n'));
    await runCmd('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c:a', 'pcm_s16le', speechWavPath]);
  } else {
    await runCmd('ffmpeg', ['-y', '-i', rawMasterPath, '-vn', '-ar', '48000', '-ac', '2', speechWavPath]);
  }

  // 2. Gather SFX & Music inputs for studio mix
  const ffmpegInputs = ['-i', videoOnlyPath, '-i', speechWavPath];
  const filterParts: string[] = [];
  let nextInputIdx = 2;
  const mixLabels: string[] = ['[speech_norm]'];

  filterParts.push('[1:a]loudnorm=I=-16:TP=-1.5:LRA=11[speech_norm]');

  const sfxBaseUrl = (process.env.R2_SFX_BASE_URL || '').replace(/\/$/, '');
  const sfxEvents: Array<{ timeSec: number; type: string; volume?: number }> = (audio.sfxEvents || []).slice(0, 16);

  if (sfxBaseUrl && sfxEvents.length > 0) {
    const sfxCache = new Map<string, string>();
    for (let i = 0; i < sfxEvents.length; i++) {
      const ev = sfxEvents[i];
      const sfxType = ['whoosh', 'pop', 'click', 'riser', 'glitch'].includes(ev.type) ? ev.type : 'whoosh';
      let localSfx = sfxCache.get(sfxType);
      if (!localSfx) {
        const candidate = path.join(workDir, `sfx_${sfxType}.mp3`);
        const ok = await downloadFile(`${sfxBaseUrl}/${sfxType}.mp3`, candidate);
        if (ok) {
          localSfx = candidate;
          sfxCache.set(sfxType, candidate);
        }
      }
      if (localSfx) {
        ffmpegInputs.push('-i', localSfx);
        const delayMs = Math.max(0, Math.round((ev.timeSec || 0) * 1000));
        const vol = Math.min(1, Math.max(0.1, ev.volume ?? 0.55));
        const lbl = `[sfx_${i}]`;
        filterParts.push(`[${nextInputIdx}:a]volume=${vol},adelay=${delayMs}|${delayMs}${lbl}`);
        mixLabels.push(lbl);
        nextInputIdx++;
      }
    }
  }

  // Optional background music with sidechain ducking
  if (audio.musicUrl) {
    const musicPath = path.join(workDir, 'music.mp3');
    const ok = await downloadFile(audio.musicUrl, musicPath);
    if (ok) {
      ffmpegInputs.push('-stream_loop', '-1', '-i', musicPath);
      const mVol = Math.min(0.6, Math.max(0.05, audio.musicVolume ?? 0.18));
      filterParts.push(`[${nextInputIdx}:a]volume=${mVol}[music_raw]`);
      filterParts.push(`[music_raw][1:a]sidechaincompress=threshold=0.02:ratio=6:attack=25:release=250[music_ducked]`);
      mixLabels.push('[music_ducked]');
      nextInputIdx++;
    }
  }

  const mixInputsStr = mixLabels.join('');
  filterParts.push(
    `${mixInputsStr}amix=inputs=${mixLabels.length}:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`
  );

  await runCmd('ffmpeg', [
    '-y',
    ...ffmpegInputs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '0:v:0',
    '-map',
    '[aout]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-shortest',
    '-movflags',
    '+faststart',
    finalOutputPath,
  ]);
}
