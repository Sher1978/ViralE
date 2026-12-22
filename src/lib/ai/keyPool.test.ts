import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  clearKeyCooldownsForTests,
  getActivePoolCount,
  getProviderKeyPool,
  isRateLimitOrQuotaError,
  maskApiKey,
  runWithKeyPool,
} from './keyPool';

describe('AI Key Pool & Rate-Limit Fallback', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    clearKeyCooldownsForTests();
    process.env = { ...origEnv };
    delete process.env.GROQ_API_KEYS;
    delete process.env.GROQ_API_KEY;
    delete process.env.TELEGRAM_BOT_TOKEN;
  });

  afterEach(() => {
    process.env = origEnv;
    vi.restoreAllMocks();
  });

  it('merges plural *_API_KEYS pool and single *_API_KEY without duplicates', () => {
    process.env.GROQ_API_KEYS = 'gsk_free_key_one, gsk_free_key_two\ngsk_free_key_one';
    process.env.GROQ_API_KEY = 'gsk_free_key_three';

    const pool = getProviderKeyPool('groq');
    expect(pool).toEqual(['gsk_free_key_one', 'gsk_free_key_two', 'gsk_free_key_three']);
    expect(maskApiKey('gsk_free_key_one')).toBe('..._one');
  });

  it('detects 429 and quota errors accurately', () => {
    expect(isRateLimitOrQuotaError({ status: 429, message: 'Too Many Requests' })).toBe(true);
    expect(isRateLimitOrQuotaError(new Error('RESOURCE_EXHAUSTED: Quota exceeded'))).toBe(true);
    expect(isRateLimitOrQuotaError(new Error('SyntaxError: Unexpected token'))).toBe(false);
  });

  it('rotates to next free key on 429 and puts limited key on cooldown', async () => {
    process.env.GROQ_API_KEYS = 'gsk_key_alpha_1111,gsk_key_beta_2222';
    const fn = vi.fn(async (key: string) => {
      if (key === 'gsk_key_alpha_1111') {
        const err: any = new Error('429 rate_limit_exceeded');
        err.status = 429;
        throw err;
      }
      return 'ok-from-beta';
    });

    const res = await runWithKeyPool({
      provider: 'groq',
      tier: 'free',
      operation: 'Test Operation',
      fn,
    });

    expect(res.result).toBe('ok-from-beta');
    expect(res.usedKey).toBe('gsk_key_beta_2222');
    expect(getActivePoolCount('groq')).toEqual({ active: 1, total: 2 });
    // Subsequent call prioritizes the non-cooled-down key first
    expect(getProviderKeyPool('groq')[0]).toBe('gsk_key_beta_2222');
  });

  it('sends superadmin Telegram report when switching to a paid fallback model', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '123456:TEST_TOKEN';
    process.env.TELEGRAM_ADMIN_CHAT_ID = '999999';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const { notifyAdminAiFallback } = await import('@/lib/telegram');
    const sent = await notifyAdminAiFallback({
      eventType: 'paid_fallback',
      operation: 'Транскрибация речи',
      freeProvider: 'Groq Whisper + Gemini',
      paidProvider: 'OpenAI',
      paidModel: 'whisper-1',
      reason: '429 rate_limit_exceeded',
    });

    expect(sent).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse(String((init as RequestInit).body));
    expect(body.chat_id).toBe('999999');
    expect(body.text).toContain('ПОДКЛЮЧЕНА ПЛАТНАЯ AI-МОДЕЛЬ');
    expect(body.text).toContain('OpenAI');
    expect(body.text).toContain('whisper-1');
  });
});
