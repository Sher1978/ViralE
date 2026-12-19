import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';

export const maxDuration = 120; // Large iOS videos need more time

const TRANSCRIPTION_PROMPT = `Transcribe the spoken audio in this video precisely.
The audio is likely in RUSSIAN or ENGLISH.
Return ONLY a raw JSON object in this exact format:
{"transcript": [{"text": "WORD", "start": 0.5, "end": 0.8, "accent": true}]}
CRITICAL: 
1. Every single word MUST be its own separate entry.
2. Set "accent": true for words that carry semantic weight.
3. If there is background noise, focus ONLY on the primary human voice.`;

// Detect the correct MIME type for Gemini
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

// Parse transcript from Gemini response text
function parseTranscript(text: string) {
  try {
    const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    
    // Attempt 1: Direct JSON parse
    try {
      const data = JSON.parse(clean);
      if (data.transcript && Array.isArray(data.transcript)) return data.transcript;
    } catch (e) {}

    // Attempt 2: Regex extraction
    const match = text.match(/\{[\s\S]*"transcript"[\s\S]*\}/);
    if (match) {
      const data = JSON.parse(match[0]);
      if (data.transcript && Array.isArray(data.transcript)) return data.transcript;
    }
    return null;
  } catch (e) {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ error: 'Gemini API key is missing on server' }, { status: 500 });
    }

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

    // ── FAST TEXT-ONLY PATH (voice notes for topics, interview, edits) ─────
    if (mode === 'text') {
      if (openaiKey && fileSizeMB <= 25) {
        try {
          const whisperForm = new FormData();
          const whisperMime = file.type || geminiMime;
          const fileName = whisperMime.includes('quicktime') ? 'audio.mov' :
                           whisperMime.includes('webm') ? 'audio.webm' :
                           whisperMime.includes('ogg') ? 'audio.ogg' : 'audio.mp4';
          whisperForm.append('file', new File([file], fileName, { type: whisperMime }));
          whisperForm.append('model', 'whisper-1');
          if (langHint === 'ru' || langHint === 'en') {
            whisperForm.append('language', langHint);
          }
          const whisperRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${openaiKey}` },
            body: whisperForm,
          });
          if (whisperRes.ok) {
            const whisperData = await whisperRes.json();
            const text = String(whisperData.text || '').trim();
            if (text) {
              return NextResponse.json({ text, engine: 'whisper' });
            }
          }
        } catch (e: any) {
          console.warn('[Transcribe] Whisper text mode failed, falling back to Gemini:', e.message);
        }
      }

      if (fileSizeMB <= 15) {
        const aiClient = new GoogleGenAI({ apiKey });
        const buffer = Buffer.from(await file.arrayBuffer());
        const base64 = buffer.toString('base64');
        const models = getCandidateModels('fast', process.env.GEMINI_MODEL);
        const prompt = `Transcribe this spoken audio verbatim into clean text with proper punctuation. Language hint: ${langHint || 'Russian or English'}. Return ONLY the transcribed text, no quotes, no markdown, no extra comments.`;
        for (const rawModel of models) {
          const modelName = normalizeModelName(rawModel);
          try {
            const result = await aiClient.models.generateContent({
              model: modelName,
              contents: [
                { text: prompt },
                { inlineData: { mimeType: geminiMime, data: base64 } },
              ],
            });
            const text = String(result.text || '').trim();
            if (text) {
              return NextResponse.json({ text, engine: 'gemini' });
            }
          } catch (err: any) {
            console.warn(`[Transcribe] Gemini text mode ${modelName} failed:`, err.message || err);
          }
        }
      }
      return NextResponse.json({ error: 'Не удалось распознать речь. Попробуйте ещё раз.' }, { status: 500 });
    }

    // ── PRIMARY PATH: OpenAI Whisper (Fast & Stable, 5-10s) ─────────────────
    if (openaiKey && fileSizeMB <= 25) {
      console.log('[Transcribe] Using Whisper as primary path...');
      try {
        const whisperForm = new FormData();
        const whisperMime = file.type || geminiMime;
        const fileName = whisperMime.includes('quicktime') ? 'audio.mov' : 
                         whisperMime.includes('webm') ? 'audio.webm' : 'audio.mp4';
        
        whisperForm.append('file', new File([file], fileName, { type: whisperMime }));
        whisperForm.append('model', 'whisper-1');
        whisperForm.append('response_format', 'verbose_json');
        whisperForm.append('timestamp_granularities[]', 'word');
        whisperForm.append('timestamp_granularities[]', 'segment');

        const whisperRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}` },
          body: whisperForm,
        });

        if (whisperRes.ok) {
          const whisperData = await whisperRes.json();
          const words = (whisperData.words || []).map((w: any) => ({
            word: String(w.word || '').trim(),
            startSec: Number(w.start) || 0,
            endSec: Number(w.end) || Number(w.start) || 0,
            accent: String(w.word || '').trim().length >= 6 || /\d/.test(String(w.word || '')),
          })).filter((w: any) => w.word.length > 0);

          const transcript = (whisperData.segments || []).map((s: any) => ({
            text: s.text.trim(), start: s.start, end: s.end, accent: true
          }));

          // Fallback: if Whisper returned words without segments, synthesize transcript entries from words
          const finalTranscript = transcript.length > 0
            ? transcript
            : words.map((w: any) => ({ text: w.word, start: w.startSec, end: w.endSec, accent: w.accent }));

          if (finalTranscript.length > 0 || words.length > 0) {
            console.log(`[Transcribe] Whisper success, segments: ${finalTranscript.length}, words: ${words.length}`);
            return NextResponse.json({
              text: String(whisperData.text || finalTranscript.map((s: any) => s.text).join(' ')).trim(),
              transcript: finalTranscript,
              words,
              durationSec: Number(whisperData.duration) || undefined,
            });
          }
        } else {
          const errText = await whisperRes.text();
          console.warn('[Transcribe] Whisper failed, falling back to Gemini:', errText);
        }
      } catch (e: any) {
        console.warn('[Transcribe] Whisper exception:', e.message);
      }
    }

    // ── FALLBACK PATH: Gemini (For large files or if Whisper fails) ─────────
    console.log('[Transcribe] Falling back to Gemini...');
    const aiClient = new GoogleGenAI({ apiKey });

    const tryGenerateContent = async (
      client: GoogleGenAI,
      parts: any[]
    ) => {
      const models = getCandidateModels('fast', process.env.GEMINI_MODEL);
      let lastError: any = null;
      for (const rawModel of models) {
        const modelName = normalizeModelName(rawModel);
        try {
          console.log(`[Transcribe] Attempting transcription using model: ${modelName}...`);
          const result = await client.models.generateContent({
            model: modelName,
            contents: parts
          });
          const text = result.text || '';
          if (text) {
            console.log(`[Transcribe] Success with model: ${modelName}`);
            return { text, model: modelName };
          }
        } catch (err: any) {
          console.warn(`[Transcribe] Model ${modelName} failed:`, err.message || err);
          lastError = err;
        }
      }
      throw lastError || new Error('All Gemini model fallbacks failed');
    };
    
    // Inline path for small-ish files
    if (fileSizeMB <= 15) {
      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const base64 = buffer.toString('base64');
        const result = await tryGenerateContent(aiClient, [
          { text: TRANSCRIPTION_PROMPT },
          { inlineData: { mimeType: geminiMime, data: base64 } },
        ]);
        const transcript = parseTranscript(result.text);
        if (transcript) {
          const words = transcript.map((t: any) => ({
            word: String(t.text || '').trim(),
            startSec: Number(t.start) || 0,
            endSec: Number(t.end) || Number(t.start) || 0,
            accent: Boolean(t.accent),
          })).filter((w: any) => w.word.length > 0);
          return NextResponse.json({
            text: transcript.map((t: any) => String(t.text || '').trim()).filter(Boolean).join(' '),
            transcript,
            words,
          });
        }
      } catch (e: any) {
        console.warn('[Transcribe] Gemini Inline exception:', e.message);
        return NextResponse.json({ 
          error: `[Gemini Inline Error] ${e.message}` 
        }, { status: 500 });
      }
    }

    // File API path for large files
    let fileUri: string | null = null;
    try {
      const boundary = `----FormBoundary${Date.now()}`;
      const metaPart = JSON.stringify({ file: { mimeType: geminiMime, displayName: 'video_upload' } });
      const nodeBuffer = Buffer.from(await file.arrayBuffer());
      const metaBytes = Buffer.from(`--${boundary}\r\nContent-Type: application/json\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${geminiMime}\r\n\r\n`);
      const endBytes = Buffer.from(`\r\n--${boundary}--`);
      const body = Buffer.concat([metaBytes, nodeBuffer, endBytes]);

      const uploadRes = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=multipart&key=${apiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
          'X-Goog-Upload-Protocol': 'multipart',
        },
        body,
      });

      if (uploadRes.ok) {
        const uploadData = await uploadRes.json();
        fileUri = uploadData.file?.uri;
        if (fileUri) {
          const fileName = fileUri.split('/files/')[1];
          let attempts = 0;
          while (attempts < 10) {
            await new Promise(r => setTimeout(r, 2000));
            const stateRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/files/${fileName}?key=${apiKey}`);
            const stateData = await stateRes.json();
            if (stateData.state === 'ACTIVE') break;
            attempts++;
          }
          const result = await tryGenerateContent(aiClient, [
            { text: TRANSCRIPTION_PROMPT },
            { fileData: { mimeType: geminiMime, fileUri } }
          ]);
          const rawText = result.text;
          const transcript = parseTranscript(rawText);
          if (transcript) {
            const words = transcript.map((t: any) => ({
              word: String(t.text || '').trim(),
              startSec: Number(t.start) || 0,
              endSec: Number(t.end) || Number(t.start) || 0,
              accent: Boolean(t.accent),
            })).filter((w: any) => w.word.length > 0);
            return NextResponse.json({ transcript, words, engine: 'gemini-file' });
          }
          
          return NextResponse.json({ 
            error: `[Gemini] Неверный формат ответа: ${rawText.slice(0, 150)}...` 
          }, { status: 500 });
        }
      }
    } catch (e: any) {
      console.error('[Transcribe] Gemini File API exception:', e.message);
      return NextResponse.json({
        error: `[Gemini File API Error] ${e.message}`
      }, { status: 500 });
    }

    return NextResponse.json({
      error: 'Не удалось расшифровать аудио. Попробуйте еще раз или проверьте лимиты API.'
    }, { status: 500 });

  } catch (error: any) {
    console.error('[Transcribe] Global failure:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
