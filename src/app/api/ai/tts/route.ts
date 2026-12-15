import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getAuthContext } from '@/lib/auth';
import { deductCredits, refundCredits } from '@/lib/credits';
import { checkPlanEntitlement, OPERATION_COSTS } from '@/lib/pricing';
import { storageService } from '@/lib/services/storageService';
import { supabaseAdmin } from '@/lib/supabase';
import type { WordTiming } from '@/lib/types/viraliTimeline';

export const runtime = 'nodejs';
export const maxDuration = 60;

const FALLBACK_VOICES = [
  { voice_id: 'alloy', name: 'Alloy (Standard)', labels: { accent: 'Multilingual', gender: 'Neutral', tier: 'standard' } },
  { voice_id: 'nova', name: 'Nova (Standard)', labels: { accent: 'Multilingual', gender: 'Female', tier: 'standard' } },
  { voice_id: 'onyx', name: 'Onyx (Standard)', labels: { accent: 'Multilingual', gender: 'Male', tier: 'standard' } },
  { voice_id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah (ElevenLabs)', labels: { accent: 'American', gender: 'Female', tier: 'premium' } },
  { voice_id: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam (ElevenLabs)', labels: { accent: 'American', gender: 'Male', tier: 'premium' } },
  { voice_id: 'XB0fDUnXU5powFXDhCwa', name: 'Charlotte (ElevenLabs)', labels: { accent: 'English', gender: 'Female', tier: 'premium' } },
  { voice_id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel (ElevenLabs)', labels: { accent: 'British', gender: 'Male', tier: 'premium' } },
  { voice_id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel (ElevenLabs)', labels: { accent: 'American', gender: 'Female', tier: 'premium' } },
];

const OPENAI_VOICES = new Set(['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer', 'verse']);

async function getElevenLabsKey(authHeader: string | null): Promise<string | null> {
  if (authHeader) {
    try {
      const schema = process.env.NEXT_PUBLIC_SUPABASE_SCHEMA || 'public';
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          db: { schema },
          global: { headers: { Authorization: authHeader } }
        }
      );
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('elevenlabs_api_key').eq('id', user.id).single();
        if (profile?.elevenlabs_api_key && profile.elevenlabs_api_key.trim() !== '') {
          return profile.elevenlabs_api_key.trim();
        }
      }
    } catch { /* ignore */ }
  }

  return process.env.ELEVENLABS_API_KEY || null;
}

/**
 * Converts ElevenLabs character-level alignment into WordTiming[].
 */
export function alignmentToWords(alignment: {
  characters?: string[];
  character_start_times_seconds?: number[];
  character_end_times_seconds?: number[];
} | undefined): WordTiming[] {
  if (!alignment?.characters?.length) return [];
  const chars = alignment.characters;
  const starts = alignment.character_start_times_seconds || [];
  const ends = alignment.character_end_times_seconds || [];

  const words: WordTiming[] = [];
  let buf = '';
  let wordStart: number | null = null;
  let wordEnd = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const st = Number(starts[i] ?? wordEnd);
    const en = Number(ends[i] ?? st);

    if (/\s/.test(ch)) {
      if (buf.trim().length > 0 && wordStart !== null) {
        const clean = buf.trim();
        words.push({
          word: clean,
          startSec: Number(wordStart.toFixed(3)),
          endSec: Number(Math.max(wordStart + 0.05, wordEnd).toFixed(3)),
          accent: clean.length >= 6 || /\d/.test(clean),
        });
      }
      buf = '';
      wordStart = null;
    } else {
      if (wordStart === null) wordStart = st;
      buf += ch;
      wordEnd = en;
    }
  }

  if (buf.trim().length > 0 && wordStart !== null) {
    const clean = buf.trim();
    words.push({
      word: clean,
      startSec: Number(wordStart.toFixed(3)),
      endSec: Number(Math.max(wordStart + 0.05, wordEnd).toFixed(3)),
      accent: clean.length >= 6 || /\d/.test(clean),
    });
  }

  return words;
}

