import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import { getProviderKeyPool, reportPaidModelFallback, runWithKeyPool } from '@/lib/ai/keyPool';

export const maxDuration = 120; // Large iOS videos need more time

const TRANSCRIPTION_PROMPT = `Transcribe the spoken audio in this video precisely.
The audio is likely in RUSSIAN or ENGLISH.
Return ONLY a raw JSON object in this exact format:
{"transcript": [{"text": "WORD", "start": 0.5, "end": 0.8, "accent": true}]}
CRITICAL: 
1. Every single word MUST be its own separate entry.
2. Set "accent": true for words that carry semantic weight.
3. If there is background noise, focus ONLY on the primary human voice.`;

function detectGeminiMime(fileType: string): string {
  const t = fileType || '';
  if (t === 'audio/mpeg' || t === 'audio/mp3') return 'audio/mp3';
  if (t === 'audio/webm') return 'audio/webm';
  if (t === 'audio/mp4' || t === 'audio/aac') return 'audio/mp4';
  if (t.startsWith('audio/')) return t;
  if (t.includes('quicktime') || t.includes('mov')) return 'video/quicktime';
  if (t.includes('mp4')) return 'video/mp4';
  if (t.includes('webm')) return 'video/webm';
  return 'video/mp4';
}

function parseTranscript(text: string) {
  try {
    const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    try {
      const data = JSON.parse(clean);
      if (data.transcript && Array.isArray(data.transcript)) return data.transcript;
    } catch { /* ignore */ }

    const match = text.match(/\{[\s\S]*"transcript"[\s\S]*\}/);
    if (match) {
      const data = JSON.parse(match[0]);
      if (data.transcript && Array.isArray(data.transcript)) return data.transcript;
    }
    return null;
  } catch {
    return null;
  }
}

