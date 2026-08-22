// The backend URL is user-editable and post text is sent to it, so it is a
// genuine trust boundary: an http:// or non-URL override must never be used.
import { test } from 'node:test';
import assert from 'node:assert/strict';

let localStore = {};
globalThis.chrome = {
  storage: {
    local: {
      get: async (keys) => {
        const list = Array.isArray(keys)
          ? keys
          : typeof keys === 'string'
            ? [keys]
            : Object.keys(keys || {});
        const out = {};
        for (const k of list) if (k in localStore) out[k] = localStore[k];
        return out;
      },
    },
  },
};

const { sanitizeBackendUrl, getBackendUrl, DEFAULT_BACKEND_URL } =
  await import('../src/service-worker/backend.js');

test('accepts an https URL and strips trailing slashes', () => {
  assert.equal(sanitizeBackendUrl('https://example.test/'), 'https://example.test');
  assert.equal(sanitizeBackendUrl('  https://example.test///  '), 'https://example.test');
  assert.equal(sanitizeBackendUrl('https://example.test/api'), 'https://example.test/api');
});

test('rejects non-https and malformed values', () => {
  assert.equal(
    sanitizeBackendUrl('http://example.test'),
    '',
    'plaintext http would leak post text',
  );
  assert.equal(sanitizeBackendUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeBackendUrl('data:text/html,x'), '');
  assert.equal(sanitizeBackendUrl('file:///etc/passwd'), '');
  assert.equal(sanitizeBackendUrl('not a url'), '');
  assert.equal(sanitizeBackendUrl(''), '');
  assert.equal(sanitizeBackendUrl(null), '');
  assert.equal(sanitizeBackendUrl(undefined), '');
  assert.equal(sanitizeBackendUrl(42), '');
});

test('an unsafe stored override falls back to the default rather than being used', async () => {
  localStore = { backendUrl: 'http://attacker.test' };
  assert.equal(await getBackendUrl(), DEFAULT_BACKEND_URL);
});

test('a valid https override is honoured', async () => {
  localStore = { backendUrl: 'https://my-own-deploy.test/' };
  assert.equal(await getBackendUrl(), 'https://my-own-deploy.test');
});

test('disabling the backend wins over any override', async () => {
  localStore = { backendUrl: 'https://my-own-deploy.test', backendDisabled: true };
  assert.equal(await getBackendUrl(), '');
});
