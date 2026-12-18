// Abuse and cost protection backed by Workers KV (binding: LIMITS).
//
// Two counters per allowed request: a per-IP fixed window and a global daily
// total. Cloudflare's free KV plan allows ~1,000 writes/day, so keep the number
// of counters small and GLOBAL_DAILY_MAX under (1000 / 2). Counts are
// approximate: KV is eventually consistent and read-modify-write is not atomic.

const intEnv = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function readLimitConfig(env) {
  return {
    ipMax: intEnv(env.RATE_LIMIT_MAX, 20),
    windowSeconds: intEnv(env.RATE_LIMIT_WINDOW_SECONDS, 600),
    globalDailyMax: intEnv(env.GLOBAL_DAILY_MAX, 400),
  };
}

const secondsUntilNextUtcDay = (now) => {
  const next = Date.UTC(
    new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((next - now) / 1000));
};

/**
 * Checks limits and, when allowed, records the request.
 * Without a LIMITS binding (local dev) limiting is skipped.
 * KV failures fail closed so a broken limiter cannot drain the model quota.
 * @returns {Promise<{allowed: true} | {allowed: false, status: number, code: string, retryAfter: number}>}
 */
export async function checkLimits({ env, ip, now = Date.now() }) {
  const kv = env.LIMITS;
  if (!kv) return { allowed: true };

  const cfg = readLimitConfig(env);
  const day = new Date(now).toISOString().slice(0, 10);
  const windowId = Math.floor(now / 1000 / cfg.windowSeconds);
  const windowKey = `w:${ip}:${windowId}`;
  const globalKey = `g:${day}`;

  try {
    const [windowRaw, globalRaw] = await Promise.all([kv.get(windowKey), kv.get(globalKey)]);
    const windowCount = Number(windowRaw) || 0;
    const globalCount = Number(globalRaw) || 0;

    if (globalCount >= cfg.globalDailyMax) {
      return { allowed: false, status: 503, code: 'daily_cap', retryAfter: secondsUntilNextUtcDay(now) };
    }
    if (windowCount >= cfg.ipMax) {
      const windowEnd = (windowId + 1) * cfg.windowSeconds * 1000;
      return {
        allowed: false, status: 429, code: 'rate_limited',
        retryAfter: Math.max(1, Math.ceil((windowEnd - now) / 1000)),
      };
    }

    await Promise.all([
      // KV requires expirationTtl >= 60.
      kv.put(windowKey, String(windowCount + 1), { expirationTtl: Math.max(60, cfg.windowSeconds * 2) }),
      kv.put(globalKey, String(globalCount + 1), { expirationTtl: 60 * 60 * 26 }),
    ]);
    return { allowed: true };
  } catch (err) {
    console.error(`limiter error: ${err.message}`);
    return { allowed: false, status: 503, code: 'limiter_unavailable', retryAfter: 60 };
  }
}
