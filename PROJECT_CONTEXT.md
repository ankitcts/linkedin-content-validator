# Authenticity Notes for LinkedIn — Project Context

> Session context file. Commit this at repo root so any collaborator (or AI assistant)
> can pick up the project with full context.

**Status:** Feature-complete; hardened for release · Last updated: 2026-08-19

---

## 1. Problem Statement

LinkedIn is flooded with AI-generated posts presented as authentic personal insight
(404 Media / Pangram data: ~41% of longform LinkedIn content is likely fully
AI-generated). Readers have no fast, in-feed way to challenge an author's implicit
claim of authenticity.

**Goal:** A Chrome extension that embeds a Community Notes-style context card
directly below each LinkedIn post, showing an AI-generation verdict with visible
evidence — instantly, as the user scrolls.

## 2. Key Product Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Form factor | Chrome extension (Manifest V3) on linkedin.com | Meets users where the content is |
| UI pattern | Community Notes-style card embedded below post body | Borrowed credibility; reads as "context," not accusation; scrolls natively with the post |
| NOT a floating overlay | Rejected | Fights LinkedIn scroll containers; feels like adware |
| Responsiveness | Two-stage pipeline (see §4) | Existing tools (incl. Pangram) feel slow — every post waits on a server round-trip |
| Tone | Evidence, not verdict | "94% confidence + highlighted signals" is more persuasive and legally safer than "FAKE" |
| Verdict labels | Likely human-written / Possibly AI-assisted / Likely AI-generated | Probabilistic framing; detectors can be wrong |

## 3. Feasibility & Competitive Findings (researched 2026-07)

- **Technical feasibility: HIGH.** Multiple solo devs have shipped similar extensions.
- **Detection feasibility: MEDIUM.** Best-in-class is Pangram (independently validated
  by UChicago/UMaryland for lowest false-positive rate; API $0.05/1,000 words).
  Free competitors use local heuristics with much weaker accuracy.
- **Market: crowded but barbell-shaped.** One strong player (Pangram) + several free
  hobbyist extensions (LinkedIn AI Post Detector, LinkedLens, Gnesio, etc.).
  Differentiators available to us: **responsiveness** (instant in-feed cards) and
  **evidence-first UX** (sentence-level "why" signals).
- **Legal/policy: MEDIUM, manageable.** DOM-reading extensions are a tolerated gray
  zone (all competitors operate this way). Reputational risk mitigated by
  probabilistic framing and the always-visible disclaimer in the card.
- **Future white space (not in MVP):** author-level reputation scoring
  ("this account's last 50 posts are 90% AI") — cacheable, defensible, B2B-monetizable
  (recruiters, sales). Also: pre-publish self-check for creators.

## 4. Architecture

**Two-stage detection pipeline (the core differentiator):**

1. **Stage 1 — Instant local verdict (<10ms).** `IntersectionObserver` fires when a
   post enters viewport (+200px margin). Local stylometric heuristics run in the
   content script and embed the card immediately. No network, no blank state.
2. **Stage 2 — Async deep check (1–2s).** Post text is sent to the service worker,
   which SHA-256-hashes it, checks `chrome.storage.local` cache, then calls a
   pluggable detection API. The embedded card upgrades in place
   (preliminary → verified). Viral posts hit cache → instant.

**Components:**

```
manifest.json    MV3 config; content scripts on linkedin.com
detector.js      Stage-1 local heuristic scorer (pluggable). Signals:
                 AI-phrase lexicon, em-dash density, sentence-length
                 uniformity (CV < 0.42), "it's not X, it's Y" pattern,
                 rule-of-three lists, emoji-bullet structure.
                 Returns { score: 0-100, signals: [{label, detail}] }.
                 Skips posts < 40 words (unreliable).
content.js       MutationObserver (feed changes) + IntersectionObserver
                 (viewport triggers). Extracts post text, injects card in
                 Shadow DOM (LinkedIn CSS can't break it), requests deep
                 check, updates card.
background.js    Service worker. PROVIDER config (enabled/url/headers),
                 SHA-256 content-hash caching, response mapping to
                 { score, signals }.
```

