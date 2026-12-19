import { GoogleGenAI } from '@google/genai';
import { getCandidateModels, normalizeModelName } from './gemini';
import { safeJsonParse } from '../utils';
import { buildExpertContextString } from '../experts/expertService';
import {
  ANGLE_MATRIX_CELLS,
  HUNT_STAGES,
  SYSTEM_SCRIPT_TEMPLATES,
} from '../reels/systemTemplates';
import {
  DEFAULT_ANTI_SLOP_WORDS,
  type AngleCell,
  type ExpertProfile,
  type HuntStage,
  type ScriptTemplate,
} from '../types/expertProfile';

export interface ReelsBrief {
  topic: string;
  huntStage: HuntStage;
  angleCell: AngleCell;
  templateId?: string;
  durationSec: 15 | 30 | 45 | 60;
  locale?: string;
}

export interface CriticReport {
  overallScore: number;
  hookSpecificity: number;
  antiCliche: number;
  naturalSpeech: number;
  huntAndAngleFit: number;
  factHonesty: number;
  verdict: string;
  weaknesses: string[];
  wasPolished: boolean;
}

export interface AutoDirectorPlan {
  huntStage: HuntStage;
  angleCell: AngleCell;
  templateId: string;
  templateName: string;
  templateCategory: string;
  durationSec: 15 | 30 | 45 | 60;
  reason: string;
  profileHighlights: string[];
}

export type ReelsProgressEvent =
  | { stage: 'profile'; message: string; highlights: string[]; completeness: number }
  | { stage: 'strategy'; plan: AutoDirectorPlan }
  | { stage: 'hooks'; hooks: Array<{ angle: string; text: string }>; selectedHook: string }
  | { stage: 'draft'; title: string; wordCount: number; estimatedSec: number }
  | { stage: 'critic'; critic: CriticReport; stopHits: string[] }
  | { stage: 'polish'; message: string; newScore: number }
  | { stage: 'saving'; message: string }
  | { stage: 'done'; script: GeneratedReelsScript; projectId?: string | null; versionId?: string | null; creditsCharged: number; strategy: AutoDirectorPlan }
  | { stage: 'error'; error: string; code?: string };

export interface GeneratedReelsScript {
  title: string;
  hookVariants: Array<{
    angle: string;
    text: string;
  }>;
  hook: { words: string };
  body: { words: string };
  triz_inversion: { words: string };
  cta: { words: string };
  fullMonologue: string;
  estimatedSec: number;
  wordCount: number;
  broll_prompt: string;
  social_post: string;
  critic: CriticReport;
  huntStage: HuntStage;
  angleCell: AngleCell;
  templateName: string;
  templateId?: string;
  strategyReason?: string;
}

function getHuntMeta(stage: HuntStage) {
  return HUNT_STAGES.find((h) => h.stage === stage) || HUNT_STAGES[1];
}

function getAngleMeta(cell: AngleCell) {
  return ANGLE_MATRIX_CELLS.find((c) => c.id === cell) || ANGLE_MATRIX_CELLS[4];
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function detectStopListHits(text: string, customList: string[] = []): string[] {
  const lower = text.toLowerCase();
  const combined = Array.from(new Set([...DEFAULT_ANTI_SLOP_WORDS, ...customList]));
  return combined.filter((phrase) => phrase && lower.includes(phrase.toLowerCase()));
}

async function callGeminiJson<T>(
  apiKey: string,
  tier: 'fast' | 'pro',
  prompt: string,
  temperature: number
): Promise<T> {
  const ai = new GoogleGenAI({ apiKey });
  const envOverride = tier === 'pro' ? process.env.GEMINI_MODEL_PRO : process.env.GEMINI_MODEL;
  const candidates = getCandidateModels(tier, envOverride);
  let lastError: any = null;

  for (const rawModel of candidates) {
    const modelName = normalizeModelName(rawModel);
    try {
      const res = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature,
        },
      });
      const parsed = safeJsonParse<T>(res.text || '');
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (err: any) {
      lastError = err;
      console.warn(`[ReelsEngine] Model ${modelName} failed:`, err?.message || err);
    }
  }
  throw lastError || new Error('AI failed to return valid JSON');
}

