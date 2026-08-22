// Options page script.
//
// Preferences (sensitivity, scanMode) live in chrome.storage.sync so they are
// shared with the popup and content script and roam across devices.
//
// The Hugging Face access token is different: the Stage-2 service worker reads
// it from chrome.storage.LOCAL under the active provider's key ('hfToken'), and
// a credential shouldn't sync across devices — so it's stored locally only and
// never hardcoded (see PROJECT_CONTEXT.md §7).
const PREF_DEFAULTS = { sensitivity: 45, scanMode: 'auto' };

// Hosts the bring-your-own-key path needs. They are declared as OPTIONAL host
// permissions in the manifest rather than granted up front: the default hosted
// backend never touches them, and a store reviewer (rightly) questions any
// permission the default configuration doesn't use. We request them at the
// moment the user opts in — inside a click/change handler, since Chrome only
// honours permissions.request() during a user gesture.
const BYO_KEY_ORIGINS = ['https://router.huggingface.co/*', 'https://en.wikipedia.org/*'];

/** Request host access, returning false if the user declines or it errors. */
async function requestOrigins(origins) {
  try {
    return await chrome.permissions.request({ origins });
  } catch {
    return false;
  }
}

/**
 * Only an https origin is acceptable for a custom backend: post text is sent to
 * it, so an http:// value would put that text on the wire in clear. Mirrors
 * sanitizeBackendUrl() in the service worker, which is the enforcing copy.
 * @returns {{ ok: boolean, url: string, origin: string, error: string }}
 */
function validateBackendUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return { ok: true, url: '', origin: '', error: '' };
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, url: '', origin: '', error: 'Enter a full URL, e.g. https://example.com' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, url: '', origin: '', error: 'The backend URL must start with https://' };
  }
  return {
    ok: true,
    url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, ''),
    origin: `${parsed.origin}/*`,
    error: '',
  };
}
const TOKEN_KEY = 'hfToken';
const LLM_MODEL_KEY = 'llmModel';
const BACKEND_URL_KEY = 'backendUrl';
const BACKEND_DISABLED_KEY = 'backendDisabled';

const sensitivityEl = document.getElementById('sensitivity');
const sensitivityValueEl = document.getElementById('sensitivityValue');
const backendUrlEl = document.getElementById('backendUrl');
const backendDisabledEl = document.getElementById('backendDisabled');
const apiKeyEl = document.getElementById('apiKey');
const llmModelEl = document.getElementById('llmModel');
const onDemandEl = document.getElementById('onDemand');
const statusEl = document.getElementById('status');

let statusTimer;
function flashStatus(message, ms = 1500) {
  statusEl.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.textContent = '';
  }, ms);
}

function savePref(partial) {
  chrome.storage.sync.set(partial).then(() => flashStatus('Saved'));
}

// Load preferences (sync) and the token (local).
chrome.storage.sync.get(PREF_DEFAULTS).then((stored) => {
  sensitivityEl.value = String(stored.sensitivity);
  sensitivityValueEl.textContent = String(stored.sensitivity);
  onDemandEl.checked = stored.scanMode === 'on-demand';
});
chrome.storage.local
  .get({
    [TOKEN_KEY]: '',
    [LLM_MODEL_KEY]: '',
    [BACKEND_URL_KEY]: '',
    [BACKEND_DISABLED_KEY]: false,
  })
  .then((stored) => {
    apiKeyEl.value = stored[TOKEN_KEY] || '';
    llmModelEl.value = stored[LLM_MODEL_KEY] || '';
    backendUrlEl.value = stored[BACKEND_URL_KEY] || '';
    backendDisabledEl.checked = Boolean(stored[BACKEND_DISABLED_KEY]);
  });

// Live-update the readout as the slider moves; persist when it settles.
sensitivityEl.addEventListener('input', () => {
  sensitivityValueEl.textContent = sensitivityEl.value;
});
sensitivityEl.addEventListener('change', () => {
  savePref({ sensitivity: Number(sensitivityEl.value) });
});

backendUrlEl.addEventListener('change', async () => {
  const check = validateBackendUrl(backendUrlEl.value);
  if (!check.ok) {
    backendUrlEl.setAttribute('aria-invalid', 'true');
    flashStatus(check.error, 4000);
    return;
  }
  backendUrlEl.removeAttribute('aria-invalid');

  // A custom deployment is outside the manifest's pinned host permission, so we
  // have to be granted access to it before the service worker can reach it.
  if (check.origin) {
    const granted = await requestOrigins([check.origin]);
    if (!granted) {
      flashStatus('Permission denied — the custom backend cannot be used.', 4000);
      return;
    }
  }

  backendUrlEl.value = check.url;
  await chrome.storage.local.set({ [BACKEND_URL_KEY]: check.url });
  flashStatus('Saved');
});

backendDisabledEl.addEventListener('change', async () => {
  // Turning the cloud backend off routes everything through the BYO-key path,
  // which needs the Hugging Face and Wikipedia hosts.
  if (backendDisabledEl.checked) {
    const granted = await requestOrigins(BYO_KEY_ORIGINS);
    if (!granted) {
      backendDisabledEl.checked = false;
      flashStatus('Permission denied — keeping the cloud backend enabled.', 4000);
      return;
    }
  }
  await chrome.storage.local.set({ [BACKEND_DISABLED_KEY]: backendDisabledEl.checked });
  flashStatus('Saved');
});

apiKeyEl.addEventListener('change', async () => {
  const token = apiKeyEl.value.trim();
  if (token) {
    const granted = await requestOrigins(BYO_KEY_ORIGINS);
    if (!granted) {
      flashStatus('Permission denied — the token cannot be used without host access.', 4000);
      return;
    }
  }
  await chrome.storage.local.set({ [TOKEN_KEY]: token });
  flashStatus('Saved');
});

llmModelEl.addEventListener('change', () => {
  chrome.storage.local
    .set({ [LLM_MODEL_KEY]: llmModelEl.value.trim() })
    .then(() => flashStatus('Saved'));
});

onDemandEl.addEventListener('change', () => {
  savePref({ scanMode: onDemandEl.checked ? 'on-demand' : 'auto' });
});
