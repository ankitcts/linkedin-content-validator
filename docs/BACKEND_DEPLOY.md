# Backend deployment runbook

Operational guide for the Vercel backend in [`proxy/`](../proxy/README.md).

`proxy/README.md` covers **what the service is** — endpoints, provider chain,
the two spend guards, detector alternatives. This document covers **how to
operate it**: the exact dashboard clicks, which Vercel environment each secret
belongs in, how to verify a deploy, what the free tiers actually allow, and how
to roll back. Read the README first if you have not.

> **Why this matters.** The extension is designed to degrade quietly: if the
> backend has no keys, every card silently falls back to the local Stage-1
> heuristic and the "Check facts" button fails. Nothing crashes and nothing in
> the UI says "the backend is down" — so an unconfigured backend looks exactly
> like a working one from the outside. `/api/health` is the only thing that
> tells you the truth. Check it after every deploy.

---

## 0. Current state (verified 2026-08-22)

```console
$ curl -s https://linkedin-content-validator.vercel.app/api/health
{"ok":true,"service":"authenticity-notes-proxy",
 "providers":{"gemini":false,"huggingface":false,"pangram":false},
 "cache":"in-memory"}
```

Two things to read from that response:

1. **No provider keys are set.** Stage-2 detection and Stage-3 fact-checking are
   dead for every user of the published extension.
2. **It is running pre-PR-#10 code.** The response has no `ready`, `features`,
   `budget`, or `warnings` fields — those exist only in the hardened
   `api/health.js` on `feature/production-readiness`. So production currently
   has **no daily budget caps and no upstream timeouts**.

Fixing #1 without also shipping #2 would leave a keyed, uncapped backend exposed
to the public internet. **Ship the code first, then add the keys** (§4).

---

## 1. Confirm the Vercel project settings

Do this once, before anything else. In the Vercel dashboard, open the project
that serves `linkedin-content-validator.vercel.app` → **Settings → General**:

| Setting | Required value | Why |
| --- | --- | --- |
| **Root Directory** | `proxy` | The functions live in `proxy/api/`, and `proxy/vercel.json` (which sets `maxDuration`) is only read when it sits at the deployment root. If the root is the repo root, `api/` is not found and `maxDuration` is ignored. |
| **Framework Preset** | `Other` | There is no framework. A wrong preset makes Vercel look for a build step that does not exist. |
| **Production Branch** | `main` | Matches the repo default branch and the PR flow. |
| **Node.js Version** | 20.x or newer | `proxy/package.json` declares `"engines": { "node": ">=18" }`; the code uses `AbortSignal.timeout`, which needs Node 17.3+. |