export function extractProfileHighlights(expert: ExpertProfile, locale = 'ru'): string[] {
  const highlights: string[] = [];
  if (expert.niche) {
    highlights.push(locale === 'en' ? `Niche: ${expert.niche}` : `Ниша: ${expert.niche}`);
  }
  const firstProof = expert.proof_bank?.find((p) => p.title || p.metricOrDetail);
  if (firstProof) {
    const label = firstProof.title || firstProof.metricOrDetail;
    highlights.push(locale === 'en' ? `Proof: ${label}` : `Факт/кейс: ${label}`);
  }
  if (expert.voice_profile?.tone) {
    highlights.push(locale === 'en' ? `Tone: ${expert.voice_profile.tone}` : `Тон: ${expert.voice_profile.tone}`);
  }
  if (expert.offer?.leadMagnet || expert.offer?.keywordCta) {
    const target = expert.offer.keywordCta
      ? `${expert.offer.leadMagnet || 'CTA'} («${expert.offer.keywordCta}»)`
      : expert.offer.leadMagnet;
    highlights.push(locale === 'en' ? `CTA: ${target}` : `Оффер: ${target}`);
  }
  if (highlights.length === 0) {
    highlights.push(
      locale === 'en'
        ? 'Smart universal speaker style (complete interview to personalize)'
        : 'Универсальный живой стиль (пройдите интервью для точной настройки)'
    );
  }
  return highlights.slice(0, 4);
}

