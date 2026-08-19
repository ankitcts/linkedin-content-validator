import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getCached, setCached, evict, __testing } from '../src/service-worker/cache.js';

// cache.js talks to chrome.storage.local. It only touches the global at call
// time (not on import), so we install an in-memory stub before exercising it.
// The stub models the parts of the real API the cache depends on, including the
// quota error that is the whole reason eviction exists.
let store;
let quotaBytes;

function installChrome({ failWrites = false } = {}) {
  store = {};
  quotaBytes = 0;
  globalThis.chrome = {
    storage: {
      local: {
        get: async (key) => {
          if (key === null || key === undefined) return { ...store };
          if (Array.isArray(key)) {
            return Object.fromEntries(key.filter((k) => k in store).map((k) => [k, store[k]]));
          }
          return key in store ? { [key]: store[key] } : {};
        },
        set: async (obj) => {
          if (failWrites) throw new Error('QUOTA_BYTES quota exceeded');
          Object.assign(store, obj);
        },
        remove: async (keys) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
        },
        getBytesInUse: async () => quotaBytes,
      },
    },
  };
}

beforeEach(() => installChrome());

test('setCached() then getCached() round-trips the stored result', async () => {
  const hash = 'a'.repeat(64);
  const result = {
    score: 82,
    signals: [{ label: 'AI-phrase lexicon', detail: '3 stock phrases' }],
  };
  await setCached(hash, result);
  assert.deepEqual(await getCached(hash), result);
});

test('getCached() returns null on a cache miss', async () => {
  assert.equal(await getCached('b'.repeat(64)), null);
});

test('setCached() writes under the hash key and does not clobber other entries', async () => {
  await setCached('hash-one', { score: 1, signals: [] });
  await setCached('hash-two', { score: 2, signals: [] });
  assert.deepEqual(await getCached('hash-one'), { score: 1, signals: [] });
  assert.deepEqual(await getCached('hash-two'), { score: 2, signals: [] });
  assert.equal(await getCached('hash-three'), null);
});

test('entries are namespaced so they can never collide with settings keys', async () => {
  await setCached('hfToken', { score: 5, signals: [] });
  // The user's real token must survive a post whose hash happens to be 'hfToken'.
  assert.equal(store.hfToken, undefined);
  assert.ok(Object.keys(store).every((k) => k.startsWith(__testing.PREFIX)));
});

test('expired entries are treated as a miss and removed', async () => {
  const hash = 'c'.repeat(64);
  await setCached(hash, { score: 70, signals: [] });
  // Backdate past the TTL.
  store[__testing.keyFor(hash)].t = Date.now() - __testing.TTL_MS - 1;
  assert.equal(await getCached(hash), null);
  assert.equal(store[__testing.keyFor(hash)], undefined, 'stale entry should be evicted on read');
});

test('undated (pre-namespace) entries are not trusted forever', async () => {
  const hash = 'd'.repeat(64);
  store[__testing.keyFor(hash)] = { v: { score: 99, signals: [] } }; // no `t`
  assert.equal(await getCached(hash), null);
});

test('evict() drops oldest-first down to the target and never touches settings', async () => {
  const now = Date.now();
  for (let i = 0; i < __testing.MAX_ENTRIES + 200; i++) {
    store[__testing.keyFor(`h${i}`)] = { v: { score: i % 100, signals: [] }, t: now - i };
  }
  store.hfToken = 'hf_secret';
  store.backendUrl = 'https://example.test';

  await evict();

  const remaining = Object.keys(store).filter((k) => k.startsWith(__testing.PREFIX));
  assert.equal(remaining.length, __testing.EVICT_TO);
  assert.equal(store.hfToken, 'hf_secret', 'settings must survive eviction');
  assert.equal(store.backendUrl, 'https://example.test');
  // Oldest have the largest `now - i` offset, i.e. the highest i — those go first.
  assert.ok(store[__testing.keyFor('h0')], 'newest entry should survive');
  assert.equal(store[__testing.keyFor(`h${__testing.MAX_ENTRIES + 199}`)], undefined);
});

test('a quota-exceeded write evicts and retries instead of throwing', async () => {
  installChrome();
  const now = Date.now();
  for (let i = 0; i < 100; i++) {
    store[__testing.keyFor(`old${i}`)] = { v: { score: 1, signals: [] }, t: now - 999 };
  }
  // Expire everything so eviction has something to reclaim.
  for (const k of Object.keys(store)) store[k].t = now - __testing.TTL_MS - 1;

  let failNext = true;
  const realSet = globalThis.chrome.storage.local.set;
  globalThis.chrome.storage.local.set = async (obj) => {
    if (failNext) {
      failNext = false;
      throw new Error('QUOTA_BYTES quota exceeded');
    }
    return realSet(obj);
  };

  await assert.doesNotReject(() => setCached('newhash', { score: 60, signals: [] }));
  assert.deepEqual(await getCached('newhash'), { score: 60, signals: [] });
});

test('setCached() swallows a permanently failing store rather than breaking detection', async () => {
  installChrome({ failWrites: true });
  await assert.doesNotReject(() => setCached('x'.repeat(64), { score: 1, signals: [] }));
});
