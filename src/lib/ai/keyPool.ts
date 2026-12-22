import { notifyAdminAiFallback } from '@/lib/telegram';

export type AiPoolProvider = 'groq' | 'gemini' | 'openai' | 'anthropic' | 'cloudflare';

interface CooldownEntry {
  until: number;
  reason: string;
}

const keyCooldowns = new Map<string, CooldownEntry>();
const DEFAULT_COOLDOWN_MS = 120_000;

function splitKeyList(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;\n\r]+/)
    .map((k) => k.trim())
    .filter((k) => k.length >= 8);
}

export function maskApiKey(key: string): string {
  if (!key || key.length < 8) return '***';
  return `...${key.slice(-4)}`;
}

/**
 * Returns deduplicated API keys for a provider, reading both plural pool env vars
 * (e.g. GROQ_API_KEYS, GEMINI_API_KEYS) and standard single env vars.
 * Active non-cooled-down keys are returned first.
 */
export function getProviderKeyPool(provider: AiPoolProvider, overrideKey?: string): string[] {
  const candidates: string[] = [];
  if (overrideKey && overrideKey.trim()) {
    candidates.push(overrideKey.trim());
  }

  if (provider === 'groq') {
    candidates.push(...splitKeyList(process.env.GROQ_API_KEYS), ...splitKeyList(process.env.GROQ_API_KEY));
  } else if (provider === 'gemini') {
    candidates.push(
      ...splitKeyList(process.env.GEMINI_API_KEYS),
      ...splitKeyList(process.env.GOOGLE_GENERATIVE_AI_API_KEYS),
      ...splitKeyList(process.env.GEMINI_API_KEY),
      ...splitKeyList(process.env.GOOGLE_GENERATIVE_AI_API_KEY)
    );
  } else if (provider === 'openai') {
    candidates.push(...splitKeyList(process.env.OPENAI_API_KEYS), ...splitKeyList(process.env.OPENAI_API_KEY));
  } else if (provider === 'anthropic') {
    candidates.push(...splitKeyList(process.env.ANTHROPIC_API_KEYS), ...splitKeyList(process.env.ANTHROPIC_API_KEY));
  } else if (provider === 'cloudflare') {
    candidates.push(...splitKeyList(process.env.CLOUDFLARE_AI_TOKENS), ...splitKeyList(process.env.CLOUDFLARE_AI_TOKEN));
  }

  const unique = Array.from(new Set(candidates));
  const now = Date.now();

  const active: string[] = [];
  const cooling: Array<{ key: string; until: number }> = [];

  for (const key of unique) {
    const entry = keyCooldowns.get(`${provider}:${key}`);
    if (entry && entry.until > now) {
      cooling.push({ key, until: entry.until });
    } else {
      if (entry && entry.until <= now) {
        keyCooldowns.delete(`${provider}:${key}`);
      }
      active.push(key);
    }
  }

  // If every key is on cooldown, return only active (empty) unless caller explicitly falls back
  if (active.length > 0) return active;
  return cooling.sort((a, b) => a.until - b.until).map((c) => c.key);
}

export function getActivePoolCount(provider: AiPoolProvider): { active: number; total: number } {
  const all = getAllConfiguredKeys(provider);
  const now = Date.now();
  const active = all.filter((k) => {
    const entry = keyCooldowns.get(`${provider}:${k}`);
    return !entry || entry.until <= now;
  }).length;
  return { active, total: all.length };
}