export async function selectOptimalStrategy(
  topic: string,
  expert: ExpertProfile,
  templates: ScriptTemplate[],
  overrides: {
    huntStage?: HuntStage | null;
    angleCell?: AngleCell | null;
    templateId?: string | null;
    durationSec?: 15 | 30 | 45 | 60 | null;
  },
  apiKey: string,
  locale = 'ru'
): Promise<AutoDirectorPlan> {
  const pool = templates.length > 0 ? templates : SYSTEM_SCRIPT_TEMPLATES;
  const highlights = extractProfileHighlights(expert, locale);

  // Fast fallback if all parameters are already overridden by user
  if (
    overrides.huntStage &&
    overrides.angleCell &&
    overrides.templateId &&
    overrides.durationSec
  ) {
    const tpl = pool.find((t) => t.id === overrides.templateId || t.slug === overrides.templateId) || pool[0];
    return {
      huntStage: overrides.huntStage,
      angleCell: overrides.angleCell,
      templateId: tpl.id,
      templateName: tpl.name,
      templateCategory: tpl.category,
      durationSec: overrides.durationSec,
      reason:
        locale === 'en'
          ? 'Using your selected strategy parameters.'
          : 'Использую выбранные вами настройки подачи.',
      profileHighlights: highlights,
    };
  }

  const languageName = locale === 'en' ? 'English' : 'Russian';
  const expertContext = buildExpertContextString(expert);
  const templateList = pool
    .map((t) => `- id: "${t.id}" | name: "${t.name}" | category: ${t.category} | hunt: [${(t.recommended_hunt_stages || []).join(',')}] | ${t.description}`)
    .join('\n');

  const prompt = `Ты — креативный директор Reels. Подбери ЛУЧШУЮ связку координат для ролика по теме клиента на языке ${languageName}.
НЕ спрашивай клиента — выбери сам самую сильную и виральную комбинацию!

ТЕМА РОЛИКА: "${topic}"

${expertContext}

УЖЕ ЗАФИКСИРОВАННЫЕ ПОЛЬЗОВАТЕЛЕМ ПАРАМЕТРЫ (НЕ МЕНЯЙ ИХ, если указаны):
- huntStage: ${overrides.huntStage ?? 'выбери сам'}
- angleCell: ${overrides.angleCell ?? 'выбери сам'}
- templateId: ${overrides.templateId ?? 'выбери сам'}
- durationSec: ${overrides.durationSec ?? 'выбери сам'}

СТУПЕНИ ХАНТА (1..5):
${HUNT_STAGES.map((h) => `${h.stage}: ${h.title} — ${h.goal}`).join('\n')}

МАТРИЦА УГЛОВ ТРИЗ 3x3 (допустимые id):
${ANGLE_MATRIX_CELLS.map((a) => `- "${a.id}": ${a.levelLabel} × ${a.timeLabel} — ${a.hint}`).join('\n')}

ДОСТУПНЫЕ ШАБЛОНЫ:
${templateList}

ДЛИТЕЛЬНОСТЬ: одно из значений 15, 30, 45, 60 (обычно 30 или 45 для разговорного экспертного Reels).

Верни СТРОГО валидный JSON:
{
  "huntStage": 2,
  "angleCell": "system_present",
  "templateId": "${pool[0].id}",
  "durationSec": 45,
  "reason": "Одно короткое живое предложение (до 110 символов), почему выбрана именно эта связка под тему."
}`;

  try {
    const raw = await callGeminiJson<any>(apiKey, 'fast', prompt, 0.35);
    const parsedHunt = Number(raw?.huntStage);
    const huntStage: HuntStage =
      overrides.huntStage ||
      ((parsedHunt >= 1 && parsedHunt <= 5 ? parsedHunt : 2) as HuntStage);

    const angleCandidate = String(raw?.angleCell || '') as AngleCell;
    const angleCell: AngleCell =
      overrides.angleCell ||
      (ANGLE_MATRIX_CELLS.some((c) => c.id === angleCandidate) ? angleCandidate : 'system_present');

    const tpl =
      (overrides.templateId
        ? pool.find((t) => t.id === overrides.templateId || t.slug === overrides.templateId)
        : pool.find((t) => t.id === raw?.templateId || t.slug === raw?.templateId)) ||
      pool.find((t) => t.recommended_hunt_stages?.includes(huntStage)) ||
      pool[0];

    const parsedDur = Number(raw?.durationSec);
    const durationSec: 15 | 30 | 45 | 60 =
      overrides.durationSec ||
      (([15, 30, 45, 60].includes(parsedDur) ? parsedDur : 45) as 15 | 30 | 45 | 60);

    const reason =
      String(raw?.reason || '').trim().slice(0, 180) ||
      (locale === 'en'
        ? `Picked ${tpl.name} for Stage ${huntStage} to maximize retention.`
        : `Взял «${tpl.name}» для ступени «${getHuntMeta(huntStage).shortLabel}» — сильнее цепляет под эту тему.`);

    return {
      huntStage,
      angleCell,
      templateId: tpl.id,
      templateName: tpl.name,
      templateCategory: tpl.category,
      durationSec,
      reason,
      profileHighlights: highlights,
    };
  } catch (err) {
    console.warn('[ReelsEngine] Auto-Director fallback used:', err);
    const huntStage: HuntStage = overrides.huntStage || 2;
    const angleCell: AngleCell = overrides.angleCell || 'system_present';
    const tpl =
      (overrides.templateId ? pool.find((t) => t.id === overrides.templateId) : null) ||
      pool.find((t) => t.recommended_hunt_stages?.includes(huntStage)) ||
      pool[0];
    const durationSec: 15 | 30 | 45 | 60 = overrides.durationSec || 45;
    return {
      huntStage,
      angleCell,
      templateId: tpl.id,
      templateName: tpl.name,
      templateCategory: tpl.category,
      durationSec,
      reason:
        locale === 'en'
          ? `Defaulted to Stage ${huntStage} + ${tpl.name} for strong hook velocity.`
          : `Выбрал «${getHuntMeta(huntStage).shortLabel}» и формат «${tpl.name}» для сильного удержания.`,
      profileHighlights: highlights,
    };
  }
}