async function runWhisperCompatible(params: {
  endpoint: string;
  model: string;
  apiKey: string;
  file: Blob;
  geminiMime: string;
  mode: string;
  langHint: string;
}) {
  const whisperForm = new FormData();
  const whisperMime = params.file.type || params.geminiMime;
  const fileName = whisperMime.includes('quicktime')
    ? 'audio.mov'
    : whisperMime.includes('webm')
      ? 'audio.webm'
      : whisperMime.includes('ogg')
        ? 'audio.ogg'
        : 'audio.mp4';

  whisperForm.append('file', new File([params.file], fileName, { type: whisperMime }));
  whisperForm.append('model', params.model);

  if (params.mode === 'text') {
    if (params.langHint === 'ru' || params.langHint === 'en') {
      whisperForm.append('language', params.langHint);
    }
  } else {
    whisperForm.append('response_format', 'verbose_json');
    whisperForm.append('timestamp_granularities[]', 'word');
    whisperForm.append('timestamp_granularities[]', 'segment');
  }

  const res = await fetch(params.endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${params.apiKey}` },
    body: whisperForm,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    const err: any = new Error(`Whisper ${params.model} (${res.status}): ${errText.slice(0, 240)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();

  if (params.mode === 'text') {
    const text = String(data.text || '').trim();
    if (!text) throw new Error('Whisper returned empty text');
    return { text };
  }

  const words = (data.words || [])
    .map((w: any) => ({
      word: String(w.word || '').trim(),
      startSec: Number(w.start) || 0,
      endSec: Number(w.end) || Number(w.start) || 0,
      accent: String(w.word || '').trim().length >= 6 || /\d/.test(String(w.word || '')),
    }))
    .filter((w: any) => w.word.length > 0);

  const transcript = (data.segments || []).map((s: any) => ({
    text: String(s.text || '').trim(),
    start: s.start,
    end: s.end,
    accent: true,
  }));

  const finalTranscript =
    transcript.length > 0
      ? transcript
      : words.map((w: any) => ({ text: w.word, start: w.startSec, end: w.endSec, accent: w.accent }));

  if (finalTranscript.length === 0 && words.length === 0) {
    throw new Error('Whisper returned empty transcript');
  }

  return {
    text: String(data.text || finalTranscript.map((s: any) => s.text).join(' ')).trim(),
    transcript: finalTranscript,
    words,
    durationSec: Number(data.duration) || undefined,
  };
}

async function runGeminiTranscription(params: {
  apiKey: string;
  file: Blob;
  fileSizeMB: number;
  geminiMime: string;
  mode: string;
  langHint: string;
}) {
  const aiClient = new GoogleGenAI({ apiKey: params.apiKey });
  const models = getCandidateModels('fast', process.env.GEMINI_MODEL);

  const tryGenerateContent = async (parts: any[]) => {
    let lastError: any = null;
    for (const rawModel of models) {
      const modelName = normalizeModelName(rawModel);
      try {
        const result = await aiClient.models.generateContent({ model: modelName, contents: parts });
        const text = result.text || '';
        if (text) return { text, model: modelName };
      } catch (err: any) {
        lastError = err;
        console.warn(`[Transcribe] Gemini ${modelName} failed:`, err?.message || err);
      }
    }
    throw lastError || new Error('All Gemini transcription models failed');
  };

  if (params.mode === 'text') {
    if (params.fileSizeMB > 15) {
      throw new Error('File exceeds 15MB inline limit for Gemini text mode');
    }
    const buffer = Buffer.from(await params.file.arrayBuffer());
    const base64 = buffer.toString('base64');
    const prompt = `Transcribe this spoken audio verbatim into clean text with proper punctuation. Language hint: ${
      params.langHint || 'Russian or English'
    }. Return ONLY the transcribed text, no quotes, no markdown, no extra comments.`;
    const result = await tryGenerateContent([
      { text: prompt },
      { inlineData: { mimeType: params.geminiMime, data: base64 } },
    ]);
    const text = String(result.text || '').trim();
    if (!text) throw new Error('Gemini returned empty text');
    return { text, engine: 'gemini-free' };
  }

  if (params.fileSizeMB <= 15) {
    const buffer = Buffer.from(await params.file.arrayBuffer());
    const base64 = buffer.toString('base64');
    const result = await tryGenerateContent([
      { text: TRANSCRIPTION_PROMPT },
      { inlineData: { mimeType: params.geminiMime, data: base64 } },
    ]);
    const transcript = parseTranscript(result.text);
    if (!transcript) throw new Error('Gemini returned invalid transcript JSON');
    const words = transcript
      .map((t: any) => ({
        word: String(t.text || '').trim(),
        startSec: Number(t.start) || 0,
        endSec: Number(t.end) || Number(t.start) || 0,
        accent: Boolean(t.accent),
      }))
      .filter((w: any) => w.word.length > 0);
    return {
      text: transcript.map((t: any) => String(t.text || '').trim()).filter(Boolean).join(' '),
      transcript,
      words,
      engine: 'gemini-free',
    };
  }

  // Large files > 15MB via Gemini Files API
  const boundary = `----FormBoundary${Date.now()}`;
  const metaPart = JSON.stringify({ file: { mimeType: params.geminiMime, displayName: 'video_upload' } });
  const nodeBuffer = Buffer.from(await params.file.arrayBuffer());
  const metaBytes = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${params.geminiMime}\r\n\r\n`
  );
  const endBytes = Buffer.from(`\r\n--${boundary}--`);
  const body = Buffer.concat([metaBytes, nodeBuffer, endBytes]);

  const uploadRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=multipart&key=${params.apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'X-Goog-Upload-Protocol': 'multipart',
      },
      body,
    }
  );
  if (!uploadRes.ok) {
    const err: any = new Error(`Gemini File upload failed (${uploadRes.status})`);
    err.status = uploadRes.status;
    throw err;
  }

  const uploadData = await uploadRes.json();
  const fileUri = uploadData.file?.uri;
  if (!fileUri) throw new Error('Gemini File URI missing');

  const fileName = fileUri.split('/files/')[1];
  for (let attempts = 0; attempts < 10; attempts++) {
    await new Promise((r) => setTimeout(r, 2000));
    const stateRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files/${fileName}?key=${params.apiKey}`.replace('/upload/', '/')
    );
    const stateData = await stateRes.json();
    if (stateData.state === 'ACTIVE') break;
  }

  const result = await tryGenerateContent([
    { text: TRANSCRIPTION_PROMPT },
    { fileData: { mimeType: params.geminiMime, fileUri } },
  ]);
  const transcript = parseTranscript(result.text);
  if (!transcript) throw new Error(`Gemini returned invalid JSON: ${result.text.slice(0, 120)}`);
  const words = transcript
    .map((t: any) => ({
      word: String(t.text || '').trim(),
      startSec: Number(t.start) || 0,
      endSec: Number(t.end) || Number(t.start) || 0,
      accent: Boolean(t.accent),
    }))
    .filter((w: any) => w.word.length > 0);
  return { transcript, words, engine: 'gemini-file-free' };
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const fileUrl = formData.get('fileUrl') as string;
    const mode = String(formData.get('mode') || 'segments');
    const langHint = String(formData.get('language') || '').trim();
    let file = formData.get('file') as Blob;

    if (fileUrl && !file) {
      const res = await fetch(fileUrl);
      if (res.ok) file = await res.blob();
    }

    if (!file) {
      return NextResponse.json({ error: 'No file or URL provided' }, { status: 400 });
    }

    const fileSizeMB = file.size / 1024 / 1024;
    const geminiMime = detectGeminiMime(file.type);
    console.log(`[Transcribe] Processing ${fileSizeMB.toFixed(1)}MB, type: ${file.type}, mode: ${mode}`);

    const freeErrors: string[] = [];

    // 1. FREE PRIMARY: Groq Whisper large-v3-turbo (fast, free pool, word timestamps)
    if (fileSizeMB <= 25 && getProviderKeyPool('groq').length > 0) {
      try {
        const { result } = await runWithKeyPool({
          provider: 'groq',
          tier: 'free',
          operation: 'Транскрибация (Groq Whisper)',
          fn: (apiKey) =>
            runWhisperCompatible({
              endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
              model: 'whisper-large-v3-turbo',
              apiKey,
              file,
              geminiMime,
              mode,
              langHint,
            }),
        });
        return NextResponse.json({ ...result, engine: 'groq-whisper-free' });
      } catch (err: any) {
        freeErrors.push(`Groq: ${err?.message || err}`);
      }
    }

    // 2. FREE SECONDARY: Gemini Free Pool (inline <=15MB or Files API >15MB)
    if (getProviderKeyPool('gemini').length > 0) {
      try {
        const { result } = await runWithKeyPool({
          provider: 'gemini',
          tier: 'free',
          operation: 'Транскрибация (Gemini)',
          fn: (apiKey) => runGeminiTranscription({ apiKey, file, fileSizeMB, geminiMime, mode, langHint }),
        });
        return NextResponse.json(result);
      } catch (err: any) {
        freeErrors.push(`Gemini: ${err?.message || err}`);
      }
    }

    // 3. PAID FALLBACK: OpenAI whisper-1 (only when free pools failed or hit limits)
    if (fileSizeMB <= 25 && getProviderKeyPool('openai').length > 0) {
      const reason = freeErrors.join(' | ') || 'Бесплатные ключи не настроены';
      reportPaidModelFallback({
        operation: 'Транскрибация речи',
        freeProvider: 'Groq Whisper + Gemini',
        paidProvider: 'OpenAI',
        paidModel: 'whisper-1',
        reason,
      });

      try {
        const { result } = await runWithKeyPool({
          provider: 'openai',
          tier: 'paid',
          operation: 'Транскрибация (OpenAI fallback)',
          fn: (apiKey) =>
            runWhisperCompatible({
              endpoint: 'https://api.openai.com/v1/audio/transcriptions',
              model: 'whisper-1',
              apiKey,
              file,
              geminiMime,
              mode,
              langHint,
            }),
        });
        return NextResponse.json({ ...result, engine: 'openai-whisper-paid-fallback' });
      } catch (err: any) {
        console.error('[Transcribe] Paid OpenAI fallback failed:', err?.message || err);
      }
    }

    return NextResponse.json(
      {
        error:
          mode === 'text'
            ? 'Не удалось распознать речь. Попробуйте ещё раз.'
            : 'Не удалось расшифровать аудио. Проверьте лимиты бесплатных и резервных API.',
      },
      { status: 500 }
    );
  } catch (error: any) {
    console.error('[Transcribe] Global failure:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
