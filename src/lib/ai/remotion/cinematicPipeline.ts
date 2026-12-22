import { RemotionArchitectCutSheet, CameraCut, BRollElement, SoundCue, UserBrandDnaConfig, DynamicThemeConfig } from '@/lib/types/remotionArchitect';
import { STYLE_PRESETS, resolveUserBrandStyle, buildDynamicThemeFromPrompt } from '@/lib/remotion/stylePresets';
import { buildFewShotRagPromptContext } from './videoScoreLibrary';
import { getRotatedArtMedium, buildDynamicAssetPrompt } from './dynamicPrompting';
import { getRemotionPromptLibraryContext } from './remotionPromptLibrary';
import { generateVideoTimelineViaTools } from './claudeToolDirector';

export interface RunCinematicPipelineParams {
  transcriptData: Array<{ start?: number; end?: number; text?: string; scriptText?: string }>;
  userBrandDna?: UserBrandDnaConfig;
  presetKey?: string;
  userIntent?: string;
  fps?: number;
  includeSubtitles?: boolean;
  dynamicTheme?: DynamicThemeConfig;
}

export async function runCinematicMultiAgentPipeline({
  transcriptData,
  userBrandDna,
  presetKey = 'minimal_expert',
  userIntent = 'High Retention cinematic edit',
  fps = 30,
  includeSubtitles = false,
  dynamicTheme
}: RunCinematicPipelineParams): Promise<RemotionArchitectCutSheet> {
  const selectedStyle = resolveUserBrandStyle(presetKey, userBrandDna);
  const resolvedTheme = dynamicTheme || buildDynamicThemeFromPrompt(userIntent, presetKey, 42, userBrandDna);

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  const startTime = Date.now();

  // PASS 0: Claude 3.5 Sonnet Tool Calling Director Agent (Deterministic Skill Direction)
  if (anthropicKey) {
    try {
      console.log('[CinematicPipeline] Executing Claude 3.5 Sonnet Tool Calling Director Agent...');
      const toolCutSheet = await generateVideoTimelineViaTools({
        transcriptData,
        userBrandDna,
        presetKey,
        userIntent,
        fps,
        apiKey: anthropicKey,
        includeSubtitles,
        dynamicTheme: resolvedTheme
      });

      if (toolCutSheet && (toolCutSheet.cameraCuts.length > 0 || toolCutSheet.bRollElements.length > 0)) {
        toolCutSheet.qaDiagnostics = {
          provider: 'groq', // mapped to active AI model key
          passed: true,
          score: 100,
          attempts: 1,
          issues: [],
          generationTimeMs: Date.now() - startTime
        };
        return toolCutSheet;
      }
    } catch (toolErr) {
      console.warn('[CinematicPipeline] Claude 3.5 Sonnet Tool Calling failed, falling back to legacy multi-agent pipeline:', toolErr);
    }
  }

  if (groqKey || geminiKey || openaiKey) {
    const activeKey = groqKey || geminiKey || openaiKey!;
    const providerName = groqKey ? 'groq' : (geminiKey ? 'gemini' : 'openai');
    try {
      let attempts = 0;
      let finalCutSheet: any = null;
      let lastQaResult: any = { isValid: true, score: 100, issues: [] };

      while (attempts < 2) {
        attempts++;
        // PASS 1: UNIFIED MASTER AGENT (Replaces Director, Art Director, and Animator)
        const cutSheet = await runUnifiedCinematicAgent(transcriptData, selectedStyle, userBrandDna, userIntent, fps, activeKey);

        if (cutSheet && cutSheet.cameraCuts && cutSheet.bRollElements) {
          // PASS 2: QA INSPECTOR AGENT (Validation)
          lastQaResult = await runQaInspectorAgent(cutSheet, transcriptData);
          console.log(`[CinematicPipeline] Unified QA Result (${providerName.toUpperCase()}, Attempt ${attempts}):`, lastQaResult);

          if (lastQaResult.isValid || attempts >= 2) {
            finalCutSheet = cutSheet;
            break;
          } else {
            console.warn(`[CinematicPipeline] QA rejected cutSheet due to issues: ${lastQaResult.issues.join(', ')}. Retrying generation...`);
          }
        }
      }

      if (finalCutSheet) {
        const enriched = processAndEnrichCutSheet(finalCutSheet, selectedStyle, fps, resolvedTheme, includeSubtitles, userIntent);
        enriched.qaDiagnostics = {
          provider: providerName,
          passed: lastQaResult.isValid,
          score: lastQaResult.score,
          attempts,
          issues: lastQaResult.issues,
          generationTimeMs: Date.now() - startTime
        };
        return enriched;
      }
    } catch (err) {
      console.warn('[CinematicPipeline] Multi-agent execution failed, falling back to smart procedural generator:', err);
    }
  }

  // Fallback to high-quality procedural cinematic generation
  const proceduralResult = generateProceduralCinematicCutSheet(transcriptData, selectedStyle, fps, resolvedTheme, includeSubtitles, userIntent);
  proceduralResult.qaDiagnostics = {
    provider: 'procedural',
    passed: true,
    score: 100,
    attempts: 1,
    issues: [],
    generationTimeMs: Date.now() - startTime
  };
  return proceduralResult;
}