**Region.** Leave the default (`iad1`, US East). The production deployment is
already serving from `iad1` — confirmed via the `x-vercel-id: cle1::iad1::…`
response header. This is the right choice: both upstreams (Google
`generativelanguage.googleapis.com` and Hugging Face's router) are US-hosted, so
`iad1` minimises the upstream round-trip, which is what dominates latency here.
The client is a browser extension distributed worldwide, but it is waiting on a
15–20 s AI call — a few tens of milliseconds of CDN distance is irrelevant.
On the Hobby plan you get one region anyway.

---

## 2. Deployment protection — check this or the extension breaks

**Settings → Deployment Protection.**

This is the single setting most likely to silently break every user. If
production is protected, Vercel returns a `302` to an auth page for every
request, the extension's `fetch` fails, and every card falls back to the local
heuristic — the exact same symptom as a missing API key.

| Setting | Effect on the extension |
| --- | --- |
| **Vercel Authentication: Standard Protection** | Safe. Preview deployments are protected; the production domain stays public. This is the default and what you want. |
| **Vercel Authentication: All Deployments** | **Breaks every user.** Do not use. |
| **Password Protection** on production | **Breaks every user.** Do not use. |

Verified on 2026-08-22: production answers `HTTP/2 200` to an unauthenticated
`curl`, so protection is **not** currently blocking production. Re-check after
any settings change.

A consequence worth knowing: **preview deployments are protected**, so you
cannot `curl` a preview URL to test it — it returns a `302` to
`vercel.com/sso-api`. To test a preview build, either open the URL in a browser
where you are logged into Vercel, or temporarily point the extension at it via
the options page (the URL must be `https`; see `sanitizeBackendUrl` in
`src/service-worker/backend.js:26`).

---

## 3. Get the API keys

### GEMINI_API_KEY (required — this is the one that matters)

1. Go to <https://aistudio.google.com/apikey>.
2. Sign in with a Google account.
3. **Create API key** → pick or create a Google Cloud project.
4. Copy the key. Treat it as a password: it goes into Vercel and nowhere else —
   never into the repo, never into the extension bundle.

This single key powers **both** endpoints: `/api/credibility` (Gemini 2.5 Flash
with Google Search grounding) and, as the last link in the provider chain,
`/api/detect` (an LLM heuristic estimate). It is the minimum viable setup.

### HF_TOKEN (optional — read §6 before adding it)

1. <https://huggingface.co/settings/tokens> → **Create new token**.
2. Type **Read** is sufficient.

This swaps `/api/detect` from the Gemini heuristic estimate to a purpose-built
RoBERTa classifier, which is more accurate for detection. **But it is not free
in the way `proxy/.env.example` claims** — see §6.

### Upstash Redis (strongly recommended — see §6 for why)

Easiest path is the Vercel Marketplace, which sets the variables for you:

1. Vercel dashboard → **Storage** → **Create Database** → **Upstash Redis**.
2. Pick the free plan and a region matching your function region (`us-east-1`).
3. **Connect to Project** → select this project → select **all three**
   environments.

Vercel injects `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically. If you
create the database directly at <https://console.upstash.com> instead, copy
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from the database's REST
API panel — `proxy/lib/store.js:9-10` accepts either name.

---

## 4. Add the environment variables

**Settings → Environment Variables → Add New.**

For each variable: paste the name, paste the value, tick the environments, Save.

| Variable | Production | Preview | Development | Notes |
| --- | :---: | :---: | :---: | --- |
| `GEMINI_API_KEY` | ✅ | ✅ | ⬜ | Required. |
| `HF_TOKEN` | ✅ | ✅ | ⬜ | Optional; read §6 first. |
| `KV_REST_API_URL` | ✅ | ✅ | ⬜ | Recommended. |
| `KV_REST_API_TOKEN` | ✅ | ✅ | ⬜ | Recommended. |
| `DAILY_BUDGET_DETECT` | ✅ | ✅ | ⬜ | See §6 for the value to use. |
| `DAILY_BUDGET_CREDIBILITY` | ✅ | ✅ | ⬜ | See §6. |

**Why Preview as well as Production:** every PR gets a preview deployment. If the
keys are Production-only, previews always report `ready: false`, so you can never
verify a change before it reaches production — you would be testing an
unconfigured build and then merging blind. The cost is real but bounded: preview
and production **share the same daily budget counters** if they share one Upstash
database, so preview traffic eats production's quota. That is the safer failure
(it caps total spend rather than doubling it), but it means a busy PR branch can
exhaust the day's budget. If that becomes a problem, give Preview a separate
Upstash database rather than removing the keys.

**Why not Development:** `Development` only applies to `vercel dev` on a
developer's laptop. Leave it unticked so a local checkout cannot spend the
production quota by accident. For local work, use `proxy/.env.example` → a
local, git-ignored `.env` with your own key.

> **Never** paste a key into `proxy/.env.example`, `proxy/README.md`, or any
> file in the repo. `proxy/.gitignore` covers `.env`, but the guard is habit,
> not tooling.

### The redeploy step everyone forgets

**Vercel does not apply environment variable changes to existing deployments.**
Env vars are baked in at build time. Saving a variable changes nothing that is
currently serving traffic — `/api/health` will keep reporting `gemini: false`
until you redeploy.

To apply them:

**Deployments** tab → the current production deployment → **⋯** menu →
**Redeploy** → **make sure "Use existing Build Cache" is UNCHECKED** → Redeploy.

Or from a terminal, if you have the CLI linked:

```bash
cd proxy && vercel --prod
```

---

## 5. Verify

```bash
curl -s https://linkedin-content-validator.vercel.app/api/health | python3 -m json.tool
```

Success looks like this — `ready: true` and an **empty** `warnings` array:

```json
{
  "ok": true,
  "service": "authenticity-notes-proxy",
  "ready": true,
  "features": { "detect": true, "credibility": true },
  "providers": { "gemini": true, "huggingface": true, "pangram": false },
  "cache": "upstash",
  "budget": {
    "detect": { "used": 0, "limit": 1000 },
    "credibility": { "used": 0, "limit": 200 }
  },
  "warnings": []
}
```

`warnings` is the whole point of the endpoint — each entry names one concrete
misconfiguration in plain language. Read them; do not just check `ok: true`,
which is `true` even on a completely unconfigured deployment.

Then exercise the real paths end to end. These cost one unit of daily budget
each:

```bash
# Stage-2 detection -> expect { "score": <0-100>, "signals": [...] }
curl -s -X POST https://linkedin-content-validator.vercel.app/api/detect \
  -H 'content-type: application/json' \
  -H 'origin: chrome-extension://test' \
  -d '{"text":"I am thrilled to announce that I am excited to share that our team crushed it this quarter. Here are 3 lessons I learned. Agree?"}'

# Stage-3 grounded fact-check -> expect verdict/claims/evidence. Slow (10-25s).
curl -s -X POST https://linkedin-content-validator.vercel.app/api/credibility \
  -H 'content-type: application/json' \
  -H 'origin: chrome-extension://test' \
  -d '{"text":"The Eiffel Tower was moved to Berlin in 2024."}'
```

Check the CORS headers the extension depends on:

```bash
curl -si -X OPTIONS https://linkedin-content-validator.vercel.app/api/detect \
  -H 'origin: chrome-extension://abcdefghijklmnopabcdefghijklmnop' \
  -H 'access-control-request-method: POST' | grep -i 'access-control\|HTTP/'
```

Expect `HTTP/2 204` and
`access-control-allow-origin: chrome-extension://abcdefghijklmnopabcdefghijklmnop`.

Finally, confirm the extension itself: load it unpacked, open a LinkedIn feed,
and check that cards show a Stage-2 score rather than only the local heuristic.

### Reading a failure

If `/api/detect` returns `{"unavailable": true, "reason": "..."}`, the `reason`
tells you which layer failed:

| `reason` | Meaning | Fix |
| --- | --- | --- |
| `no-provider` | No detection key is set, or every configured provider failed. | Set `GEMINI_API_KEY`; redeploy. |
| `no-key` | `GEMINI_API_KEY` missing (credibility only). | Set it; redeploy. |
| `daily-budget` | Global daily cap hit. Resets at UTC midnight. | Expected under load. Raise the cap only if the provider quota allows (§6). |
| `quota` | Upstream returned HTTP 429 — the provider's own free-tier limit. | Wait, or lower the daily budgets so you stop hitting it. |
| `timeout` | Upstream did not answer inside the timeout. | Usually transient. If persistent, see the timeout finding in §8. |
| `truncated` | The model hit `maxOutputTokens` before emitting text. | Raise `maxOutputTokens` in `proxy/lib/gemini.js`. |
| `parse` | The model returned something that was not the expected JSON. | Usually transient. |
| `http-<code>` | Upstream error. `403` normally means a bad or restricted API key. | Check the key in AI Studio. |

---

## 6. Free-tier limits and what the budget defaults mean

The two `DAILY_BUDGET_*` variables are global per-UTC-day ceilings, consumed only
on a cache miss (`proxy/lib/store.js:104`). They exist because per-IP rate limits
cannot cap total spend — any number of IPs can each sit under their own limit.

### Gemini (Google AI Studio)

**Google Search grounding — verified.** The official pricing page states that on
the Free Tier, Grounding with Google Search is *"Free of charge, up to 500 RPD
(limit shared with Flash-Lite RPD)"*, and on the paid tier *"1,500 RPD (free,
limit shared with Flash-Lite RPD), then $35 / 1,000 grounded prompts"*.
Source: <https://ai.google.dev/gemini-api/docs/pricing>.

Only `/api/credibility` uses grounding, so the default
`DAILY_BUDGET_CREDIBILITY=200` sits comfortably inside the 500 RPD free
allowance. That default is well chosen — keep it.

**Model requests per day — NOT verified.** Google's rate-limits page no longer
publishes per-model free-tier numbers; it says limits *"depend on a variety of
factors (such as your usage tier)"* and directs you to your own dashboard
(<https://ai.google.dev/gemini-api/docs/rate-limits>). Third-party trackers
disagree with each other — I saw 250, 500, and 1,500 RPD quoted for
`gemini-2.5-flash` in the same search. **I am not going to invent a number.**

Read your actual limit here: <https://aistudio.google.com/rate-limit>

**Why this matters more than it looks.** With `GEMINI_API_KEY` only — the setup
`proxy/README.md` recommends as the minimum — *both* endpoints call Gemini, but
they have *separate* budget counters. The combined worst case is:

```
DAILY_BUDGET_DETECT (1000) + DAILY_BUDGET_CREDIBILITY (200) = 1200 Gemini requests/day
```

There is no shared Gemini ceiling. If your free-tier RPD is 250 or 500 — two of
the three figures in circulation — the defaults let the backend blow straight
through it, and users get `reason: "quota"` for the rest of the day.

**Recommended starting values for a Gemini-only free-tier deployment:**

```
DAILY_BUDGET_DETECT=200
DAILY_BUDGET_CREDIBILITY=100
```

Look up your real RPD in AI Studio, watch `budget` in `/api/health` for a few
days, and raise them once you know the true ceiling and your actual traffic.
Starting low costs you a graceful fallback to the local heuristic; starting high
costs you a hard quota wall — and, if billing is ever enabled on the project, a
bill.

### Hugging Face

**Verified, and it contradicts our own docs.** HF's official pricing page states
that free (non-PRO) users get **$0.10 per month** of Inference Providers credits,
"subject to change", after which continued use **requires purchasing credits**.
PRO users get $2.00/month. `hf-inference` bills per request as
*compute time × hardware price*.
Source: <https://huggingface.co/docs/inference-providers/pricing>.

So `proxy/.env.example:24` ("HF is FREE") and the `proxy/README.md:81` provider
table ("no per-call cost") are **out of date**. HF is *cheap*, not free, and
`DAILY_BUDGET_DETECT=1000` (≈30,000 requests/month) is far beyond what $0.10 of
CPU inference buys.

This is not dangerous — when the credits run out, HF returns an error,
`hfDetect` returns `null` (`proxy/lib/detect.js:42`), and the chain falls through
to the Gemini estimate. Detection quality drops; nothing breaks. But do not add
`HF_TOKEN` expecting a free unlimited detector. If you add it, keep
`DAILY_BUDGET_DETECT` low and watch <https://huggingface.co/settings/billing>.

### Upstash Redis

Free tier is command-count based and generous relative to this workload — each
request costs roughly 2–4 Redis commands. Check current limits at
<https://upstash.com/pricing>; I did not verify the specific number.

**Upstash is not really optional.** Without it, `store.js` falls back to a
per-instance in-memory `Map`. Every serverless instance then keeps its *own*
budget counter, so with N warm instances the real ceiling is **N × your limit**,
and every cold start resets it to zero. The daily cap — the entire mechanism
keeping you inside the free tier — silently stops being a cap. `/api/health`
warns about exactly this. Treat `cache: "in-memory"` in production as a bug.

### Vercel

Hobby plan, non-commercial use only. Note that a Chrome Web Store listing —
especially a paid or monetised one — may put this over Vercel's commercial-use
line; check <https://vercel.com/docs/limits/fair-use-guidelines> before the store
listing goes live.

---

## 7. Rollback

The extension degrades gracefully, so a broken backend is a **degraded**
extension, not a broken one: cards fall back to the local Stage-1 heuristic and
"Check facts" reports unavailable. That buys you time — you are not in a
site-down incident. Roll back deliberately rather than in a panic.

### A deploy broke production

Vercel keeps every previous deployment. **Deployments** tab → find the last
known-good production deployment → **⋯** → **Promote to Production**. This is
instant and does not rebuild, so it cannot fail the way a fresh deploy can.
Confirm with `curl .../api/health`.

Then fix forward on a branch — do not leave production pinned to an old
deployment, because the next push to `main` will silently replace it.

### A bad environment variable

Promoting an older deployment does **not** revert environment variables — they
are read at build time from the project's current settings, so a redeploy of an
old build still picks up the current values. Fix the variable in Settings, then
redeploy.

### The keys are correct but you are burning quota

Fastest brake, no code change: set `DAILY_BUDGET_DETECT=0` and
`DAILY_BUDGET_CREDIBILITY=0`… **do not do this** — `store.js:105` treats `<= 0`
as *"cap disabled"*, which is the opposite of what you want. To shed load, set
them to `1` and redeploy. To stop all spend, delete `GEMINI_API_KEY` and
redeploy; every card falls back to the local heuristic.

### Emergency: revoke a leaked key

1. AI Studio → delete the key. HF → revoke the token. This takes effect
   immediately, everywhere, and does not need a deploy.
2. Create a replacement, update it in Vercel, redeploy.
3. Check Google Cloud billing for the project for unexpected usage.

---

## 8. Known issues to fix before this scales

Found while reviewing `proxy/` and reproduced locally. None of them block the
initial keyed deploy; all of them will bite under real traffic.

1. **Daily budget is consumed even when the request fails.** Both handlers call
   `consumeBudget` *before* the provider runs (`proxy/api/detect.js:35`,
   `proxy/api/credibility.js:35`) and never refund it on failure. A provider
   outage therefore burns the day's budget on requests that returned nothing —
   turning a transient upstream blip into a full-day outage. Reproduced: with no
   keys configured, a request that returns `{"unavailable":true,
   "reason":"no-provider"}` still increments the counter.

2. **The detect provider timeouts stack past `maxDuration`.** `runDetect` tries
   providers in sequence, each with its own timeout. With the recommended
   `HF_TOKEN` + `GEMINI_API_KEY` setup that is 15 s + 20 s = 35 s, against
   `maxDuration: 30` in `proxy/vercel.json:5` — so a slow-upstream request is
   killed by the platform instead of returning a clean `unavailable`. Measured
   with scaled-down timeouts: the chain is exactly additive. The extension gives
   up at 12 s anyway (`src/service-worker/backend.js:16`).

3. **Cache keys ignore the provider and model.** `det:${sha256(text)}`
   (`proxy/api/detect.js:25`) has no model component, with a 24 h TTL — so adding
   `HF_TOKEN` or changing `HF_DETECT_MODEL` leaves up to a day of stale scores
   from the old detector. The extension-side cache was deliberately made
   model-aware in commit `e2ea6d2`; the server-side cache was not.

4. **Rate-limit keys can lose their TTL.** `store.js:73-74` issues `INCR` and
   `EXPIRE` as two separate round trips. If the second fails, the key never
   expires and that IP is rate-limited permanently.

See the accompanying review notes for the full list.

---

## Quick reference

```bash
# Is the backend actually working?
curl -s https://linkedin-content-validator.vercel.app/api/health | python3 -m json.tool

# What is it doing right now?  (Vercel dashboard -> Logs, or:)
vercel logs https://linkedin-content-validator.vercel.app
```

| Symptom | Most likely cause |
| --- | --- |
| All cards show only the local heuristic | No `GEMINI_API_KEY`, or env vars saved without a redeploy |
| Everything 302s to `vercel.com/sso-api` | Deployment Protection is on for production (§2) |
| `"cache": "in-memory"` | Upstash vars missing — budgets are not enforced (§6) |
| `reason: "daily-budget"` | Working as designed; resets at UTC midnight |
| `reason: "quota"` | Provider free tier exhausted — lower the daily budgets (§6) |
| Worked yesterday, dead today | Check budget usage and the AI Studio quota dashboard |