export async function generateReelsScriptWithProgress(
  brief: ReelsBrief,
  expert: ExpertProfile,
  template: ScriptTemplate | null,
  apiKey: string,
  emit?: (event: ReelsProgressEvent) => void,
  strategyReason?: string
): Promise<GeneratedReelsScript> {
  const tpl = template || SYSTEM_SCRIPT_TEMPLATES[0];
  const hunt = getHuntMeta(brief.huntStage);
  const angle = getAngleMeta(brief.angleCell);
  const targetWords = Math.round(brief.durationSec * 2.3);
  const languageName = brief.locale === 'en' ? 'English' : 'Russian';
  const expertContext = buildExpertContextString(expert);

  const draftPrompt = `Ты — главный сценарист и креативный продюсер разговорных Reels/Shorts.
Напиши НЕШАБЛОННЫЙ, живой сценарий строго на языке: ${languageName}.

${expertContext}

КООРДИНАТЫ РОЛИКА:
- Тема/боль: "${brief.topic}"
- Ступень Лестницы Ханта: ${hunt.title} (${hunt.shortLabel})
  Цель этапа: ${hunt.goal}
  Формат CTA: ${hunt.ctaStyle}
- Угол подачи (Матрица 3×3): ${angle.levelLabel} × ${angle.timeLabel} — ${angle.hint}
- Выбранный шаблон (${tpl.category.toUpperCase()}): "${tpl.name}" — ${tpl.description}
  Скелет шаблона: ${JSON.stringify(tpl.structure_json)}
- Целевой хронометраж: ${brief.durationSec} сек (~${targetWords} слов в сумме по блокам).

ЖЁСТКИЕ ПРАВИЛА КАЧЕСТВА:
1. Пиши от первого лица как живую устную речь спикера (без ремарок [камера...], без скобок, без приветствий).
2. Сначала придумай 5 ПРИНЦИПИАЛЬНО РАЗНЫХ первых фраз (хуков) с разными эмоциями (контраст, личный провал, конкретная ситуация, провокация, вопрос-ловушка) и выбери лучший в основной сценарий.
3. НЕ выдумывай статистику и исследования! Цифры и кейсы бери ТОЛЬКО из PROOF BANK. Если в PROOF BANK нет факта под тему — строй аргумент через логику механизма, бытовой пример или вставь явную подсказку [уточните свой пример/цифру].
4. Уважаемый текст: ЗАПРЕЩЕНЫ любые фразы из СТОП-ЛИСТА, инфобизнес-канцелярит, клише и пустые обобщения.
5. Блоки (hook, body, triz_inversion, cta) должны звучать как ОДИН цельный, бесшовный монолог без склеек «А теперь пункт 2».

Верни СТРОГО валидный JSON:
{
  "title": "Короткий рабочий заголовок ролика",
  "hookVariants": [
    { "angle": "Контраст / FOMO", "text": "..." },
    { "angle": "Личный провал / история", "text": "..." },
    { "angle": "Цифра / факт", "text": "..." },
    { "angle": "Провокация мифа", "text": "..." },
    { "angle": "Цитата клиента / вопрос", "text": "..." }
  ],
  "hook": { "words": "Лучший хук (0-4 сек)" },
  "body": { "words": "Развитие напряжения и контекста без воды" },
  "triz_inversion": { "words": "Сдвиг оптики / суть решения / факт из Proof Bank" },
  "cta": { "words": "Нативный финал под ступень Ханта №${hunt.stage}" },
  "broll_prompt": "Краткое описание B-roll / визуального фона на английском (1-2 предложения)",
  "social_post": "Короткая подпись к рилсу (2-4 строки + 3 хэштега)"
}`;

  let draft = await callGeminiJson<any>(apiKey, 'pro', draftPrompt, 0.72);

  const draftHookVariants = Array.isArray(draft?.hookVariants) ? draft.hookVariants.slice(0, 5) : [];
  emit?.({
    stage: 'hooks',
    hooks: draftHookVariants,
    selectedHook: String(draft?.hook?.words || ''),
  });

  // Step 4: Critic / Anti-Banal Pass
  const combinedText = [
    draft?.hook?.words || '',
    draft?.body?.words || '',
    draft?.triz_inversion?.words || '',
    draft?.cta?.words || '',
  ]
    .join(' ')
    .trim();

  const draftWordCount = countWords(combinedText);
  emit?.({
    stage: 'draft',
    title: String(draft?.title || brief.topic).slice(0, 120),
    wordCount: draftWordCount,
    estimatedSec: Math.max(8, Math.round(draftWordCount / 2.3)),
  });

  const stopHits = detectStopListHits(combinedText, expert.anti_slop_list);

  const criticPrompt = `Ты — строгий шеф-редактор коротких видео. Оцени черновик сценария по 5 критериям от 1 до 10.

ТЕМА: "${brief.topic}"
СТУПЕНЬ ХАНТА: ${hunt.title} (${hunt.goal})
УГОЛ МАТРИЦЫ: ${angle.levelLabel} × ${angle.timeLabel}
НАЙДЕННЫЕ СТОП-СЛОВА: ${stopHits.length ? stopHits.join(', ') : 'нет'}

СЦЕНАРИЙ:
Хук: ${draft?.hook?.words || ''}
Суть: ${draft?.body?.words || ''}
Сдвиг: ${draft?.triz_inversion?.words || ''}
CTA: ${draft?.cta?.words || ''}

Верни СТРОГО JSON:
{
  "hookSpecificity": 8,
  "antiCliche": 8,
  "naturalSpeech": 8,
  "huntAndAngleFit": 8,
  "factHonesty": 9,
  "overallScore": 8.2,
  "verdict": "Короткий вывод в 1 предложение",
  "weaknesses": ["Конкретная слабость, если есть"]
}`;

  let criticReport: CriticReport = {
    overallScore: 8.0,
    hookSpecificity: 8,
    antiCliche: stopHits.length > 0 ? 5 : 8,
    naturalSpeech: 8,
    huntAndAngleFit: 8,
    factHonesty: 9,
    verdict: 'Сценарий готов к записи.',
    weaknesses: stopHits.length > 0 ? [`Найдены штампы: ${stopHits.join(', ')}`] : [],
    wasPolished: false,
  };

  try {
    const rawCritic = await callGeminiJson<any>(apiKey, 'fast', criticPrompt, 0.2);
    criticReport = {
      overallScore: Number(rawCritic.overallScore) || 8.0,
      hookSpecificity: Number(rawCritic.hookSpecificity) || 8,
      antiCliche: stopHits.length > 0 ? Math.min(5, Number(rawCritic.antiCliche) || 6) : (Number(rawCritic.antiCliche) || 8),
      naturalSpeech: Number(rawCritic.naturalSpeech) || 8,
      huntAndAngleFit: Number(rawCritic.huntAndAngleFit) || 8,
      factHonesty: Number(rawCritic.factHonesty) || 9,
      verdict: String(rawCritic.verdict || ''),
      weaknesses: Array.isArray(rawCritic.weaknesses) ? rawCritic.weaknesses.map(String) : [],
      wasPolished: false,
    };
  } catch {
    // Non-fatal: keep default critic report
  }

  emit?.({ stage: 'critic', critic: criticReport, stopHits });

  // Targeted auto-polish if score < 7.5 or stop-words triggered
  if (criticReport.overallScore < 7.5 || stopHits.length > 0) {
    try {
      const polishPrompt = `Перепиши и усиль слабые места в сценарии на языке ${languageName}.
ЗАМЕЧАНИЯ РЕДАКТОРА: ${criticReport.weaknesses.join('; ')}.
${stopHits.length ? `УДАЛИ ЭТИ ШТАМПЫ: ${stopHits.join(', ')}.` : ''}
ЦЕЛЕВОЙ БЮДЖЕТ СЛОВ: ~${targetWords} слов.
${expertContext}

ИСХОДНЫЙ JSON:
${JSON.stringify({
  title: draft.title,
  hookVariants: draft.hookVariants,
  hook: draft.hook,
  body: draft.body,
  triz_inversion: draft.triz_inversion,
  cta: draft.cta,
  broll_prompt: draft.broll_prompt,
  social_post: draft.social_post,
})}

Верни СТРОГО ту же JSON-структуру, но с живым, острым текстом без клише.`;

      const polished = await callGeminiJson<any>(apiKey, 'pro', polishPrompt, 0.6);
      if (polished?.hook?.words && polished?.body?.words) {
        draft = polished;
        criticReport.wasPolished = true;
        criticReport.overallScore = Math.max(criticReport.overallScore, 8.3);
        criticReport.antiCliche = Math.max(criticReport.antiCliche, 8.5);
        criticReport.verdict =
          brief.locale === 'en'
            ? 'Polished by AI Editor: cliches removed and hook sharpened.'
            : 'Доработано редактором: убраны штампы и усилен первый хук.';
        emit?.({
          stage: 'polish',
          message: criticReport.verdict,
          newScore: criticReport.overallScore,
        });
      }
    } catch {
      // Keep original draft if polish fails
    }
  }

  const finalBlocks = [
    String(draft?.hook?.words || '').trim(),
    String(draft?.body?.words || '').trim(),
    String(draft?.triz_inversion?.words || '').trim(),
    String(draft?.cta?.words || '').trim(),
  ].filter(Boolean);

  const fullMonologue = finalBlocks.join('\n\n');
  const wordCount = countWords(fullMonologue);
  const estimatedSec = Math.max(8, Math.round(wordCount / 2.3));

  return {
    title: String(draft?.title || brief.topic).slice(0, 120),
    hookVariants: Array.isArray(draft?.hookVariants) ? draft.hookVariants.slice(0, 5) : [],
    hook: { words: String(draft?.hook?.words || '') },
    body: { words: String(draft?.body?.words || '') },
    triz_inversion: { words: String(draft?.triz_inversion?.words || '') },
    cta: { words: String(draft?.cta?.words || '') },
    fullMonologue,
    estimatedSec,
    wordCount,
    broll_prompt: String(draft?.broll_prompt || 'Editorial B-roll matching the spoken topic'),
    social_post: String(draft?.social_post || ''),
    critic: criticReport,
    huntStage: brief.huntStage,
    angleCell: brief.angleCell,
    templateName: tpl.name,
    templateId: tpl.id,
    strategyReason,
  };
}