function getAllConfiguredKeys(provider: AiPoolProvider): string[] {
  if (provider === 'groq') {
    return Array.from(new Set([...splitKeyList(process.env.GROQ_API_KEYS), ...splitKeyList(process.env.GROQ_API_KEY)]));
  }
  if (provider === 'gemini') {
    return Array.from(
      new Set([
        ...splitKeyList(process.env.GEMINI_API_KEYS),
        ...splitKeyList(process.env.GOOGLE_GENERATIVE_AI_API_KEYS),
        ...splitKeyList(process.env.GEMINI_API_KEY),
        ...splitKeyList(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
      ])
    );
  }
  if (provider === 'openai') {
    return Array.from(new Set([...splitKeyList(process.env.OPENAI_API_KEYS), ...splitKeyList(process.env.OPENAI_API_KEY)]));
  }
  if (provider === 'anthropic') {
    return Array.from(new Set([...splitKeyList(process.env.ANTHROPIC_API_KEYS), ...splitKeyList(process.env.ANTHROPIC_API_KEY)]));
  }
  return Array.from(new Set([...splitKeyList(process.env.CLOUDFLARE_AI_TOKENS), ...splitKeyList(process.env.CLOUDFLARE_AI_TOKEN)]));
}

export function isRateLimitOrQuotaError(err: unknown, httpStatus?: number): boolean {
  if (httpStatus === 429 || httpStatus === 402 || httpStatus === 503) return true;
  const anyErr = err as any;
  const status = anyErr?.status || anyErr?.statusCode || anyErr?.code;
  if (status === 429 || status === 402 || status === 503) return true;
  const msg = String(anyErr?.message || err || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('rate_limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests') ||
    msg.includes('insufficient_quota') ||
    msg.includes('credits') ||
    msg.includes('limit exceeded') ||
    msg.includes('tokens per minute') ||
    msg.includes('requests per day')
  );
}

export function markKeyCooldown(
  provider: AiPoolProvider,
  key: string,
  reason: string,
  cooldownMs = DEFAULT_COOLDOWN_MS
): { active: number; total: number } {
  keyCooldowns.set(`${provider}:${key}`, {
    until: Date.now() + cooldownMs,
    reason,
  });
  return getActivePoolCount(provider);
}

export function clearKeyCooldownsForTests(): void {
  keyCooldowns.clear();
}

export async function runWithKeyPool<T>(params: {
  provider: AiPoolProvider;
  operation: string;
  tier: 'free' | 'paid';
  overrideKey?: string;
  userId?: string;
  fn: (apiKey: string) => Promise<T>;
}): Promise<{ result: T; usedKey: string }> {
  const keys = getProviderKeyPool(params.provider, params.overrideKey);
  if (keys.length === 0) {
    throw new Error(`No API keys configured for ${params.provider}`);
  }

  let lastError: any = null;
  for (const key of keys) {
    try {
      const result = await params.fn(key);
      return { result, usedKey: key };
    } catch (err: any) {
      lastError = err;
      const errMsg = err?.message || String(err);
      const isLimit = isRateLimitOrQuotaError(err);
      if (isLimit) {
        const stats = markKeyCooldown(params.provider, key, errMsg);
        if (params.tier === 'free') {
          void notifyAdminAiFallback({
            eventType: 'key_limit',
            operation: params.operation,
            freeProvider: params.provider.toUpperCase(),
            keyHint: maskApiKey(key),
            poolStatus: `${stats.active}/${stats.total} активных ключей`,
            reason: errMsg,
            userId: params.userId,
          }).catch(() => {});
        }
      }
      // Continue to next key in pool on limit or transient failure
      console.warn(`[KeyPool:${params.provider}] Key ${maskApiKey(key)} failed (${params.operation}): ${errMsg}`);
    }
  }

  throw lastError || new Error(`${params.provider} key pool exhausted`);
}

export function reportPaidModelFallback(params: {
  operation: string;
  freeProvider: string;
  paidProvider: string;
  paidModel?: string;
  reason?: string;
  userId?: string;
}): void {
  void notifyAdminAiFallback({
    eventType: 'paid_fallback',
    operation: params.operation,
    freeProvider: params.freeProvider,
    paidProvider: params.paidProvider,
    paidModel: params.paidModel,
    reason: params.reason,
    userId: params.userId,
  }).catch(() => {});
}
