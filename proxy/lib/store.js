// Content-hash cache + per-IP rate limiter.
//
// Backing store: Upstash Redis (REST) when KV_REST_API_URL/TOKEN (or the
// UPSTASH_REDIS_REST_* aliases) are configured — recommended for production so
// the cache and rate-limit counters are shared across serverless instances.
// Otherwise it falls back to a per-instance in-memory Map: still correct, but
// counters/cache reset on cold starts and aren't shared between instances.

const UPSTASH_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const UPSTASH_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const useUpstash = Boolean(UPSTASH_URL && UPSTASH_TOKEN);

// Per-instance fallback store. value shape: { v: any, exp: epoch-ms | 0 }.
const mem = new Map();

function memGet(key) {
  const e = mem.get(key);
  if (!e) return null;
  if (e.exp && e.exp < Date.now()) {
    mem.delete(key);
    return null;
  }
  return e.v;
}

function memSet(key, value, ttlSec) {
  mem.set(key, { v: value, exp: ttlSec ? Date.now() + ttlSec * 1000 : 0 });
}

async function upstash(command) {
  const path = command.map(encodeURIComponent).join('/');
  const res = await fetch(`${UPSTASH_URL}/${path}`, {
    headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` },
  });
  if (!res.ok) throw new Error(`upstash ${res.status}`);
  const data = await res.json();
  return data.result;
}

/** Read a cached JSON value, or null on miss / any store error. */
export async function cacheGet(key) {
  if (useUpstash) {
    try {
      const r = await upstash(['get', key]);
      return r ? JSON.parse(r) : null;
    } catch {
      return null;
    }
  }
  return memGet(key);
}

/** Cache a JSON value with a TTL (seconds). Best-effort; never throws. */
export async function cacheSet(key, value, ttlSec) {
  if (useUpstash) {
    try {
      await upstash(['setex', key, String(ttlSec), JSON.stringify(value)]);
    } catch {
      // ignore cache write failures
    }
    return;
  }
  memSet(key, value, ttlSec);
}

/**
 * Fixed-window rate limit. Returns { ok, remaining, limit }. Fails OPEN (allows
 * the request) if the store errors, so a store outage never takes the API down.
 */
export async function rateLimit(key, limit, windowSec) {
  if (useUpstash) {
    try {
      // SET..EX..NX creates the key WITH its TTL in one command, so a counter can
      // never end up persistent. The previous INCR-then-EXPIRE pair could lose
      // the EXPIRE to a failed round trip and rate-limit that IP forever.
      await upstash(['set', key, '0', 'ex', String(windowSec), 'nx']);
      const count = await upstash(['incr', key]);
      return { ok: count <= limit, remaining: Math.max(0, limit - count), limit };
    } catch {
      return { ok: true, remaining: limit, limit };
    }
  }

  const now = Date.now();
  const e = mem.get(key);
  if (!e || (e.exp && e.exp < now)) {
    mem.set(key, { v: 1, exp: now + windowSec * 1000 });
    return { ok: true, remaining: limit - 1, limit };
  }
  e.v += 1;
  return { ok: e.v <= limit, remaining: Math.max(0, limit - e.v), limit };
}

/**
 * Consume one unit of a *global* daily budget. This is the guard that keeps the
 * deployment inside a provider's free tier: per-IP rate limits alone don't cap
 * total spend, because any number of IPs can each stay under their own limit.
 *
 * Unlike rateLimit(), this fails CLOSED — if the store is unreachable we cannot
 * know how much budget is left, and silently blowing through a free tier (or
 * billing) is worse than degrading to the extension's local Stage-1 heuristic.
 *
 * @param {string} name  budget bucket, e.g. 'detect'
 * @param {number} limit max calls per UTC day; <= 0 disables the cap
 * @returns {Promise<{ ok: boolean, used: number, limit: number }>}
 */
export async function consumeBudget(name, limit) {
  if (!Number.isFinite(limit) || limit <= 0) return { ok: true, used: 0, limit: 0 };

  // UTC day so the window is stable regardless of which region serves the call.
  const day = new Date().toISOString().slice(0, 10);
  const key = `budget:${name}:${day}`;

  if (useUpstash) {
    try {
      // 48h TTL: comfortably past the day boundary, self-cleaning. Created with
      // the TTL attached so a lost EXPIRE can't leak the key forever.
      await upstash(['set', key, '0', 'ex', '172800', 'nx']);
      const used = await upstash(['incr', key]);
      return { ok: used <= limit, used, limit };
    } catch {
      return { ok: false, used: limit, limit };
    }
  }

  const entry = mem.get(key);
  const now = Date.now();
  if (!entry || (entry.exp && entry.exp < now)) {
    mem.set(key, { v: 1, exp: now + 172800 * 1000 });
    return { ok: true, used: 1, limit };
  }
  entry.v += 1;
  return { ok: entry.v <= limit, used: entry.v, limit };
}

/**
 * Return one unconsumed unit to a daily budget.
 *
 * consumeBudget() has to run BEFORE the upstream call — checking without
 * consuming would let concurrent requests all pass the same check and overshoot
 * the cap. The cost of that ordering is that a request which then fails has
 * already spent its unit. Without a refund, a provider outage burns the entire
 * day's budget on requests that returned nothing, turning a transient upstream
 * blip into a full-day self-inflicted outage.
 *
 * Best-effort and floored at zero; never throws.
 * @param {string} name budget bucket, e.g. 'detect'
 */
export async function refundBudget(name) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `budget:${name}:${day}`;

  if (useUpstash) {
    try {
      const used = await upstash(['decr', key]);
      // A decr below zero would let later failures mint free budget.
      if (Number(used) < 0) await upstash(['set', key, '0', 'keepttl']);
    } catch {
      // Losing a refund is safe: it only makes the cap slightly conservative.
    }
    return;
  }

  const entry = mem.get(key);
  if (entry && entry.v > 0) entry.v -= 1;
}

/** Read a daily budget's current usage without consuming any. */
export async function peekBudget(name) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `budget:${name}:${day}`;
  if (useUpstash) {
    try {
      const used = await upstash(['get', key]);
      return Number(used) || 0;
    } catch {
      return -1; // unknown
    }
  }
  const entry = mem.get(key);
  return entry ? entry.v : 0;
}