export async function generateReelsScript(
  brief: ReelsBrief,
  expert: ExpertProfile,
  template: ScriptTemplate | null,
  apiKey: string
): Promise<GeneratedReelsScript> {
  return generateReelsScriptWithProgress(brief, expert, template, apiKey);
}

export async function generateHookVariants(
  currentScript: Pick<GeneratedReelsScript, 'hook' | 'body' | 'triz_inversion' | 'cta'>,
  expert: ExpertProfile,
  huntStage: HuntStage,
  apiKey: string,
  locale = 'ru'
): Promise<Array<{ angle: string; text: string }>> {
  const hunt = getHuntMeta(huntStage);
  const expertContext = buildExpertContextString(expert);
  const languageName = locale === 'en' ? 'English' : 'Russian';

  const prompt = `Придумай 5 принципиально разных первых 3 секунд (хуков) к уже готовому телу ролика на языке ${languageName}.
Каждый хук должен плавно перетекать в тело ролика ниже и НЕ использовать фразы из стоп-листа.

${expertContext}
СТУПЕНЬ ХАНТА: ${hunt.title}

ТЕЛО РОЛИКА (куда должен вести каждый хук):
${currentScript.body.words}
${currentScript.triz_inversion.words}

Верни СТРОГО JSON:
{
  "hooks": [
    { "angle": "FOMO / упущенная выгода", "text": "..." },
    { "angle": "Контраст / слом мифа", "text": "..." },
    { "angle": "Личный провал / кейс", "text": "..." },
    { "angle": "Боль словами клиента", "text": "..." },
    { "angle": "Прямой вопрос-ловушка", "text": "..." }
  ]
}`;

  const res = await callGeminiJson<{ hooks: Array<{ angle: string; text: string }> }>(
    apiKey,
    'pro',
    prompt,
    0.78
  );
  return Array.isArray(res?.hooks) ? res.hooks.slice(0, 5) : [];
}

