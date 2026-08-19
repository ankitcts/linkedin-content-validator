// Hosted-backend configuration + client. The backend (proxy/, deployed to
// Vercel) holds the provider API keys server-side, so the published extension
// works with NO user key. See proxy/README.md.
//
// The URL defaults to DEFAULT_BACKEND_URL and can be overridden per-install via
// the options page (chrome.storage.local['backendUrl']) — e.g. to point at a
// self-hosted deployment or a preview URL.

// Default production backend (Vercel project "linkedin-content-validator").
// Override in the options page if your deployment uses a different URL.
export const DEFAULT_BACKEND_URL = 'https://linkedin-content-validator.vercel.app';

// Upper bound on a backend round-trip. The grounded fact-check is the slow path
// (search + reasoning), so this sits above the proxy's own 20s Gemini timeout,
// leaving it room to answer before we give up on it.
const DETECT_TIMEOUT_MS = 12000;
const CREDIBILITY_TIMEOUT_MS = 28000;

/**
 * Accept only an https origin. A backend URL is user-editable, and post text is
 * sent to it — an http:// or javascript: value would leak that text in clear or
 * worse, so an invalid override falls back to the default rather than being used.
 * @param {string} value
 * @returns {string} normalised origin+path with no trailing slash, or ''
 */
export function sanitizeBackendUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:') return '';
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

/**
 * Resolve the backend base URL: the user override if set, else the default.
 * Trailing slashes are stripped. Returns '' when the backend is explicitly
 * disabled (BYO-key mode only).
 * @returns {Promise<string>}
 */
export async function getBackendUrl() {
  try {
    const { backendUrl, backendDisabled } = await chrome.storage.local.get([
      'backendUrl',
      'backendDisabled',
    ]);
    if (backendDisabled) return '';
    return sanitizeBackendUrl(backendUrl) || DEFAULT_BACKEND_URL;
  } catch {
    // storage unavailable; fall through to default
    return DEFAULT_BACKEND_URL;
  }
}

/**
 * Stage-3 credibility via the hosted backend.
 * @param {string} backendUrl base URL (no trailing slash)
 * @param {string} text
 * @returns {Promise<object>} credibility result or { unavailable, reason }
 */
export async function backendCredibility(backendUrl, text) {
  try {
    const res = await fetch(`${backendUrl}/api/credibility`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: String(text).slice(0, 8000) }),
      signal: AbortSignal.timeout(CREDIBILITY_TIMEOUT_MS),
    });
    if (!res.ok) return { unavailable: true, reason: `http-${res.status}` };
    const data = await res.json();
    if (!data || data.unavailable) {
      return { unavailable: true, reason: (data && data.reason) || 'unavailable' };
    }
    return data;
  } catch (err) {
    return {
      unavailable: true,
      reason: err && err.name === 'TimeoutError' ? 'timeout' : 'network',
    };
  }
}

export const DETECT_TIMEOUT = DETECT_TIMEOUT_MS;