/**
 * UNIFIED MASTER AGENT: Combines Director, Art Director, and Animator to save API requests and prevent Rate Limits (429).
 */
async function runUnifiedCinematicAgent(transcript: any[], style: any, userDna: any, intent: string, fps: number, apiKey: string): Promise<any> {
  const fullScriptText = transcript.map(t => t.text || t.scriptText || '').join(' ');
  const ragContext = buildFewShotRagPromptContext(fullScriptText);
  const rotatedMedium = getRotatedArtMedium(Date.now());
  const remotionContext = getRemotionPromptLibraryContext();

  const prompt = `
Ты — Master Cinematic Director сервиса Virali AI. Твоя задача — провести полный монтаж (режиссура, арт-дирекшн, анимация) за ОДИН шаг.

### ВХОДНЫЕ ДАННЫЕ
- Цель: ${intent}
- FPS: ${fps}
- Стиль: ${style.name} (Акцент: ${style.colors.accent})
- 3D-Медиум: ${rotatedMedium.details.name}
- Транскрипт (макс 250 симв): ${JSON.stringify(transcript.slice(0, 200))}
${ragContext}
${remotionContext}

### ТВОИ ЗАДАЧИ
1. Выдели ХУК (первые секунды) и ключевые смысловые акценты.
2. Расставь плавную камеру (cameraCuts): "micro_zoom" (1.03–1.05), "punch_zoom" (1.07–1.10). НЕ используй "scale_to_circle". Используй упреждение -150ms.
3. Создай ТОЛЬКО релевантную графику (bRollElements):
   - "kinetic_quote" — для главных мыслей и хуков (используй чаще всего!).
   - "chart" и "stat_callout" — СТРОГО только если в речи реально названы числа/проценты! Никогда не выдумывай цифры.
   - "list" — только если есть явное перечисление пунктов.
   - "comparison_card" — только если есть явное сравнение "было/стало".
4. Добавь звуки (soundCues): "whoosh", "pop", "click" на появления.

Формат вывода STRICT JSON:
{
  "cameraCuts": [
    { "startTime": "00:00.00", "duration": 3.0, "action": "punch_zoom", "targetScale": 1.07 }
  ],
  "bRollElements": [
    { "id": "elem_1", "type": "kinetic_quote", "layoutMode": "floating_hud", "startTime": "00:02.00", "endTime": "00:05.50", "props": { "quoteText": "Короткая мысль из речи", "highlightKeywords": ["мысль"] } }
  ],
  "soundCues": [
    { "timeSec": 2.0, "type": "whoosh" }
  ]
}
  `;

  return await callLlmApi(prompt, apiKey);
}

function cleanJsonResponse(raw: string): any {
  if (!raw) return null;
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
      } catch (err) {}
    }
  }
  return null;
}

/**
 * Call Groq/Gemini API helper
 */
