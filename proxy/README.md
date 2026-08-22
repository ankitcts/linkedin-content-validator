# Authenticity Notes — hosted backend proxy

Serverless backend (Vercel functions) so the Chrome extension works **with no
user API key**. It holds the provider keys server-side, rate-limits per IP, and
caches by content hash so identical post text is only scored once.

## Endpoints

| Method + path         | Body       | Returns |
| --------------------- | ---------- | ------- |
| `POST /api/detect`      | `{ text }` | `{ score, signals }` — Stage-2 AI-generation detection, or `{ unavailable, reason }` |
| `POST /api/credibility` | `{ text }` | `{ verdict, confidence, claims, summary, evidence }` — Stage-3 claim analysis, or `{ unavailable, reason }` |
| `GET  /api/health`      | –          | readiness per feature, budget usage, and warnings (no secrets) |

CORS is scoped to browser-extension origins (`chrome-extension://`,
`moz-extension://`) automatically; add web origins via `ALLOWED_ORIGINS`.

## Deploy (free tier, ~10 minutes)

1. Deploy this directory to Vercel — **Framework preset "Other", root directory
   `proxy`**.
2. Get a free key at <https://aistudio.google.com/apikey>.
3. In **Project → Settings → Environment Variables**, add `GEMINI_API_KEY`.
   Everything else is optional; see [`.env.example`](./.env.example).
4. *(Strongly recommended)* Create a free Upstash Redis database and add
   `KV_REST_API_URL` + `KV_REST_API_TOKEN`. Without it, the cache **and the
   daily spend caps** are per-instance and reset on every cold start — meaning
   the free-tier guard rails are not actually enforced.
5. **Redeploy** so the new env vars take effect. Vercel does not apply env var
   changes to an existing deployment.
6. Verify:

```bash
curl https://<your-deployment>/api/health
```

You want `"ready": true` and `"warnings": []`. Any warning names the exact
problem — an unkeyed backend is the difference between working AI detection and
every card silently falling back to the local Stage-1 heuristic.

The extension defaults to this backend (`DEFAULT_BACKEND_URL` in
`src/service-worker/backend.js`); users can override it with their own **https**
deployment in the options page.

## Staying inside a free tier

Per-IP rate limits alone cannot cap total spend — any number of IPs can each sit
under their own limit. So there are two independent guards:

| Guard | Variable | Default | Scope |
| --- | --- | --- | --- |
| Per-IP rate limit | `RATE_LIMIT_DETECT` / `RATE_LIMIT_CREDIBILITY` | 60 / 15 per min | one client |
| **Global daily budget** | `DAILY_BUDGET_DETECT` / `DAILY_BUDGET_CREDIBILITY` | 1000 / 200 per UTC day | whole deployment |

The daily budget is consumed **only on a cache miss**, so popular posts are
effectively free. It deliberately fails **closed**: if the store is unreachable
we cannot know what's left, and quietly overrunning a quota is worse than the
extension degrading to its local heuristic for a while.

Cost is further bounded per call: every upstream fetch has a timeout, output
tokens are capped, and the cheap detection path runs with reasoning disabled
(`thinkingBudget: 0`). Current usage is visible in `/api/health` under `budget`.

## Providers

**Credibility** uses **Gemini 2.5 Flash** with built-in **Google Search
grounding** — one key (`GEMINI_API_KEY`) powers fact-checking against live
sources, and the grounding chunks become the card's evidence list.

**Detection** picks the first configured provider: `PANGRAM_API_KEY` →
`HF_TOKEN` → `GEMINI_API_KEY` (heuristic estimate). So the backend is functional
with only the Gemini key; add an HF token for a purpose-built open detector, or
Pangram for best accuracy.

### AI-detection alternatives to Pangram

All are drop-in REST APIs — add a branch in `lib/detect.js` and its key:

| Provider          | Notes |
| ----------------- | ----- |
| **Hugging Face** (built in) | Open RoBERTa/DeBERTa detector; imperfect on short marketing copy. Free accounts get a small monthly inference credit, not unlimited use — verify current terms before relying on it at volume. |
| **GPTZero**       | Highest-accuracy commercial API; sentence-level scores; ~$179/mo dev tier. |
| **Originality.ai**| Content-team focused; AI + plagiarism; ~$12.95/mo entry, metered API. |
| **Sapling**       | Sentence-level + overall score; generous free tier; Pro ~$25/mo. |
| **Winston AI**    | Developer-friendly API + dashboard, credit-based. |
| **Copyleaks**     | AI detection + plagiarism; SDKs; enterprise-oriented. |
| **Self-hosted**   | Run a RoBERTa/DeBERTa detector on Workers AI / a GPU box — no per-call cost, full control, you own accuracy + upkeep. |

## Cache + rate limiting

Backed by **Upstash Redis** (or Vercel KV) when `KV_REST_API_URL` /
`KV_REST_API_TOKEN` are set — shared across instances. Without them it falls back
to a per-instance in-memory store (correct, but resets on cold starts). Set the
KV vars for production.
