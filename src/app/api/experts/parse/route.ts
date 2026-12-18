import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getAuthContext } from '@/lib/auth';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import { safeJsonParse } from '@/lib/utils';
import {
  getExpertProfile,
  mergeParsedExpertData,
  updateExpertProfile,
} from '@/lib/experts/expertService';
import type { RawSourceMeta } from '@/lib/types/expertProfile';

export const maxDuration = 60;

const PARSE_SYSTEM_PROMPT = `Ты — Senior Brand Strategist. Твоя задача — извлечь из переданного документа/текста максимально КОНКРЕТНЫЙ структурированный портрет эксперта и его аудитории.
КРИТИЧЕСКИЕ ПРАВИЛА:
- НЕ сжимай факты в общие фразы. Сохраняй точные цифры, кейсы, суммы, сроки, формулировки болей и дословные цитаты клиентов.
- Если в тексте есть примеры постов/сценариев/транскриптов речи эксперта — сохрани 1-3 ярких фрагмента в sampleTranscripts (до 500 символов каждый).
- Не выдумывай факты, которых нет в источнике.

Верни СТРОГО валидный JSON:
{
  "name": "Имя эксперта или название проекта (если есть)",
  "niche": "Чёткое описание ниши и специализации",
  "audience_segments": [
    {
      "id": "aud_1",
      "label": "Кто этот сегмент",
      "pains": "Конкретные боли и затыки",
      "desires": "Чего хотят добиться",
      "clientQuotes": ["Дословная или живая цитата/вопрос клиента"]
    }
  ],
  "proof_bank": [
    {
      "id": "proof_1",
      "type": "case | personal_story | failure | fact",
      "title": "Короткий заголовок факта/кейса",
      "metricOrDetail": "Точная цифра, срок или конкретная деталь",
      "context": "При каких условиях это сработало"
    }
  ],
  "voice_profile": {
    "tone": "Тон голоса (напр. прямой, ироничный, спокойный практик)",
    "speakingStyle": "Как строит фразы, темп, лексика",
    "signaturePhrases": ["Характерная фраза 1"],
    "sampleTranscripts": ["Фрагмент живой речи из текста"]
  },
  "objections": [
    {
      "id": "obj_1",
      "objection": "Типовое возражение клиента",
      "reframe": "Как эксперт его снимает"
    }
  ],
  "offer": {
    "leadMagnet": "Бесплатный вход / чеклист / разбор",
    "keywordCta": "Кодовое слово для комментариев/директа",
    "mainProduct": "Основной продукт или услуга",
    "fomoTrigger": "Почему действовать выгодно сейчас (окно, ограничение, рост цены/конкуренции)",
    "mainEnemy": "С чем борется эксперт в нише (ложный подход конкурентов)"
  }
}`;

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const mammoth = await import('mammoth');
  const res = await mammoth.extractRawText({ buffer });
  return res.value || '';
}

export async function POST(req: NextRequest) {
  try {
    const { user, supabase } = await getAuthContext();
    const contentType = req.headers.get('content-type') || '';

    let expertId: string | null = null;
    let mode: 'merge' | 'replace' = 'merge';
    let rawText = '';
    let pdfBase64: string | null = null;
    let filename: string | undefined;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      expertId = (form.get('expertId') as string) || null;
      mode = form.get('mode') === 'replace' ? 'replace' : 'merge';
      const file = form.get('file') as File | null;
      const noteText = String(form.get('rawText') || '').trim();

      if (!file && !noteText) {
        return NextResponse.json({ success: false, error: 'Загрузите файл или вставьте текст.' }, { status: 400 });
      }

      if (file) {
        filename = file.name;
        const lower = file.name.toLowerCase();
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
          if (buffer.byteLength > 8 * 1024 * 1024) {
            return NextResponse.json({ success: false, error: 'PDF слишком большой (макс. 8 МБ).' }, { status: 400 });
          }
          pdfBase64 = buffer.toString('base64');
        } else if (lower.endsWith('.docx')) {
          rawText = await extractTextFromDocx(buffer);
        } else if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
          rawText = buffer.toString('utf-8');
        } else {
          return NextResponse.json(
            { success: false, error: 'Поддерживаются файлы .pdf, .docx, .txt, .md' },
            { status: 400 }
          );
        }
      }

      if (noteText) {
        rawText = rawText ? `${rawText}\n\n${noteText}` : noteText;
      }
    } else {
      const body = await req.json();
      expertId = body.expertId || null;
      mode = body.mode === 'replace' ? 'replace' : 'merge';
      rawText = String(body.rawText || '').trim();
    }

    if (!pdfBase64 && rawText.trim().length < 20) {
      return NextResponse.json(
        { success: false, error: 'Текст слишком короткий (минимум 20 символов).' },
        { status: 400 }
      );
    }

    const { data: profileRow } = await supabase
      .from('profiles')
      .select('synthetic_training_data')
      .eq('id', user.id)
      .single();

    const byokKey = (profileRow?.synthetic_training_data as any)?.gemini_api_key;
    const apiKey = byokKey || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ success: false, error: 'GEMINI_API_KEY is not configured' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const candidates = getCandidateModels('pro', process.env.GEMINI_MODEL_PRO);

    const parts: any[] = [
      {
        text: `${PARSE_SYSTEM_PROMPT}\n\n${rawText ? `ТЕКСТ ИСТОЧНИКА:\n${rawText.slice(0, 35000)}` : 'Проанализируй приложенный PDF документ.'}`,
      },
    ];
    if (pdfBase64) {
      parts.push({ inlineData: { mimeType: 'application/pdf', data: pdfBase64 } });
    }

    let parsed: any = null;
    let lastError: any = null;
    for (const rawModel of candidates) {
      const modelName = normalizeModelName(rawModel);
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: parts,
          config: { responseMimeType: 'application/json', temperature: 0.25 },
        });
        const candidateJson = safeJsonParse<any>(res.text || '');
        if (candidateJson && typeof candidateJson === 'object') {
          parsed = candidateJson;
          break;
        }
      } catch (e: any) {
        lastError = e;
      }
    }

    if (!parsed) {
      throw lastError || new Error('Не удалось разобрать документ. Попробуйте вставить текст или уменьшить размер файла.');
    }

    const existing = await getExpertProfile(supabase, user.id, expertId);
    const sourceMeta: RawSourceMeta = {
      id: `src_${Date.now()}`,
      kind: filename ? 'file' : 'text',
      filename,
      addedAt: new Date().toISOString(),
      excerpt: (rawText || filename || 'PDF').slice(0, 400),
    };

    const mergedUpdates = mergeParsedExpertData(existing, parsed, mode, sourceMeta);
    const updated = await updateExpertProfile(supabase, user.id, existing.id, mergedUpdates);

    return NextResponse.json({ success: true, expert: updated });
  } catch (error: any) {
    const status = error?.message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ success: false, error: error.message || 'Parse failed' }, { status });
  }
}