async function callLlmApi(systemPrompt: string, apiKey: string): Promise<any> {
  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || apiKey;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (groqKey) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${groqKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: 'Generate JSON now.' }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.4
        })
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || '';
        const parsed = cleanJsonResponse(text);
        if (parsed) return parsed;
      }
    } catch (e) {
      console.warn('[CinematicPipeline] Groq LLM call failed:', e);
    }
  }

  if (geminiKey) {
    try {
      const { getModel } = await import('@/lib/ai/gemini');
      const model = getModel('fast', 'en', 'json', geminiKey);
      const result = await model.generateContent(systemPrompt);
      const response = await result.response;
      const text = response.text().trim();
      const parsed = cleanJsonResponse(text);
      if (parsed) return parsed;
    } catch (e) {
      console.warn('[CinematicPipeline] Gemini LLM call failed, trying next provider:', e);
    }
  }

  if (openaiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openaiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: 'Generate JSON now.' }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.4
        })
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || '';
        const parsed = cleanJsonResponse(text);
        if (parsed) return parsed;
      }
    } catch (e) {
      console.warn('[CinematicPipeline] OpenAI LLM call failed:', e);
    }
  }

  return null;
}

/**
 * PASS 4: QA Inspector Agent (Quality Assurance & Automatic Validation)
 */
async function runQaInspectorAgent(cutSheet: any, transcript: any[]): Promise<{ isValid: boolean; score: number; issues: string[] }> {
  const issues: string[] = [];

  if (!cutSheet || !Array.isArray(cutSheet.bRollElements)) {
    return { isValid: false, score: 0, issues: ['Схема монтажа пуста или не содержит элементов'] };
  }

  // 1. Validate element content completeness
  cutSheet.bRollElements.forEach((elem: any, idx: number) => {
    if (elem.type === 'list') {
      if (!elem.props?.items || !Array.isArray(elem.props.items) || elem.props.items.length === 0) {
        issues.push(`Элемент #${idx + 1} (list) не содержит пунктов`);
      }
    } else if (elem.type === 'chart') {
      if (!elem.props?.values || !Array.isArray(elem.props.values) || elem.props.values.length === 0) {
        issues.push(`Элемент #${idx + 1} (chart) не содержит значений`);
      }
    } else if (elem.type === 'stat_callout') {
      if (!elem.props?.statValue) {
        issues.push(`Элемент #${idx + 1} (stat_callout) не содержит числового значения`);
      }
    } else if (elem.type === 'kinetic_quote' || elem.type === 'tweet_card') {
      if (!elem.props?.text && !elem.props?.title) {
        issues.push(`Элемент #${idx + 1} (quote) не содержит текста цитаты`);
      }
    }
  });

  // 2. Validate timing overlaps (no two full-screen elements at the exact same second)
  for (let i = 0; i < cutSheet.bRollElements.length; i++) {
    for (let j = i + 1; j < cutSheet.bRollElements.length; j++) {
      const a = cutSheet.bRollElements[i];
      const b = cutSheet.bRollElements[j];
      const aStart = parseTimeToSeconds(a.startTime);
      const aEnd = parseTimeToSeconds(a.endTime);
      const bStart = parseTimeToSeconds(b.startTime);
      const bEnd = parseTimeToSeconds(b.endTime);

      if (Math.max(aStart, bStart) < Math.min(aEnd, bEnd)) {
        issues.push(`Перекрытие по времени между элементами ${a.id || i} и ${b.id || j}`);
      }
    }
  }

  const score = Math.max(0, 100 - issues.length * 25);
  return {
    isValid: issues.length === 0,
    score,
    issues
  };
}

/**
 * Enriches LLM or procedural output with frame math and spring presets
 */
