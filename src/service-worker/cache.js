// Content-hash cache backed by chrome.storage.local. Keyed by the SHA-256 of the
// post text so viral posts resolve instantly and the provider is never re-billed
// for text it has already scored. See PROJECT_CONTEXT.md §4, §7.
//
// Three properties matter for a cache that runs for months in a user's browser:
//
//   1. NAMESPACED. Entries are prefixed so they can never collide with, or be
//      confused for, settings keys ('hfToken', 'backendUrl', …) living in the
//      same storage area — and so eviction can find them without touching prefs.
//   2. EXPIRING. A detector verdict is not true forever; models change. Entries
//      past their TTL are treated as misses and dropped.
//   3. BOUNDED. chrome.storage.local has a ~10MB quota. Left unbounded, a heavy
//      user eventually fills it, every write starts throwing, and Stage-2
//      silently stops caching. We evict oldest-first well before that point.

const PREFIX = 'lcv:v1:';
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_ENTRIES = 2000;
// Evict in a batch rather than one-per-write: a single storage rewrite is far
// cheaper than N, and it stops us trimming on every single insert.
const EVICT_TO = 1500;

const keyFor = (hash) => `${PREFIX}${hash}`;
const isCacheKey = (key) => key.startsWith(PREFIX);

/**
 * @param {string} hash SHA-256 of the post text.
 * @returns {Promise<object|null>} the cached { score, signals } result, or null.
 */
export async function getCached(hash) {
  const key = keyFor(hash);
  let stored;
  try {
    stored = await chrome.storage.local.get(key);
  } catch {
    return null;
  }
  const entry = stored[key];
  if (!entry || typeof entry !== 'object') return null;

  // Pre-namespace entries (and anything hand-written) lack `t` — treat as stale
  // rather than trusting an undated verdict forever.
  if (!Number.isFinite(entry.t) || Date.now() - entry.t > TTL_MS) {
    chrome.storage.local.remove(key).catch(() => {});
    return null;
  }
  return entry.v ?? null;
}

/**
 * @param {string} hash SHA-256 of the post text.
 * @param {object} result the { score, signals } result to cache.
 */
export async function setCached(hash, result) {
  try {
    await chrome.storage.local.set({ [keyFor(hash)]: { v: result, t: Date.now() } });
  } catch {
    // Quota exceeded (or storage unavailable): drop the oldest entries and retry
    // once. Caching is an optimisation — never let it break the verdict path.
    await evict();
    try {
      await chrome.storage.local.set({ [keyFor(hash)]: { v: result, t: Date.now() } });
    } catch {
      // Still failing; give up silently rather than surfacing a cache error.
    }
  }
  await maybeEvict();
}

/** Drop expired entries, then oldest-first until the cache is back under EVICT_TO. */
export async function evict() {
  let all;
  try {
    all = await chrome.storage.local.get(null);
  } catch {
    return;
  }

  const now = Date.now();
  const entries = [];
  const expired = [];
  for (const [key, value] of Object.entries(all)) {
    if (!isCacheKey(key)) continue; // never touch settings
    const stamp = value && Number.isFinite(value.t) ? value.t : 0;
    if (!stamp || now - stamp > TTL_MS) expired.push(key);
    else entries.push([key, stamp]);
  }

  const doomed = expired;
  if (entries.length > EVICT_TO) {
    entries.sort((a, b) => a[1] - b[1]); // oldest first
    doomed.push(...entries.slice(0, entries.length - EVICT_TO).map(([key]) => key));
  }
  if (doomed.length) {
    try {
      await chrome.storage.local.remove(doomed);
    } catch {
      // best effort
    }
  }
}

/** Cheap guard: only pay for a full scan once the cache is plausibly too big. */
async function maybeEvict() {
  try {
    // getBytesInUse(null) covers the whole area, including settings — that's
    // fine as a trigger heuristic; evict() itself only ever removes cache keys.
    const bytes = await chrome.storage.local.getBytesInUse(null);
    // chrome.storage.local's quota is 10MB; start trimming at ~60% so a burst
    // of writes can't reach the ceiling between checks.
    if (bytes > 6 * 1024 * 1024) return evict();
  } catch {
    return;
  }

  // Byte-based triggering can miss a cache that is large in COUNT but small in
  // bytes, so sample the key count occasionally too.
  if (Math.random() < 0.02) {
    try {
      const all = await chrome.storage.local.get(null);
      const count = Object.keys(all).filter(isCacheKey).length;
      if (count > MAX_ENTRIES) return evict();
    } catch {
      // ignore
    }
  }
}

export const __testing = { PREFIX, TTL_MS, MAX_ENTRIES, EVICT_TO, keyFor, isCacheKey };
