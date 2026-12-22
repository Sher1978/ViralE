import * as gemini from "./gemini";
import * as anthropic from "./anthropic";
import * as groq from "./groq";
import { getProviderKeyPool, reportPaidModelFallback, runWithKeyPool } from "./keyPool";
import fs from 'fs';
import path from 'path';

export type AIEngine = 'gemini' | 'claude' | 'claude-byok' | 'groq';

export interface GenerationOptions {
  engine?: AIEngine;
  locale?: string;
  anthropicApiKey?: string;
  geminiApiKey?: string;
  groqApiKey?: string;
  brandDna?: {
    knowledgeBase?: any;
    industry?: string;
  };
  hook?: string;
  role?: string;
  systemPromptBase?: string;
}

// 🧠 Dynamic TRIZ 9-Screen Matrix Generator Step
async function generateTrizMatrix(
  coreIdea: string,
  digitalShadow: string,
  locale: string,
  geminiApiKey?: string,
  anthropicApiKey?: string,
  groqApiKey?: string
): Promise<string> {
  const languageName = locale === 'ru' ? 'Russian' : 'English';
  try {
    const trizPath = path.join(process.cwd(), 'Bible_SOT', 'AI_prompts', 'TRIZ.md');
    if (!fs.existsSync(trizPath)) {
      console.warn('[TRIZ] Methodology file not found at:', trizPath);
      return '';
    }
 
    const trizTemplateText = fs.readFileSync(trizPath, 'utf-8');
    const tStart = performance.now();
 
    const trizPrompt = `
      You are an expert neuromarketer and creative strategist.
      Based on the user's Brand DNA/Digital Shadow, run the TRIZ analysis prompt using the following inputs.
      
      --- USER BRAND DNA / STRATEGIC CONTEXT ---
      ${digitalShadow}
      
      --- TRIZ METHODOLOGY & TEMPLATE ---
      ${trizTemplateText}
      
      --- INPUTS ---
      * Object (Theme): ${coreIdea}
      
      TASK: Generate a high-fidelity marketing matrix of 9 ideas following the TRIZ screens methodology. 
      Output EXCLUSIVELY in ${languageName}. Translate the input theme and Brand DNA context on the fly to ${languageName} if necessary.
      Be detailed, strategic, and professional.
    `;
 
    // 1. Try Gemini Free Pool first
    if (geminiApiKey || getProviderKeyPool('gemini').length > 0) {
      try {
        console.log('[TRIZ] Running automated Step 1 using Gemini free pool...');
        const { result: responseText } = await runWithKeyPool({
          provider: 'gemini',
          tier: 'free',
          operation: 'TRIZ матрица (Gemini)',
          overrideKey: geminiApiKey,
          fn: (k) => gemini.generateText(trizPrompt, k),
        });
        console.log(`[TRIZ] Gemini completed successfully in ${(performance.now() - tStart).toFixed(0)} ms!`);
        return responseText;
      } catch (geminiErr: any) {
        console.warn('[TRIZ] Gemini failed, attempting Groq fallback...', geminiErr.message);
      }
    }

    // 2. Fallback to Groq Free Pool
    if (groqApiKey || getProviderKeyPool('groq').length > 0) {
      try {
        console.log('[TRIZ] Running automated Step 1 using Groq free pool...');
        const { result: responseText } = await runWithKeyPool({
          provider: 'groq',
          tier: 'free',
          operation: 'TRIZ матрица (Groq)',
          overrideKey: groqApiKey,
          fn: (k) => groq.generateTrizText(trizPrompt, k),
        });
        console.log(`[TRIZ] Groq fallback completed successfully in ${(performance.now() - tStart).toFixed(0)} ms!`);
        return responseText;
      } catch (groqErr: any) {
        console.warn('[TRIZ] Groq fallback failed...', groqErr.message);
      }
    }

    // 3. Paid Fallback to Claude (Anthropic)
    if (anthropicApiKey || getProviderKeyPool('anthropic').length > 0) {
      try {
        reportPaidModelFallback({
          operation: 'TRIZ анализ',
          freeProvider: 'Gemini + Groq',
          paidProvider: 'Anthropic Claude',
          paidModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
          reason: 'Бесплатный пул Gemini/Groq исчерпан или недоступен',
        });
        console.log('[TRIZ] Running automated Step 1 using Claude paid fallback...');
        const responseText = await anthropic.generateTrizText(trizPrompt, anthropicApiKey);
        console.log(`[TRIZ] Claude fallback completed successfully in ${(performance.now() - tStart).toFixed(0)} ms!`);
        return responseText;
      } catch (anthropicErr: any) {
        console.warn('[TRIZ] Claude fallback failed...', anthropicErr.message);
      }
    }
 
    console.warn('[TRIZ] All fallback engines failed or unconfigured, running script writing without TRIZ.');
    return '';
  } catch (error: any) {
    console.error('[TRIZ] Step 1 critical failure:', error.message);
    return '';
  }
}
 