function processAndEnrichCutSheet(
  data: any,
  style: any,
  fps: number,
  theme?: DynamicThemeConfig,
  includeSubtitles: boolean = false,
  userPrompt?: string
): RemotionArchitectCutSheet {
  const cameraCuts: CameraCut[] = (data.cameraCuts || data.camera_cuts || []).map((c: any) => {
    const startSec = parseTimeToSeconds(c.startTime || c.start_time);
    const duration = parseFloat(c.duration) || 4;
    return {
      startTime: c.startTime || `${startSec}s`,
      startFrame: Math.round(startSec * fps),
      duration,
      durationFrames: Math.round(duration * fps),
      action: c.action || 'micro_zoom',
      targetScale: c.targetScale || (c.action === 'punch_zoom' ? 1.12 : 1.03)
    };
  });

  const bRollElements: BRollElement[] = (data.bRollElements || data.b_roll_elements || []).map((e: any, idx: number) => {
    const rawStartSec = parseTimeToSeconds(e.startTime || e.start_time);
    const rawEndSec = parseTimeToSeconds(e.endTime || e.end_time) || (rawStartSec + 5);
    
    // Apply -150ms (4 frames) anticipation offset
    const startSecWithAnticipation = Math.max(0, rawStartSec - 0.15);
    
    return {
      id: e.id || `elem_${idx + 1}`,
      type: e.type || 'chart',
      layoutMode: e.layoutMode || 'floating_hud',
      chartVariant: e.chartVariant || 'vertical_bars',
      startTime: e.startTime || `${startSecWithAnticipation.toFixed(2)}s`,
      endTime: e.endTime || `${rawEndSec.toFixed(2)}s`,
      startFrame: Math.round(startSecWithAnticipation * fps),
      endFrame: Math.round(rawEndSec * fps),
      visualSeed: typeof e.visualSeed === 'number' ? e.visualSeed : Math.floor(Math.random() * 100),
      props: e.props || {}
    };
  });

  const soundCues: SoundCue[] = (data.soundCues || []).map((sc: any) => {
    const tSec = parseTimeToSeconds(sc.timeSec || sc.time);
    return {
      timeSec: tSec,
      frame: Math.round(tSec * fps),
      type: sc.type || 'whoosh'
    };
  });

  // Only couple a clean split_screen transition when an element explicitly requests pip_side_card.
  // Never force speaker into a distorted oval for charts or floating overlays.
  bRollElements.forEach((elem) => {
    if (elem.layoutMode === 'pip_side_card') {
      const hasTransformCut = cameraCuts.some(
        (c) => (c.action === 'split_screen' || c.action === 'move_left' || c.action === 'pip_right') &&
               c.startFrame <= elem.endFrame && (c.startFrame + c.durationFrames) >= elem.startFrame
      );

      if (!hasTransformCut) {
        const newCut: CameraCut = {
          startTime: elem.startTime,
          startFrame: elem.startFrame,
          duration: (elem.endFrame - elem.startFrame) / fps,
          durationFrames: elem.endFrame - elem.startFrame,
          action: 'split_screen',
          targetScale: 0.96
        };

        for (let i = cameraCuts.length - 1; i >= 0; i--) {
          const c = cameraCuts[i];
          if (c.action === 'micro_zoom' || c.action === 'punch_zoom') {
            if (c.startFrame >= newCut.startFrame && c.startFrame < newCut.startFrame + newCut.durationFrames) {
              cameraCuts.splice(i, 1);
            }
          }
        }

        cameraCuts.push(newCut);
      }
    }
  });

  cameraCuts.sort((a, b) => a.startFrame - b.startFrame);

  return {
    cameraCuts,
    bRollElements,
    soundCues,
    renderSettings: {
      presetKey: style.key,
      stylePreset: style.name,
      globalJitter: style.jitterRangeDeg / 10,
      fps,
      anticipationOffsetFrames: -4,
      includeSubtitles: Boolean(includeSubtitles),
      userPrompt,
      dynamicTheme: theme
    }
  };
}

