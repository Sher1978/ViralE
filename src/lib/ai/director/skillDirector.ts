import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { getAnthropicClient } from '@/lib/ai/anthropic';
import { getCandidateModels, normalizeModelName } from '@/lib/ai/gemini';
import { getProviderKeyPool, reportPaidModelFallback, runWithKeyPool } from '@/lib/ai/keyPool';
import { validateAndFixTimeline } from '@/lib/timeline/qaValidator';
import { resolveBRollRequests, type RawBRollRequest } from './mediaResolver';
import type { SkillBrandAsset, UserMontageSkill } from '@/lib/types/montageSkill';
import type {
  CameraTrackEvent,
  InputMode,
  KeepSegment,
  MotionOverlayScene,
  SfxEvent,
  ViraliTimeline,
  WordTiming,
} from '@/lib/types/viraliTimeline';

export interface RunSkillDirectorParams {
  inputMode: InputMode;
  durationSec: number;
  words: WordTiming[];
  masterAudioUrl: string;
  masterVideoUrl?: string;
  keepSegments?: KeepSegment[];
  ttsTier?: 'standard' | 'premium' | 'byok';
  skill: UserMontageSkill;
  brandAssets: SkillBrandAsset[];
  clarifications?: Record<string, string>;
  userPrompt?: string;
  includeSubtitles?: boolean;
  watermark?: boolean;
  fps?: 30 | 60;
  allowAiImages?: boolean;
  allowAiVideo?: boolean;
  allowCustomHtmlL2?: boolean;
}

const DIRECTOR_TOOLS: Anthropic.Tool[] = [
  {
    name: 'add_camera_cut',
    description: 'Schedule a dynamic camera movement on the speaker video (talking_head mode).',
    input_schema: {
      type: 'object',
      properties: {
        startSec: { type: 'number' },
        durationSec: { type: 'number' },
        action: {
          type: 'string',
          enum: ['micro_zoom', 'punch_zoom', 'scale_to_circle', 'move_left', 'split_top_bottom', 'pip_right', 'full_screen'],
        },
        targetScale: { type: 'number' },
      },
      required: ['startSec', 'durationSec', 'action'],
    },
  },
  {
    name: 'add_broll_clip',
    description: 'Insert B-Roll footage or image (mandatory to cover visual pacing in user_voice & ai_voice modes, and great for cutaways in talking_head).',
    input_schema: {
      type: 'object',
      properties: {
        startSec: { type: 'number' },
        endSec: { type: 'number' },
        source: { type: 'string', enum: ['brand_asset', 'pexels_search', 'flux_generate', 'ai_video'] },
        queryOrPrompt: { type: 'string', description: 'English search query for Pexels or detailed visual prompt for Flux/asset match' },
        assetId: { type: 'string', description: 'Optional brand asset UUID if source=brand_asset' },
        layout: { type: 'string', enum: ['full_screen', 'split_top', 'pip_card'] },
        kenBurns: { type: 'string', enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'none'] },
        transitionIn: { type: 'string', enum: ['fade', 'slide_up', 'wipe_left', 'zoom_blur', 'cut'] },
      },
      required: ['startSec', 'endSec', 'source', 'queryOrPrompt'],
    },
  },
  {
    name: 'add_overlay_scene',
    description: 'Add a motion graphics card/infographic (chart, list, quote, stat_callout, comparison_card, tweet_card, icon_badge).',
    input_schema: {
      type: 'object',
      properties: {
        startSec: { type: 'number' },
        endSec: { type: 'number' },
        type: {
          type: 'string',
          enum: ['kinetic_quote', 'chart', 'list', 'stat_callout', 'comparison_card', 'tweet_card', 'icon_badge'],
        },
        layoutMode: { type: 'string', enum: ['floating_hud', 'split_screen', 'pip_side_card', 'full_slide'] },
        chartVariant: { type: 'string', enum: ['vertical_bars', 'horizontal_progress', 'radial_gauge'] },
        title: { type: 'string' },
        quoteText: { type: 'string' },
        highlightKeywords: { type: 'array', items: { type: 'string' } },
        items: { type: 'array', items: { type: 'string' } },
        values: { type: 'array', items: { type: 'number' } },
        labels: { type: 'array', items: { type: 'string' } },
        statValue: { type: 'string' },
        statLabel: { type: 'string' },
        beforeTitle: { type: 'string' },
        beforeValue: { type: 'string' },
        afterTitle: { type: 'string' },
        afterValue: { type: 'string' },
        iconName: { type: 'string' },
        author: { type: 'string' },
      },
      required: ['startSec', 'endSec', 'type', 'layoutMode'],
    },
  },
  {
    name: 'add_sfx_cue',
    description: 'Trigger a sound effect synced to a scene transition or card entrance.',
    input_schema: {
      type: 'object',
      properties: {
        timeSec: { type: 'number' },
        type: { type: 'string', enum: ['whoosh', 'pop', 'click', 'riser', 'glitch'] },
        volume: { type: 'number' },
      },
      required: ['timeSec', 'type'],
    },
  },
];