async function runFreeFirstWithPaidFallback<T>(params: {
  operation: string;
  engine: AIEngine;
  groqFn: (apiKey: string) => Promise<T>;
  geminiFn: (apiKey: string) => Promise<T>;
  anthropicFn: (apiKey?: string) => Promise<T>;
  groqKey?: string;
  geminiKey?: string;
  anthropicKey?: string;
}): Promise<T> {
  const { operation, engine, groqFn, geminiFn, anthropicFn, groqKey, geminiKey, anthropicKey } = params;

  // Respect explicit user BYOK / explicit Claude selection first, falling back to free pools on failure
  if (engine === 'claude' || engine === 'claude-byok') {
    try {
      return await anthropicFn(anthropicKey);
    } catch (err: any) {
      console.warn(`[Factory] Claude ${operation} failed, falling back to free pool:`, err?.message || err);
      if (groqKey || getProviderKeyPool('groq').length > 0) {
        try {
          const { result } = await runWithKeyPool({ provider: 'groq', tier: 'free', operation, overrideKey: groqKey, fn: groqFn });
          return result;
        } catch { /* try Gemini next */ }
      }
      const { result } = await runWithKeyPool({ provider: 'gemini', tier: 'free', operation, overrideKey: geminiKey, fn: geminiFn });
      return result;
    }
  }

  const freeErrors: string[] = [];
  const firstFree = engine === 'gemini' ? 'gemini' : 'groq';
  const secondFree = firstFree === 'gemini' ? 'groq' : 'gemini';

  for (const provider of [firstFree, secondFree] as const) {
    const override = provider === 'groq' ? groqKey : geminiKey;
    if (!override && getProviderKeyPool(provider).length === 0) continue;
    try {
      const { result } = await runWithKeyPool({
        provider,
        tier: 'free',
        operation: `${operation} (${provider})`,
        overrideKey: override,
        fn: provider === 'groq' ? groqFn : geminiFn,
      });
      return result;
    } catch (err: any) {
      freeErrors.push(`${provider}: ${err?.message || err}`);
    }
  }

  // Paid Claude fallback when both free pools fail/hit limits
  if (anthropicKey || getProviderKeyPool('anthropic').length > 0) {
    reportPaidModelFallback({
      operation,
      freeProvider: 'Groq + Gemini',
      paidProvider: 'Anthropic Claude',
      paidModel: process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022',
      reason: freeErrors.join(' | ') || 'Бесплатный пул исчерпан',
    });
    return await anthropicFn(anthropicKey);
  }

  throw new Error(freeErrors.join(' | ') || `All AI engines failed for ${operation}`);
}
function resolveSystemPromptBase(provided?: string): string | undefined {
  if (provided) return provided;
  try {
    const promptPath = path.join(process.cwd(), 'Bible_SOT', 'AI_prompts', 'General_script.md');
    if (fs.existsSync(promptPath)) {
      return fs.readFileSync(promptPath, 'utf-8');
    }
  } catch (err) {
    console.warn('[Factory] Failed to read General_script.md', err);
  }
  return undefined;
}

export async function generateScript(
  coreIdea: string,
  digitalShadow: string,
  options: GenerationOptions = {}
) {
  const { engine = 'groq', locale = 'en', anthropicApiKey, geminiApiKey, groqApiKey, brandDna, hook, role } = options;
  const systemPromptBase = resolveSystemPromptBase(options.systemPromptBase);
  const trizMatrix = '';

  return runFreeFirstWithPaidFallback({
    operation: 'Генерация сценария',
    engine,
    groqKey: groqApiKey,
    geminiKey: geminiApiKey,
    anthropicKey: anthropicApiKey,
    groqFn: (k) => groq.generateScript(coreIdea, digitalShadow, locale, k, brandDna, trizMatrix, systemPromptBase),
    geminiFn: (k) => gemini.generateScript(coreIdea, digitalShadow, locale, k, brandDna, hook, role, trizMatrix, systemPromptBase),
    anthropicFn: (k) => anthropic.generateScript(coreIdea, digitalShadow, locale, k, brandDna, trizMatrix, systemPromptBase),
  });
}

