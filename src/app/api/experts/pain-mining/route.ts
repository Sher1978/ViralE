import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getAuthContext } from '@/lib/auth';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import { safeJsonParse } from '@/lib/utils';
import { buildExpertContextString, getExpertProfile } from '@/lib/experts/expertService';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const { rawFeedback, expertId } = await req.json();

    if (!rawFeedback || String(rawFeedback).trim().length < 20) {
      return NextResponse.json(
        { success: false, error: 'Вставьте отзывы, комментарии или переписку (минимум 20 символов).' },
        { status: 400 }
      );
    }

    const [{ data: profileRow }, expert] = await Promise.all([
      supabase.from('profiles').select('synthetic_training_data').eq('id', user.id).single(),
      getExpertProfile(supabase, user.id, expertId),
    ]);

    const apiKey =
      (profileRow?.synthetic_training_data as any)?.gemini_api_key ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, { status: 500 });
    }

    const expertCtx = buildExpertContextString(expert);
    const prompt = `Ты — нейромаркетолог и редактор коротких видео.
Тебе дали сырые сообщения/комментарии/отзывы реальных клиентов эксперта.
Вытащи из них 8 сильных тем для Reels/Shorts, используя ДОСЛОВНЫЕ боли и формулировки клиентов (без банального инфобиз-языка).

ПОРТРЕТ ЭКСПЕРТА:
${expertCtx}

СЫРЫЕ СООБЩЕНИЯ / ОТЗЫВЫ КЛИЕНТОВ:
${String(rawFeedback).slice(0, 20000)}

Верни СТРОГО валидный JSON:
{
  "topics": [
    {
      "topic": "Цепляющая конкретная тема для ролика",
      "clientQuote": "Фраза/боль из исходного текста, на которую опирается тема",
      "huntStage": 2,
      "angleCell": "detail_present",
      "whyItWorks": "Короткое объяснение триггера"
    }
  ]
}`;

    const ai = new GoogleGenAI({ apiKey });
    const candidates = getCandidateModels('pro', process.env.GEMINI_MODEL_PRO);

    let parsed: any = null;
    for (const rawModel of candidates) {
      try {
        const res = await ai.models.generateContent({
          model: normalizeModelName(rawModel),
          contents: prompt,
          config: { responseMimeType: 'application/json', temperature: 0.45 },
        });
        const data = safeJsonParse<any>(res.text || '');
        if (data?.topics && Array.isArray(data.topics)) {
          parsed = data;
          break;
        }
      } catch {
        // try next model
      }
    }

    if (!parsed?.topics) {
      throw new Error('Не удалось извлечь темы из текста.');
    }

    return NextResponse.json({ success: true, topics: parsed.topics });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