**Fragile points (by design, isolated):**
- `SELECTORS` object in `content/selectors.js` — fix in one place. As of 2026-07
  LinkedIn's feed uses HASHED, per-build CSS class names (e.g. `_205b22a0`), so
  the old semantic classes (`.feed-shared-update-v2`, `.update-components-text`)
  are gone. We now key off the stable `data-testid` hooks: post body text =
  `[data-testid="expandable-text-box"]` (also the per-post unit we observe), and
  anchor the card after its block-level `<p>` ancestor. If detection stops
  finding posts, re-inspect a post and update these here.

_Note: the `chrome-extension://invalid/ net::ERR_FAILED` spam in LinkedIn's
console is LinkedIn's OWN bundle (`static.licdn.com/aero-v1/…` → `window.fetch`),
not this extension — an extension-detection probe. Harmless; not ours to fix._

## 5. Card UI Spec (Community Notes style)

- Bordered card (#d6d9dc, 8px radius), white bg, LinkedIn system font stack
- Header: shield icon + "AI analysis added context to this post"
- Verdict chip (color-coded: green/amber/red) + confidence bar
- `<details>` expandable: "Why? N signal(s) detected" → evidence list
- Footer disclaimer (always visible): "This is a probabilistic signal, not
  proof. Detectors can be wrong."
- Inserted after post description wrapper, before reaction bar

## 6. Roadmap

- [x] MVP skeleton (4 files above)
- [x] Automated integration harness (jsdom) exercising the content pipeline +
      selectors against representative post markup (`test/integration-content.test.js`)
- [x] Validate selectors against the live feed — done 2026-07: LinkedIn moved to
      hashed class names; selectors reworked to the stable `data-testid` hooks and
      pinned by a real-markup integration test. (Loading unpacked in a logged-in
      browser for a final visual check is still worthwhile.)
- [x] Wire Stage-2 to a real detection model — done 2026-07: default provider is
      a free Hugging Face AI-text detector (`Hello-SimpleAI/chatgpt-detector-roberta`
      via the hf-inference router), keyed by a HF token set in the options page
      (stored in `chrome.storage.local`, never hardcoded). Response mapping is
      unit-tested; with no token the pipeline degrades to the local Stage-1
      heuristic. Pangram remains available in the provider registry as a paid
      alternative. (Live call not exercisable from the build sandbox — the proxy
      blocks huggingface.co — so verify in-browser with a real token.)
- [x] Sentence-level highlighting of flagged passages inside the post
      (CSS Custom Highlight API — paints Ranges without mutating LinkedIn's DOM;
      detector emits exact-cased `spans`, content script highlights them)
- [x] Options page: sensitivity threshold, provider key, on-demand vs auto mode
- [x] Stage-3: on-demand credibility / claim analysis (distinct from AI-detection).
      A "Check facts" button on the card runs: free web evidence (Wikipedia
      search, `search.js`) → pluggable LLM (`llm.js`, default a free HF instruct
      model via the OpenAI-compatible router, swappable to Claude/OpenAI) →
      structured credibility read with flagged claims (`credibility.js`). Framed
      as an assistive signal, never a hard "fake" verdict. Free LLM/search are
      limited (weak on recent/niche claims); the pipeline is built to upgrade.
- [x] Hosted backend so the extension works with NO user key — done 2026-07:
      `proxy/` is a Vercel serverless app with `POST /api/detect`,
      `POST /api/credibility`, and `GET /api/health`. Keys live in Vercel env
      vars (never shipped): **credibility uses Gemini 2.5 Flash with Google
      Search grounding**; **detection** picks the first configured provider —
      Pangram → Hugging Face → a Gemini heuristic estimate — so it's functional
      with just `GEMINI_API_KEY`. Per-IP rate limiting + content-hash cache
      (Upstash Redis when configured, else in-memory). The extension's default
      provider is now `hostedBackendProvider` (`providers.js`) and
      `analyzeCredibility` calls the backend first (`backend.js`), both resolving
      the URL from `DEFAULT_BACKEND_URL` / an options override; they degrade to
      the local Stage-1 heuristic (detection) or the BYO-HF-token path
      (credibility) when the backend is unreachable. Deploy: import `proxy/`
      to Vercel (Framework preset "Other", root dir `proxy`), add env vars,
      redeploy; see `proxy/README.md` (incl. detection alternatives to Pangram:
      GPTZero, Originality.ai, Sapling, Winston AI, Copyleaks, self-host).
- [x] Production hardening — done 2026-08:
      - **Release integrity.** `scripts/version.mjs` maps git tags to Chrome-legal
        manifest versions (`v1.2.0-rc.1` -> `1.2.0.1`); `scripts/package.mjs`
        stamps it into a *staged* copy so `src/` is never dirtied, then runs
        `scripts/preflight.mjs` against the staged build. Preflight blocks on
        missing/mis-sized icons, placeholder versions, over-broad host
        permissions, missing referenced files, and a missing privacy policy —
        so a submission-invalid artifact cannot be released.
      - **Cost + reliability (proxy).** Global per-UTC-day budget caps
        (`consumeBudget`, fails closed) on top of per-IP rate limits; timeouts on
        every upstream fetch; output-token caps and `thinkingBudget: 0` on the
        cheap detect path; Gemini key moved from the `?key=` query string to the
        `x-goog-api-key` header; `/api/health` now reports readiness per feature
        plus budget usage and explicit warnings.
      - **Extension correctness.** Stage-2 cache is namespaced (`lcv:v1:`),
        TTL'd (7d) and size-bounded with oldest-first eviction and quota-error
        recovery — it previously grew unbounded until `storage.local` writes
        began throwing. CSS Custom Highlight `Range`s are capped and pruned
        (they previously accumulated for the life of the tab). Scoring now waits
        on the settings load, so a *disabled* extension no longer cards the
        first screenful. MutationObserver scans only added subtrees instead of
        the whole document every frame.
      - **Security/privacy.** Custom backend URLs are https-validated in both the
        options page and the service worker; BYO-key hosts moved to
        `optional_host_permissions`, requested on opt-in; evidence URLs are
        scheme-filtered before becoming links (`noopener noreferrer`).
      - **Store collateral.** `PRIVACY.md`, `LICENSE` (MIT), and
        `docs/STORE_LISTING.md` (listing copy, permission justifications, data
        disclosures).
- [ ] **Extension icons** — 16/32/48/128 PNGs in `src/assets/icons/`.
      Manifest and packaging already reference them; `npm run preflight` is the
      gate. This is the last hard blocker for submission.
- [ ] **Key the production backend** — the live deployment currently reports
      `providers: {gemini:false, huggingface:false, pangram:false}`, so Stage-2
      and Stage-3 are unavailable for every user and all cards fall back to the
      Stage-1 heuristic. Add `GEMINI_API_KEY` (+ ideally `HF_TOKEN` and Upstash)
      in Vercel and redeploy; verify with `/api/health`.
- [ ] v2 candidates: author-level reputation aggregation; X/Substack support;
      better/paid detection provider; shared server-side KV cache

## 7. Constraints & Principles

- Never render an accusatory verdict; always probability + evidence + disclaimer
- Never hardcode API keys in the extension; keys live in options/storage
- Min 40 words before scoring; short posts get no card
- Cache by content hash; never re-bill the same text
- Privacy: local-first; Stage-2 (auto) and Stage-3 (on-demand) send post text to
  the hosted backend / provider — disclosed in `PRIVACY.md` and the listing
- Cost: the deployment must stay inside a free tier by construction, not by
  hope — per-IP limits cannot cap global spend, so the daily budget cap is the
  real guard and it fails closed
- Never ship an artifact that hasn't passed `npm run preflight`