async function alignAudioWithWhisper(audioBuffer: ArrayBuffer, openaiKey: string): Promise<{ words: WordTiming[]; durationSec: number }> {
  const whisperForm = new FormData();
  whisperForm.append('file', new File([audioBuffer], 'tts.mp3', { type: 'audio/mpeg' }));
  whisperForm.append('model', 'whisper-1');
  whisperForm.append('response_format', 'verbose_json');
  whisperForm.append('timestamp_granularities[]', 'word');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${openaiKey}` },
    body: whisperForm,
  });

  if (!res.ok) {
    return { words: [], durationSec: 0 };
  }

  const data = await res.json();
  const words: WordTiming[] = (data.words || [])
    .map((w: any) => ({
      word: String(w.word || '').trim(),
      startSec: Number(w.start) || 0,
      endSec: Number(w.end) || Number(w.start) || 0,
      accent: String(w.word || '').trim().length >= 6 || /\d/.test(String(w.word || '')),
    }))
    .filter((w: WordTiming) => w.word.length > 0);

  const durationSec = Number(data.duration) || (words.length ? words[words.length - 1].endSec : 0);
  return { words, durationSec };
}

// GET — list available voices
export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization');
  const apiKey = await getElevenLabsKey(authHeader);
  const standardVoices = FALLBACK_VOICES.filter((v) => v.labels.tier === 'standard');

  if (!apiKey) return NextResponse.json({ voices: FALLBACK_VOICES });

  try {
    const res = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': apiKey },
    });
    if (!res.ok) return NextResponse.json({ voices: FALLBACK_VOICES });
    const data = await res.json();
    const elevenVoices = (data.voices || []).slice(0, 20).map((v: any) => ({
      ...v,
      labels: { ...(v.labels || {}), tier: 'premium' },
    }));
    return NextResponse.json({ voices: [...standardVoices, ...elevenVoices] });
  } catch {
    return NextResponse.json({ voices: FALLBACK_VOICES });
  }
}

// POST — generate TTS audio (supports Standard OpenAI gpt-4o-mini-tts and Premium ElevenLabs /with-timestamps)
export async function POST(req: Request) {
  let chargedUserId: string | null = null;
  let chargedAmount = 0;
  let reqProjectId: string | undefined;

  try {
    const { user, supabase: authorizedSupabase } = await getAuthContext();
    const { data: profile } = await authorizedSupabase
      .from('profiles')
      .select('elevenlabs_api_key, tier')
      .eq('id', user.id)
      .single();

    const body = await req.json();
    const {
      text,
      voice_id = 'alloy',
      model_id = 'eleven_multilingual_v2',
      projectId,
      tier: requestedTier,
      withTimestamps = false,
      instructions,
    } = body;
    reqProjectId = projectId;

    if (!text || String(text).trim().length === 0) {
      return NextResponse.json({ error: 'Text is required' }, { status: 400 });
    }

    const userHasByok = !!(profile?.elevenlabs_api_key && profile.elevenlabs_api_key.trim() !== '');
    const resolvedTier: 'standard' | 'premium' =
      requestedTier === 'standard' || requestedTier === 'premium'
        ? requestedTier
        : OPENAI_VOICES.has(voice_id)
          ? 'standard'
          : 'premium';

    if (resolvedTier === 'premium') {
      const entitlement = checkPlanEntitlement(profile, 'elevenlabs_tts', {
        hasByokElevenlabs: userHasByok,
      });
      if (!entitlement.allowed) {
        return NextResponse.json(
          { error: entitlement.reason, requiredPlan: entitlement.requiredPlan, code: 'PLAN_ENTITLEMENT_REQUIRED' },
          { status: 403 }
        );
      }

      const apiKey = userHasByok ? profile!.elevenlabs_api_key!.trim() : process.env.ELEVENLABS_API_KEY;
      if (!apiKey) {
        return NextResponse.json({ error: 'ElevenLabs API key not configured' }, { status: 400 });
      }

      if (!userHasByok) {
        await deductCredits(
          supabaseAdmin,
          user.id,
          OPERATION_COSTS.ADDON_TTS_ELEVENLABS,
          'TTS_GEN_PREMIUM',
          projectId
        );
        chargedUserId = user.id;
        chargedAmount = OPERATION_COSTS.ADDON_TTS_ELEVENLABS;
      }

      if (withTimestamps) {
        const elRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice_id}/with-timestamps`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': apiKey,
          },
          body: JSON.stringify({
            text,
            model_id,
            voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true },
          }),
        });

        if (!elRes.ok) {
          const errText = await elRes.text();
          throw new Error(`ElevenLabs TTS failed: ${errText}`);
        }

        const elData = await elRes.json();
        const audioBuffer = Buffer.from(elData.audio_base64, 'base64');
        const words = alignmentToWords(elData.alignment);
        const durationSec = words.length ? words[words.length - 1].endSec : 10;

        const audioBlob = new Blob([audioBuffer], { type: 'audio/mpeg' });
        const audioUrl = await storageService.uploadFileDirect(
          audioBlob,
          `tts/${user.id}/${Date.now()}.mp3`,
          'media'
        );

        if (!audioUrl) throw new Error('Failed to store generated TTS audio');

        return NextResponse.json({
          success: true,
          audioUrl,
          durationSec,
          words,
          ttsTier: userHasByok ? 'byok' : 'premium',
        });
      }

      // Legacy binary audio/mpeg response
      const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice_id}`, {
        method: 'POST',
        headers: {
          Accept: 'audio/mpeg',
          'Content-Type': 'application/json',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify({
          text,
          model_id,
          voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true },
        }),
      });

      if (!response.ok) {
        const err = await response.text();
        let errorMessage = 'TTS generation failed';
        try {
          const errData = JSON.parse(err);
          if (errData.detail?.status === 'quota_exceeded') errorMessage = 'ElevenLabs quota exceeded: На счету недостаточно минут.';
          else if (errData.detail?.message) errorMessage = errData.detail.message;
        } catch { }
        throw new Error(errorMessage);
      }

      const audioBuffer = await response.arrayBuffer();
      return new NextResponse(audioBuffer, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(audioBuffer.byteLength) },
      });
    }

    // ── STANDARD TIER: OpenAI gpt-4o-mini-tts ────────────────────────────────
    const openaiKey = process.env.OPENAI_API_KEY;
    if (!openaiKey) {
      return NextResponse.json({ error: 'OPENAI_API_KEY is not configured' }, { status: 400 });
    }

    await deductCredits(
      supabaseAdmin,
      user.id,
      OPERATION_COSTS.ADDON_TTS_STANDARD,
      'TTS_GEN_STANDARD',
      projectId
    );
    chargedUserId = user.id;
    chargedAmount = OPERATION_COSTS.ADDON_TTS_STANDARD;

    const openaiVoice = OPENAI_VOICES.has(voice_id) ? voice_id : 'alloy';
    const oaiRes = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        voice: openaiVoice,
        input: text,
        instructions: instructions || 'Speak naturally, clearly, and energetically for a short-form vertical video.',
        response_format: 'mp3',
      }),
    });

    if (!oaiRes.ok) {
      const errText = await oaiRes.text();
      throw new Error(`OpenAI TTS failed: ${errText}`);
    }

    const audioBuffer = await oaiRes.arrayBuffer();

    if (!withTimestamps) {
      return new NextResponse(audioBuffer, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(audioBuffer.byteLength) },
      });
    }

    const [{ words, durationSec }, audioUrl] = await Promise.all([
      alignAudioWithWhisper(audioBuffer, openaiKey),
      storageService.uploadFileDirect(
        new Blob([audioBuffer], { type: 'audio/mpeg' }),
        `tts/${user.id}/${Date.now()}.mp3`,
        'media'
      ),
    ]);

    if (!audioUrl) throw new Error('Failed to store generated TTS audio');

    return NextResponse.json({
      success: true,
      audioUrl,
      durationSec: durationSec || 10,
      words,
      ttsTier: 'standard',
    });
  } catch (error: any) {
    if (chargedUserId && chargedAmount > 0) {
      await refundCredits(supabaseAdmin, chargedUserId, chargedAmount, 'Авто-возврат: ошибка генерации TTS', reqProjectId).catch(() => {});
    }
    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json({ error: 'Insufficient credits' }, { status: 402 });
    }
    console.error('[TTS API] Error:', error);
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}
