// Thin client for the Google Gemini generateContent API. The API key is read
// from the GEMINI_API_KEY env var (set in the Vercel dashboard) — never shipped
// to the browser. Gemini 2.5 Flash supports built-in Google Search grounding,
// which the credibility endpoint uses to fact-check against live sources.
//
// Free-tier posture: the key travels in the x-goog-api-key HEADER rather than a
// ?key= query string, so it can't leak into access logs, proxy logs, or a
// Referer. Every call is bounded by a timeout and an output-token cap, and
// "thinking" is off by default — a hung or runaway call otherwise burns both the
// 30s function budget and the daily free-tier quota.

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 20000);

/**
 * Call Gemini once.
 * @param {object} p
 * @param {string} [p.system]         system instruction
 * @param {string}  p.user            user prompt
 * @param {boolean} [p.useSearch]     enable Google Search grounding
 * @param {number}  [p.maxOutputTokens]
 * @param {number}  [p.thinkingBudget] 0 disables thinking (cheapest/fastest)
 * @param {number}  [p.timeoutMs]     overrides the default; callers in a provider
 *                                    cascade pass their remaining wall-clock
 * @returns {Promise<{ text?: string, grounding?: object|null, error?: string }>}
 */
export async function callGemini({
  system,
  user,
  useSearch = false,
  maxOutputTokens = 1024,
  thinkingBudget = 0,
  timeoutMs,
}) {
  const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : TIMEOUT_MS;
  const key = process.env.GEMINI_API_KEY || '';
  if (!key) return { error: 'no-key' };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const generationConfig = { temperature: 0.2, maxOutputTokens };
  // thinkingBudget 0 turns off 2.5-series reasoning tokens. Grounded fact-checks
  // pass a non-zero budget; the cheap detection estimate does not need it.
  if (Number.isFinite(thinkingBudget)) {
    generationConfig.thinkingConfig = { thinkingBudget };
  }

  const body = {
    contents: [{ role: 'user', parts: [{ text: String(user).slice(0, 8000) }] }],
    generationConfig,
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (useSearch) body.tools = [{ google_search: {} }];

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    // TimeoutError is distinct from a network failure: it tells the operator the
    // upstream is slow rather than unreachable, which changes the fix.
    return { error: err && err.name === 'TimeoutError' ? 'timeout' : 'network' };
  }
  if (!res.ok) {
    // 429 is the free-tier quota signal — surface it distinctly so /api/health
    // and the card can say "quota exhausted" rather than a generic failure.
    if (res.status === 429) return { error: 'quota' };
    return { error: `http-${res.status}` };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { error: 'parse' };
  }

  const cand = data && data.candidates && data.candidates[0];
  const parts = (cand && cand.content && cand.content.parts) || [];
  const text = parts
    .map((p) => (p && typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();
  const grounding = (cand && cand.groundingMetadata) || null;

  // A MAX_TOKENS finish with no text means the output cap was too tight for the
  // prompt; report it rather than returning an empty string that parses to null.
  if (!text && cand && cand.finishReason === 'MAX_TOKENS') return { error: 'truncated' };

  return { text, grounding };
}

/**
 * Flatten Gemini grounding metadata into the extension's evidence shape
 * ({ title, snippet, url }), so the card can show its sources.
 */
export function groundingEvidence(grounding, limit = 4) {
  if (!grounding) return [];
  const chunks = Array.isArray(grounding.groundingChunks) ? grounding.groundingChunks : [];
  const out = [];
  for (const chunk of chunks) {
    const web = chunk && chunk.web;
    if (!web || !web.uri) continue;
    // Only http(s) sources are ever forwarded to the card, which renders them as
    // links — this is the choke point that keeps a javascript:/data: URI out.
    if (!/^https?:\/\//i.test(web.uri)) continue;
    out.push({
      title: typeof web.title === 'string' ? web.title : web.uri,
      snippet: '',
      url: web.uri,
    });
    if (out.length >= limit) break;
  }
  return out;
}
