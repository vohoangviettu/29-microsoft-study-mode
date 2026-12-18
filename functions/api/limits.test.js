import { describe, expect, it } from 'vitest';
import { checkLimits } from './limits.js';

// Minimal in-memory KV: get/put(string values), ignores TTL.
function fakeKv({ failPut = false } = {}) {
  const store = new Map();
  return {
    store,
    get: async (k) => store.get(k) ?? null,
    put: async (k, v) => {
      if (failPut) throw new Error('kv down');
      store.set(k, v);
    },
  };
}

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);

describe('checkLimits', () => {
  it('skips limiting when no KV binding exists (local dev)', async () => {
    expect(await checkLimits({ env: {}, ip: '1.1.1.1', now: NOW })).toEqual({ allowed: true });
  });

  it('allows up to the per-IP window max, then returns 429 with Retry-After', async () => {
    const env = { LIMITS: fakeKv(), RATE_LIMIT_MAX: '3', RATE_LIMIT_WINDOW_SECONDS: '600' };
    for (let i = 0; i < 3; i++) expect((await checkLimits({ env, ip: 'a', now: NOW })).allowed).toBe(true);
    const blocked = await checkLimits({ env, ip: 'a', now: NOW });
    expect(blocked).toMatchObject({ allowed: false, status: 429, code: 'rate_limited' });
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.retryAfter).toBeLessThanOrEqual(600);
  });

  it('limits per IP, not globally', async () => {
    const env = { LIMITS: fakeKv(), RATE_LIMIT_MAX: '1' };
    expect((await checkLimits({ env, ip: 'a', now: NOW })).allowed).toBe(true);
    expect((await checkLimits({ env, ip: 'a', now: NOW })).allowed).toBe(false);
    expect((await checkLimits({ env, ip: 'b', now: NOW })).allowed).toBe(true);
  });

  it('resets in the next window', async () => {
    const env = { LIMITS: fakeKv(), RATE_LIMIT_MAX: '1', RATE_LIMIT_WINDOW_SECONDS: '600' };
    await checkLimits({ env, ip: 'a', now: NOW });
    expect((await checkLimits({ env, ip: 'a', now: NOW })).allowed).toBe(false);
    expect((await checkLimits({ env, ip: 'a', now: NOW + 601_000 })).allowed).toBe(true);
  });

  it('enforces the global daily cap with 503 and a retry time to UTC midnight', async () => {
    const env = { LIMITS: fakeKv(), GLOBAL_DAILY_MAX: '2', RATE_LIMIT_MAX: '100' };
    await checkLimits({ env, ip: 'a', now: NOW });
    await checkLimits({ env, ip: 'b', now: NOW });
    const blocked = await checkLimits({ env, ip: 'c', now: NOW });
    expect(blocked).toMatchObject({ allowed: false, status: 503, code: 'daily_cap', retryAfter: 12 * 3600 });
    // Next UTC day starts fresh.
    expect((await checkLimits({ env, ip: 'c', now: NOW + 13 * 3600 * 1000 })).allowed).toBe(true);
  });

  it('does not count rejected requests', async () => {
    const kv = fakeKv();
    const env = { LIMITS: kv, RATE_LIMIT_MAX: '1' };
    await checkLimits({ env, ip: 'a', now: NOW });
    await checkLimits({ env, ip: 'a', now: NOW });
    expect(kv.store.get('g:2026-12-18')).toBe('1');
  });

  it('fails closed when KV errors', async () => {
    const env = { LIMITS: fakeKv({ failPut: true }) };
    expect(await checkLimits({ env, ip: 'a', now: NOW })).toMatchObject({
      allowed: false, status: 503, code: 'limiter_unavailable',
    });
  });

  it('falls back to defaults for bad env values', async () => {
    const env = { LIMITS: fakeKv(), RATE_LIMIT_MAX: 'abc', GLOBAL_DAILY_MAX: '-5' };
    expect((await checkLimits({ env, ip: 'a', now: NOW })).allowed).toBe(true);
  });
});