export async function refineScript(
  currentScript: any,
  instruction: string,
  digitalShadow: string,
  options: GenerationOptions = {}
) {
  const { engine = 'groq', locale = 'en', anthropicApiKey, geminiApiKey, groqApiKey, brandDna } = options;
  const systemPromptBase = resolveSystemPromptBase(options.systemPromptBase);

  try {
    return await runFreeFirstWithPaidFallback({
      operation: 'Редактура сценария',
      engine,
      groqKey: groqApiKey,
      geminiKey: geminiApiKey,
      anthropicKey: anthropicApiKey,
      groqFn: (k) => groq.refineScript(currentScript, instruction, digitalShadow, locale, k, brandDna, systemPromptBase),
      geminiFn: (k) => gemini.refineScript(currentScript, instruction, digitalShadow, locale, k, brandDna, systemPromptBase),
      anthropicFn: (k) => anthropic.refineScript(currentScript, instruction, digitalShadow, locale, k, brandDna, systemPromptBase),
    });
  } catch (err) {
    if (currentScript && typeof currentScript === 'object') {
      console.warn('[Factory] All AI engines failed for refineScript, returning currentScript as non-blocking fallback');
      return JSON.parse(JSON.stringify(currentScript));
    }
    throw err;
  }
}

export async function generatePreviews(
  coreIdea: string,
  digitalShadow: string,
  options: GenerationOptions = {}
) {
  const { engine = 'groq', locale = 'en', anthropicApiKey, geminiApiKey, groqApiKey, brandDna } = options;
  const systemPromptBase = resolveSystemPromptBase(options.systemPromptBase);

  return runFreeFirstWithPaidFallback({
    operation: 'Генерация превью сценариев',
    engine,
    groqKey: groqApiKey,
    geminiKey: geminiApiKey,
    anthropicKey: anthropicApiKey,
    groqFn: (k) => groq.generatePreviews(coreIdea, digitalShadow, locale, k, brandDna, systemPromptBase),
    geminiFn: (k) => gemini.generatePreviews(coreIdea, digitalShadow, locale, k, brandDna, systemPromptBase),
    anthropicFn: (k) => anthropic.generatePreviews(coreIdea, digitalShadow, locale, k, brandDna, systemPromptBase),
  });
}

export async function generateFullScript(
  coreIdea: string,
  selectedStyle: string,
  selectedPreview: any,
  digitalShadow: string,
  options: GenerationOptions = {}
) {
  const { engine = 'groq', locale = 'en', anthropicApiKey, geminiApiKey, groqApiKey, brandDna } = options;
  const systemPromptBase = resolveSystemPromptBase(options.systemPromptBase);

  return runFreeFirstWithPaidFallback({
    operation: 'Генерация полного сценария',
    engine,
    groqKey: groqApiKey,
    geminiKey: geminiApiKey,
    anthropicKey: anthropicApiKey,
    groqFn: (k) => groq.generateFullScript(coreIdea, selectedStyle, selectedPreview, digitalShadow, locale, k, brandDna, systemPromptBase),
    geminiFn: (k) => gemini.generateFullScript(coreIdea, selectedStyle, selectedPreview, digitalShadow, locale, k, brandDna, systemPromptBase),
    anthropicFn: (k) => anthropic.generateFullScript(coreIdea, selectedStyle, selectedPreview, digitalShadow, locale, k, brandDna, systemPromptBase),
  });
}

export async function generateTurboScript(
  coreIdea: string,
  digitalShadow: string,
  options: GenerationOptions = {}
) {
  const { engine = 'groq', locale = 'en', anthropicApiKey, geminiApiKey, groqApiKey, brandDna } = options;
  const systemPromptBase = resolveSystemPromptBase(options.systemPromptBase);

  return runFreeFirstWithPaidFallback({
    operation: 'Турбо-генерация сценария',
    engine,
    groqKey: groqApiKey,
    geminiKey: geminiApiKey,
    anthropicKey: anthropicApiKey,
    groqFn: (k) => groq.generateTurboScript(coreIdea, digitalShadow, locale, k, brandDna, systemPromptBase),
    geminiFn: (k) => gemini.generateTurboScript(coreIdea, digitalShadow, locale, k, brandDna, systemPromptBase),
    anthropicFn: (k) => anthropic.generateTurboScript(coreIdea, digitalShadow, locale, k, brandDna, systemPromptBase),
  });
}