const CUSTOM_HTML_TOOL: Anthropic.Tool = {
  name: 'add_custom_html_scene',
  description: 'Agency Level-2: Generate a custom 1080x1920 HTML+CSS+GSAP animated scene when standard overlay cards cannot match the skill reference. Never use <script> tags, fetch, cookies, or external URLs.',
  input_schema: {
    type: 'object',
    properties: {
      startSec: { type: 'number' },
      endSec: { type: 'number' },
      layoutMode: { type: 'string', enum: ['floating_hud', 'full_slide'] },
      html: { type: 'string', description: 'Pure HTML inside the scene container (no <script> tags)' },
      css: { type: 'string', description: 'Scoped CSS rules' },
      gsapScript: { type: 'string', description: 'GSAP animation body receiving `tl` and `root` (e.g. tl.from(root.querySelector(".card"), { y: 40, opacity: 0, duration: 0.5 }))' },
    },
    required: ['startSec', 'endSec', 'html', 'css', 'gsapScript'],
  },
};

function buildSkillSystemPrompt(params: RunSkillDirectorParams): string {
  const { skill, brandAssets, inputMode, durationSec, clarifications, userPrompt } = params;
  const learnedRulesBlock =
    skill.learned_rules && skill.learned_rules.length > 0
      ? skill.learned_rules.map((r) => `- [${r.date}] (${r.category}): ${r.rule}`).join('\n')
      : '- Нет накопленных замечаний.';

  const assetsBlock =
    brandAssets.length > 0
      ? brandAssets
          .map((a) => `- id: "${a.id}", type: ${a.asset_type}, desc: "${a.description || ''}", tags: [${(a.tags || []).join(', ')}]`)
          .join('\n')
      : '- Брендовые ассеты не загружены (используй pexels_search или flux_generate).';

  const modeRules =
    inputMode === 'talking_head'
      ? `РЕЖИМ: TALKING HEAD (видео спикера). Спикер в кадре ~${Math.round((skill.pacing_metrics?.speakerOnCameraRatio ?? 0.6) * 100)}% времени. Используй add_camera_cut каждые ~${skill.pacing_metrics?.avgCutIntervalSec ?? 3.5}с + накладывай инфографику и редкие B-Roll перебивки.`
      : `РЕЖИМ: FACELESS (${inputMode}). Спикера на видео НЕТ! Весь экран 0..${durationSec.toFixed(1)}с обязан быть заполнен: чередуй add_broll_clip (pexels_search / brand_asset${params.allowAiImages ? ' / flux_generate' : ''}) и add_overlay_scene (full_slide / floating_hud) каждые ${skill.pacing_metrics?.avgCutIntervalSec ?? 3.0}с.`;

  return `Ты — Senior AI Motion Director сервиса Virali AI. Ты режиссируешь вертикальное видео 9:16 (1080×1920), строго следуя персональному Скиллу клиента.

### ПЕРСОНАЛЬНЫЙ СКИЛЛ КЛИЕНТА: "${skill.name}"
${skill.skill_markdown || 'Чистый современный монтаж с высоким удержанием.'}

### МЕТРИКИ РИТМА (ОБЯЗАТЕЛЬНО СОБЛЮДАТЬ)
- Средний интервал смены плана: ${skill.pacing_metrics?.avgCutIntervalSec ?? 3.5} сек
- Зумов в минуту: ${skill.pacing_metrics?.zoomFrequencyPerMin ?? 8}
- Плотность SFX: ${skill.pacing_metrics?.sfxDensity ?? 'medium'}
- Разрешённые раскладки спикера: ${(skill.layout_grammar?.talkingHeadModes || ['full_screen', 'floating_hud']).join(', ')}
- Мемные гифки: ${skill.layout_grammar?.allowReactionGifs ? 'разрешены умеренно' : 'ЗАПРЕЩЕНЫ'}

### LEARNED USER PREFERENCES (NEVER VIOLATE — НАРУШЕНИЕ ЗАПРЕЩЕНО!)
${learnedRulesBlock}

### БРЕНДОВЫЕ АССЕТЫ КЛИЕНТА (ПРИОРИТЕТ ВЫШЕ СТОКОВ)
${assetsBlock}

### ${modeRules}
- Длительность ролика: ${durationSec.toFixed(2)} сек. Не выходи за пределы [0, ${durationSec.toFixed(2)}].
- КРИТИЧЕСКИЕ ПРАВИЛА КАЧЕСТВЕННОГО МОНТАЖА (OUT-OF-THE-BOX REELS):
  * СМЫСЛ ПРЕВЫШЕ ВСЕГО: НИКОГДА не добавляй \`chart\` или \`stat_callout\`, если в конкретной фразе транскрипта НЕТ реальных чисел или процентов! Не выдумывай цифры (+300%, графики роста и т.д.).
  * НИКОГДА не добавляй \`comparison_card\`, если в фразе нет явного противопоставления ("было / стало", "ошибка / правильно", "вместо").
  * НИКОГДА не добавляй \`list\`, если спикер не перечисляет шаги/причины/пункты.
  * Для обычной разговорной речи без цифр используй:
    1) чистые короткие \`kinetic_quote\` (3–7 ударных слов из речи с 1–2 \`highlightKeywords\`);
    2) контекстный B-Roll (\`add_broll_clip\` с точным английским запросом под метафору);
    3) лаконичные \`icon_badge\` с коротким тезисом и релевантным \`iconName\` (trend | clock | warning | check | lightbulb | target | zap | shield);
    4) «воздух» — в режиме \`talking_head\` 30–40% хронометража спикер должен оставаться чистым в кадре с плавным зумом, без лишних карточек!
  * НЕ используй \`scale_to_circle\` (овальная рамка некрасиво режет лицо). Предпочитай \`micro_zoom\`, \`punch_zoom\`, \`floating_hud\` и \`split_top_bottom\`.
  * Разнообразие: не ставь два одинаковых \`layoutMode\` подряд, чередуй \`floating_hud\`, \`split_screen\` и \`full_slide\` (только для ключевой кульминации).
- Safe Zones: верхняя зона (y >= 110px), нижняя зона субтитров (y = 78-84%), правый край x <= 960px.
- Уточнения клиента: ${JSON.stringify(clarifications || {})}
- Доп. пожелание: ${userPrompt || 'Максимальное удержание внимания, чистый современный дизайн уровня топовых Reels/Shorts без лишнего визуального шума.'}`;
}