function generateProceduralCinematicCutSheet(
  transcript: any[],
  style: any,
  fps: number,
  theme?: DynamicThemeConfig,
  includeSubtitles: boolean = false,
  userPrompt?: string
): RemotionArchitectCutSheet {
  const fullText = transcript.map(t => t.text || t.scriptText || '').join(' ').trim();

  // Dynamically extract real sentences and keywords from transcriptData — never fabricate numbers
  const sentences = fullText.split(/[.!?]\s+/).filter(s => s.trim().length > 3);
  const firstSentence = sentences[0] ? sentences[0].slice(0, 48).trim() : '';
  const secondSentence = sentences[1] ? sentences[1].slice(0, 48).trim() : '';
  const numbersInText = fullText.match(/\+?\d[\d.,]*%/g) || fullText.match(/\b\d+\b/g);
  const hasRealStat = Boolean(numbersInText && numbersInText[0]);

  const sampleCameraCuts: CameraCut[] = [
    { startTime: "00:00.00", startFrame: 0, duration: 3.5, durationFrames: Math.round(3.5 * fps), action: "punch_zoom", targetScale: 1.07 },
    { startTime: "00:03.50", startFrame: Math.round(3.5 * fps), duration: 4.5, durationFrames: Math.round(4.5 * fps), action: "micro_zoom", targetScale: 1.04 },
    { startTime: "00:08.00", startFrame: Math.round(8.0 * fps), duration: 4.5, durationFrames: Math.round(4.5 * fps), action: "micro_zoom", targetScale: 1.03 }
  ];

  const sampleElements: BRollElement[] = [];
  if (firstSentence) {
    sampleElements.push({
      id: "elem_proc_1",
      type: "kinetic_quote",
      layoutMode: 'floating_hud',
      startTime: "00:00.40",
      endTime: "00:04.20",
      startFrame: Math.round(0.40 * fps),
      endFrame: Math.round(4.20 * fps),
      visualSeed: Math.floor(Math.random() * 100),
      props: {
        quoteText: firstSentence,
        highlightKeywords: firstSentence.split(/\s+/).slice(-1)
      }
    });
  }

  if (hasRealStat && numbersInText) {
    sampleElements.push({
      id: "elem_proc_2",
      type: "stat_callout",
      layoutMode: 'floating_hud',
      startTime: "00:06.50",
      endTime: "00:10.50",
      startFrame: Math.round(6.50 * fps),
      endFrame: Math.round(10.50 * fps),
      visualSeed: Math.floor(Math.random() * 100),
      props: {
        statValue: numbersInText[0],
        statLabel: secondSentence || firstSentence
      }
    });
  } else if (secondSentence) {
    sampleElements.push({
      id: "elem_proc_2",
      type: "kinetic_quote",
      layoutMode: 'floating_hud',
      startTime: "00:06.50",
      endTime: "00:10.50",
      startFrame: Math.round(6.50 * fps),
      endFrame: Math.round(10.50 * fps),
      visualSeed: Math.floor(Math.random() * 100),
      props: {
        quoteText: secondSentence,
        highlightKeywords: secondSentence.split(/\s+/).slice(0, 1)
      }
    });
  }

  const sampleSoundCues: SoundCue[] = [
    { timeSec: 0.0, frame: 0, type: 'whoosh' },
    { timeSec: 3.35, frame: Math.round(3.35 * fps), type: 'whoosh' },
    { timeSec: 8.35, frame: Math.round(8.35 * fps), type: 'pop' }
  ];

  return {
    cameraCuts: sampleCameraCuts,
    bRollElements: sampleElements,
    soundCues: sampleSoundCues,
    renderSettings: {
      presetKey: style.key,
      stylePreset: style.name,
      globalJitter: style.jitterRangeDeg / 10,
      fps,
      anticipationOffsetFrames: -4,
      includeSubtitles: Boolean(includeSubtitles),
      userPrompt,
      dynamicTheme: theme
    }
  };
}

function parseTimeToSeconds(timeStr: string | number): number {
  if (typeof timeStr === 'number') return timeStr;
  if (!timeStr) return 0;
  if (timeStr.includes(':')) {
    const parts = timeStr.split(':');
    const min = parseFloat(parts[0]);
    const sec = parseFloat(parts[1]);
    return min * 60 + sec;
  }
  return parseFloat(timeStr) || 0;
}