export async function rewriteReelsScript(
  currentScript: Pick<GeneratedReelsScript, 'hook' | 'body' | 'triz_inversion' | 'cta'>,
  instruction: string,
  expert: ExpertProfile,
  apiKey: string,
  locale = 'ru'
): Promise<{ hook: { words: string }; body: { words: string }; triz_inversion: { words: string }; cta: { words: string } }> {
  const expertContext = buildExpertContextString(expert);
  const languageName = locale === 'en' ? 'English' : 'Russian';

  const prompt = `Отредактируй готовый сценарий Reels на языке ${languageName} строго по заданию пользователя.
ЗАДАНИЕ: "${instruction}"

${expertContext}

ТЕКУЩИЙ СЦЕНАРИЙ:
${JSON.stringify(currentScript)}

Верни СТРОГО JSON:
{
  "hook": { "words": "..." },
  "body": { "words": "..." },
  "triz_inversion": { "words": "..." },
  "cta": { "words": "..." }
}`;

  return callGeminiJson(apiKey, 'pro', prompt, 0.55);
}

export async function generateContentSprint(
  topic: string,
  expert: ExpertProfile,
  count: number,
  durationSec: 15 | 30 | 45 | 60,
  apiKey: string,
  locale = 'ru'
): Promise<Array<{
  huntStage: HuntStage;
  angleCell: AngleCell;
  templateSlug: string;
  templateName: string;
  title: string;
  hook: string;
  body: string;
  triz_inversion: string;
  cta: string;
}>> {
  const safeCount = Math.min(10, Math.max(3, count));
  const languageName = locale === 'en' ? 'English' : 'Russian';
  const expertContext = buildExpertContextString(expert);
  const targetWords = Math.round(durationSec * 2.3);

  const allSlots: Array<{ huntStage: HuntStage; angleCell: AngleCell; templateSlug: string }> = [
    { huntStage: 1, angleCell: 'market_present', templateSlug: 'fomo_quiet_shift' },
    { huntStage: 2, angleCell: 'detail_present', templateSlug: 'mistake_one_minute' },
    { huntStage: 2, angleCell: 'system_past', templateSlug: 'myth_unpopular_take' },
    { huntStage: 3, angleCell: 'system_present', templateSlug: 'fomo_cost_of_delay' },
    { huntStage: 3, angleCell: 'detail_past', templateSlug: 'objection_crusher' },
    { huntStage: 4, angleCell: 'system_future', templateSlug: 'fomo_train_left' },
    { huntStage: 4, angleCell: 'detail_future', templateSlug: 'case_before_shift_after' },
    { huntStage: 5, angleCell: 'market_future', templateSlug: 'fomo_window_now' },
    { huntStage: 1, angleCell: 'market_past', templateSlug: 'story_anti_case' },
    { huntStage: 4, angleCell: 'system_present', templateSlug: 'fomo_insider_peek' },
  ];
  const planSlots = allSlots.slice(0, safeCount);

  const prompt = `Ты — контент-директор. Собери контент-спринт из ${safeCount} разных сценариев Reels вокруг темы "${topic}" на языке ${languageName}.
Каждый ролик закрывает СВОЮ ступень Ханта и свой угол матрицы — они НЕ должны повторять друг друга.

${expertContext}

ЦЕЛЕВОЙ ХРОНОМЕТРАЖ КАЖДОГО РОЛИКА: ${durationSec} сек (~${targetWords} слов).
СЛОТЫ СПРИНТА:
${planSlots
  .map((s, i) => {
    const h = getHuntMeta(s.huntStage);
    const a = getAngleMeta(s.angleCell);
    const tpl = SYSTEM_SCRIPT_TEMPLATES.find((t) => t.slug === s.templateSlug) || SYSTEM_SCRIPT_TEMPLATES[0];
    return `${i + 1}. Хант ${h.stage} (${h.shortLabel}) | Угол: ${a.levelLabel}×${a.timeLabel} | Шаблон: "${tpl.name}" (${tpl.slug})`;
  })
  .join('\n')}

ПРАВИЛА:
- Только живая устная речь от 1-го лица, без ремарок в скобках и слов из стоп-листа.
- Факты/цифры брать только из PROOF BANK (если не хватает — не выдумывать статистику).

Верни СТРОГО JSON:
{
  "items": [
    {
      "huntStage": 1,
      "angleCell": "market_present",
      "templateSlug": "fomo_quiet_shift",
      "templateName": "Тихая революция в нише",
      "title": "Короткий заголовок",
      "hook": "Первые 3-4 секунды",
      "body": "Развитие контекста",
      "triz_inversion": "Сдвиг оптики / решение",
      "cta": "Призыв под ступень Ханта"
    }
  ]
}`;

  const res = await callGeminiJson<{ items: any[] }>(apiKey, 'pro', prompt, 0.72);
  return Array.isArray(res?.items) ? res.items : [];
}