export async function runSkillDrivenDirector(params: RunSkillDirectorParams): Promise<ViraliTimeline> {
  const systemPrompt = buildSkillSystemPrompt(params);
  const wordsTranscript = params.words
    .map((w) => `[${w.startSec.toFixed(2)}s] ${w.word}`)
    .join(' ');

  const cameraTrack: CameraTrackEvent[] = [];
  const rawBRollRequests: RawBRollRequest[] = [];
  const overlayScenes: MotionOverlayScene[] = [];
  const sfxEvents: SfxEvent[] = [];

  let usedProvider = 'procedural';
  const freeErrors: string[] = [];

  const buildJsonPrompt = () => `${systemPrompt}

ТРАНСКРИПТ ПО СЛОВАМ:
${wordsTranscript.slice(0, 10000)}

Верни СТРОГО JSON (без markdown) с планом монтажа (никогда не выдумывай цифры для chart/stat_callout, если их нет в речи):
{
  "cameraTrack": [{"startSec": 0, "durationSec": 3.0, "action": "punch_zoom", "targetScale": 1.07}],
  "bRollRequests": [{"startSec": 0, "endSec": 3.5, "source": "pexels_search", "queryOrPrompt": "entrepreneur working laptop", "layout": "full_screen", "kenBurns": "zoom_in", "transitionIn": "fade"}],
  "overlayScenes": [{"startSec": 1.8, "endSec": 5.0, "type": "kinetic_quote", "layoutMode": "floating_hud", "props": {"quoteText": "Короткий инсайт из речи", "highlightKeywords": ["инсайт"]}}],
  "sfxEvents": [{"timeSec": 1.8, "type": "whoosh", "volume": 0.6}]
}`;

  const hydrateParsedJson = (parsed: any, prefix: string) => {
    (parsed.cameraTrack || []).forEach((c: any, i: number) =>
      cameraTrack.push({
        id: `${prefix}_cam_${i}`,
        startSec: Number(c.startSec) || 0,
        durationSec: Number(c.durationSec) || 3,
        action: c.action || 'micro_zoom',
        targetScale: Number(c.targetScale) || 1.04,
      })
    );
    (parsed.bRollRequests || []).forEach((b: any, i: number) =>
      rawBRollRequests.push({
        id: `${prefix}_br_${i}`,
        startSec: Number(b.startSec) || 0,
        endSec: Number(b.endSec) || 3,
        source: b.source || 'pexels_search',
        queryOrPrompt: String(b.queryOrPrompt || 'abstract modern motion'),
        assetId: b.assetId,
        layout: b.layout || 'full_screen',
        kenBurns: b.kenBurns || 'zoom_in',
        transitionIn: b.transitionIn || 'fade',
      })
    );
    (parsed.overlayScenes || []).forEach((o: any, i: number) =>
      overlayScenes.push({
        id: `${prefix}_ov_${i}`,
        startSec: Number(o.startSec) || 0,
        endSec: Number(o.endSec) || 4,
        type: o.type || 'kinetic_quote',
        layoutMode: o.layoutMode || 'floating_hud',
        chartVariant: o.chartVariant || 'vertical_bars',
        visualSeed: (i * 29) % 100,
        props: o.props || {},
      })
    );
    (parsed.sfxEvents || []).forEach((s: any, i: number) =>
      sfxEvents.push({
        id: `${prefix}_sfx_${i}`,
        timeSec: Number(s.timeSec) || 0,
        type: s.type || 'whoosh',
        volume: Number(s.volume) || 0.6,
      })
    );
  };

  // 1. FREE PRIMARY: Gemini Free Pool (Structured JSON)
  if (getProviderKeyPool('gemini').length > 0) {
    try {
      const jsonPrompt = buildJsonPrompt();
      const { result: parsed } = await runWithKeyPool({
        provider: 'gemini',
        tier: 'free',
        operation: 'Режиссура монтажа (Gemini)',
        fn: async (apiKey) => {
          const ai = new GoogleGenAI({ apiKey });
          const modelCandidates = getCandidateModels('fast');
          let lastErr: any = null;
          for (const rawModel of modelCandidates) {
            const modelName = normalizeModelName(rawModel);
            try {
              const res = await ai.models.generateContent({
                model: modelName,
                contents: jsonPrompt,
                config: { responseMimeType: 'application/json', temperature: 0.35 },
              });
              const data = JSON.parse(
                (res.text || '{}').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
              );
              if (data && (data.cameraTrack?.length || data.bRollRequests?.length || data.overlayScenes?.length)) {
                return data;
              }
            } catch (e: any) {
              lastErr = e;
            }
          }
          throw lastErr || new Error('Gemini director produced empty timeline');
        },
      });
      hydrateParsedJson(parsed, 'gem');
      if (cameraTrack.length > 0 || rawBRollRequests.length > 0 || overlayScenes.length > 0) {
        usedProvider = 'gemini';
      }
    } catch (err: any) {
      freeErrors.push(`Gemini: ${err?.message || err}`);
      console.warn('[SkillDirector] Gemini free pool failed, trying Groq:', err?.message || err);
    }
  }

  // 2. FREE SECONDARY: Groq Llama 3.3 70B Free Pool
  if (usedProvider === 'procedural' && getProviderKeyPool('groq').length > 0) {
    try {
      const jsonPrompt = buildJsonPrompt();
      const { result: parsed } = await runWithKeyPool({
        provider: 'groq',
        tier: 'free',
        operation: 'Режиссура монтажа (Groq)',
        fn: async (apiKey) => {
          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: 'llama-3.3-70b-versatile',
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: jsonPrompt },
              ],
              response_format: { type: 'json_object' },
              temperature: 0.35,
            }),
          });
          if (!res.ok) {
            const txt = await res.text().catch(() => res.statusText);
            const err: any = new Error(`Groq (${res.status}): ${txt.slice(0, 220)}`);
            err.status = res.status;
            throw err;
          }
          const json = await res.json();
          const content = json.choices?.[0]?.message?.content || '{}';
          return JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
        },
      });
      hydrateParsedJson(parsed, 'groq');
      if (cameraTrack.length > 0 || rawBRollRequests.length > 0 || overlayScenes.length > 0) {
        usedProvider = 'groq';
      }
    } catch (err: any) {
      freeErrors.push(`Groq: ${err?.message || err}`);
      console.warn('[SkillDirector] Groq free pool failed, trying Claude paid fallback:', err?.message || err);
    }
  }

  // 3. PAID FALLBACK: Claude Tool Calling (only when free pools exhausted/failed)
  if (usedProvider === 'procedural' && getProviderKeyPool('anthropic').length > 0) {
    const reason = freeErrors.join(' | ') || 'Бесплатные ключи не настроены';
    reportPaidModelFallback({
      operation: 'Режиссура монтажа (SkillDirector)',
      freeProvider: 'Gemini + Groq',
      paidProvider: 'Anthropic Claude',
      paidModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
      reason,
    });

    try {
      const tools = params.allowCustomHtmlL2 ? [...DIRECTOR_TOOLS, CUSTOM_HTML_TOOL] : DIRECTOR_TOOLS;
      const modelCandidates = Array.from(
        new Set(
          [
            process.env.ANTHROPIC_MODEL,
            'claude-sonnet-4-20250514',
            'claude-3-7-sonnet-latest',
            'claude-3-5-sonnet-latest',
            'claude-3-5-sonnet-20241022',
          ].filter((m): m is string => Boolean(m && m.trim()))
        )
      );

      const { result: response } = await runWithKeyPool({
        provider: 'anthropic',
        tier: 'paid',
        operation: 'Режиссура монтажа (Claude fallback)',
        fn: async (anthropicKey) => {
          const anthropic = getAnthropicClient(anthropicKey);
          let lastModelErr: any = null;
          for (const modelName of modelCandidates) {
            try {
              const msg = await anthropic.messages.create({
                model: modelName,
                max_tokens: 4096,
                system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
                messages: [
                  {
                    role: 'user',
                    content: `Собери полный монтажный таймлайн вызовами инструментов для следующего пословного транскрипта:\n\n${wordsTranscript.slice(0, 12000)}`,
                  },
                ],
                tools,
                tool_choice: { type: 'auto' },
              });
              console.log(`[SkillDirector] Directed via Anthropic fallback model: ${modelName}`);
              return msg;
            } catch (modelErr: any) {
              lastModelErr = modelErr;
              if (modelErr?.status === 401 || String(modelErr?.message || '').includes('API key')) {
                throw modelErr;
              }
            }
          }
          throw lastModelErr || new Error('All Anthropic candidate models failed');
        },
      });

      let idx = 0;
      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;
        idx++;
        const args: any = block.input || {};

        if (block.name === 'add_camera_cut') {
          cameraTrack.push({
            id: `cam_${idx}`,
            startSec: Number(args.startSec) || 0,
            durationSec: Number(args.durationSec) || 2.5,
            action: args.action || 'micro_zoom',
            targetScale: Number(args.targetScale) || (args.action === 'punch_zoom' ? 1.08 : 1.04),
          });
        } else if (block.name === 'add_broll_clip') {
          rawBRollRequests.push({
            id: `broll_${idx}`,
            startSec: Number(args.startSec) || 0,
            endSec: Number(args.endSec) || (Number(args.startSec) || 0) + 3.0,
            source: args.source || 'pexels_search',
            queryOrPrompt: String(args.queryOrPrompt || 'modern workspace'),
            assetId: args.assetId,
            layout: args.layout || 'full_screen',
            kenBurns: args.kenBurns || 'zoom_in',
            transitionIn: args.transitionIn || 'fade',
          });
        } else if (block.name === 'add_overlay_scene') {
          overlayScenes.push({
            id: `ov_${idx}`,
            startSec: Number(args.startSec) || 0,
            endSec: Number(args.endSec) || (Number(args.startSec) || 0) + 3.5,
            type: args.type || 'kinetic_quote',
            layoutMode: args.layoutMode || 'floating_hud',
            chartVariant: args.chartVariant || 'vertical_bars',
            visualSeed: (idx * 37) % 100,
            props: {
              title: args.title,
              quoteText: args.quoteText,
              highlightKeywords: args.highlightKeywords,
              items: args.items,
              values: args.values,
              labels: args.labels,
              statValue: args.statValue,
              statLabel: args.statLabel,
              beforeTitle: args.beforeTitle,
              beforeValue: args.beforeValue,
              afterTitle: args.afterTitle,
              afterValue: args.afterValue,
              iconName: args.iconName,
              author: args.author,
            },
          });
        } else if (block.name === 'add_custom_html_scene' && params.allowCustomHtmlL2) {
          overlayScenes.push({
            id: `ov_html_${idx}`,
            startSec: Number(args.startSec) || 0,
            endSec: Number(args.endSec) || (Number(args.startSec) || 0) + 3.5,
            type: 'custom_html',
            layoutMode: args.layoutMode || 'full_slide',
            visualSeed: (idx * 19) % 100,
            props: {},
            customHtmlBlock: {
              html: String(args.html || ''),
              css: String(args.css || ''),
              gsapScript: String(args.gsapScript || ''),
            },
          });
        } else if (block.name === 'add_sfx_cue') {
          sfxEvents.push({
            id: `sfx_${idx}`,
            timeSec: Number(args.timeSec) || 0,
            type: args.type || 'whoosh',
            volume: Math.min(1, Math.max(0.1, Number(args.volume) || 0.6)),
          });
        }
      }
      if (cameraTrack.length > 0 || rawBRollRequests.length > 0 || overlayScenes.length > 0) {
        usedProvider = 'anthropic';
      }
    } catch (err) {
      console.warn('[SkillDirector] Paid Claude fallback failed, using procedural timeline:', err);
    }
  }

  // 3. Procedural Safety Fallback: clean, relevant editorial beats (never fake stats or charts)
  if (cameraTrack.length === 0 && rawBRollRequests.length === 0 && overlayScenes.length === 0) {
    const interval = Math.max(3.0, params.skill.pacing_metrics?.avgCutIntervalSec || 3.6);
    const w = params.words || [];
    const chunk1 = w.slice(0, 6).map((x) => x.word).join(' ').trim();
    const chunk2 = w.slice(6, 12).map((x) => x.word).join(' ').trim();
    const chunk3 = w.slice(12, 18).map((x) => x.word).join(' ').trim();

    if (chunk1) {
      overlayScenes.push({
        id: 'proc_ov_1',
        startSec: 0.2,
        endSec: Math.min(params.durationSec, interval),
        type: 'kinetic_quote',
        layoutMode: 'floating_hud',
        visualSeed: 11,
        props: {
          quoteText: chunk1,
          highlightKeywords: [w[Math.min(2, w.length - 1)]?.word || w[0]?.word || ''],
        },
      });
    }
    if (params.durationSec > interval + 1.5 && chunk2) {
      overlayScenes.push({
        id: 'proc_ov_2',
        startSec: Number((interval + 0.1).toFixed(2)),
        endSec: Math.min(params.durationSec, interval * 2),
        type: 'icon_badge',
        layoutMode: 'floating_hud',
        visualSeed: 47,
        props: {
          iconName: 'lightbulb',
          title: chunk2,
        },
      });
    }
    if (params.durationSec > interval * 2 + 1.5 && chunk3) {
      overlayScenes.push({
        id: 'proc_ov_3',
        startSec: Number((interval * 2 + 0.1).toFixed(2)),
        endSec: Math.min(params.durationSec, interval * 3),
        type: 'kinetic_quote',
        layoutMode: 'full_slide',
        visualSeed: 73,
        props: {
          quoteText: chunk3,
          highlightKeywords: [chunk3.split(/\s+/).slice(-1)[0] || ''],
        },
      });
    }
    if (params.inputMode === 'talking_head') {
      cameraTrack.push({
        id: 'proc_cam_1',
        startSec: 0,
        durationSec: Math.min(params.durationSec, 3.5),
        action: 'punch_zoom',
        targetScale: 1.07,
      });
    }
    if (params.inputMode !== 'talking_head') {
      rawBRollRequests.push({
        id: 'proc_br_1',
        startSec: 0,
        endSec: params.durationSec,
        source: params.brandAssets.length > 0 ? 'brand_asset' : 'pexels_search',
        queryOrPrompt: 'minimal editorial aesthetic background',
        layout: 'full_screen',
        kenBurns: 'zoom_in',
      });
    }
  }

  // Resolve B-Roll URLs in parallel
  const bRollTrack = await resolveBRollRequests(rawBRollRequests, {
    brandAssets: params.brandAssets,
    designTokens: params.skill.design_tokens,
    allowAiImages: Boolean(params.allowAiImages),
    allowAiVideo: Boolean(params.allowAiVideo),
  });

  const draftTimeline: ViraliTimeline = {
    version: '1.0',
    width: 1080,
    height: 1920,
    fps: params.fps || 30,
    durationSec: params.durationSec,
    inputMode: params.inputMode,
    skillId: params.skill.id,
    watermark: Boolean(params.watermark),
    includeSubtitles: params.includeSubtitles !== false,
    designTokens: params.skill.design_tokens,
    words: params.words,
    audio: {
      masterAudioUrl: params.masterAudioUrl,
      masterVideoUrl: params.masterVideoUrl,
      keepSegments: params.keepSegments,
      ttsTier: params.ttsTier,
      musicVolume: 0.18,
      duckingLevel: 0.25,
      sfxEvents,
    },
    cameraTrack,
    bRollTrack,
    overlayScenes,
  };

  return validateAndFixTimeline(draftTimeline, params.skill.pacing_metrics, {
    applyAnticipation: true,
    enforceSemanticGating: true,
  });
}
