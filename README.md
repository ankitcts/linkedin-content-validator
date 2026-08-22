# Authenticity Notes for LinkedIn

A Chrome extension (Manifest V3) that embeds a Community Notes-style context card
directly below each LinkedIn post, showing a probabilistic AI-generation verdict
with visible, sentence-level evidence — instantly, as the user scrolls.

## Why

LinkedIn is increasingly flooded with AI-generated posts presented as authentic
personal insight. Readers have no fast, in-feed way to gauge an author's implicit
claim of authenticity. This extension adds that context — **as evidence, not an
accusation**: a confidence score plus the specific signals behind it, always paired
with a disclaimer that detectors can be wrong.

## How it works

A two-stage detection pipeline keeps the card instant while still allowing a deeper check:

1. **Stage 1 — instant local verdict (<10ms).** Local stylometric heuristics run in
   the content script the moment a post enters the viewport, and embed the card with
   no network round-trip.
2. **Stage 2 — async deep check (1–2s).** The post text is content-hashed, cached, and
   sent to a pluggable detection API. The embedded card upgrades in place
   (preliminary → verified).

Flagged passages are also highlighted inline within the post via the CSS Custom
Highlight API, which paints text ranges **without modifying LinkedIn's DOM** (so their
markup and React state are left untouched); it degrades to a no-op where unsupported.

See [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) for the full problem statement,
product decisions, architecture, UI spec, roadmap, and guiding principles.

## Development

Requires Node.js 20+ (see `.nvmrc`).

```bash
npm install        # install dev tooling (ESLint, Prettier, jsdom)
npm run lint       # lint with ESLint (flat config, browser + webextension globals)
npm run format     # auto-format with Prettier
npm test           # run tests (Node's built-in test runner)
npm run preflight  # check the build is Chrome Web Store-valid
npm run package    # stamp the version, preflight, and zip into dist/
```

Extension source lives in `src/` (loaded unpacked in Chrome during development).

### Testing

- **Unit tests** cover the Stage-1 detector signals, SHA-256 hashing, and the cache.
- **Integration test** (`test/integration-content.test.js`) loads the content scripts in
  manifest order into a `jsdom` LinkedIn-shaped fixture and drives the real
  `IntersectionObserver → detect → renderCard → inject` flow, asserting the card is
  injected (and upgraded via a mocked Stage-2), and that the `MIN_WORDS` and sensitivity
  gates work. This validates our own wiring and selectors against representative markup;
  it does **not** replace a manual check against the live, authenticated LinkedIn feed
  (which requires loading the unpacked extension in a logged-in Chrome).

### Project structure

```
src/
  manifest.json           MV3 config; wires content scripts, service worker, UI
  content/                Content scripts (classic, share the global `LCV` namespace)
    constants.js          Verdict labels, thresholds, MIN_WORDS
    selectors.js          LinkedIn DOM selectors (isolated fragile point)
    detector.js           Stage-1 local heuristic scorer -> { score, signals }
    card.js               Community Notes-style card (Shadow DOM; styles inlined)
    index.js              Entry: Mutation/Intersection observers, inject, Stage-2 request
  service-worker/         MV3 background (ESM module)
    index.js              Entry: Stage-2 deep-check + Stage-3 credibility handlers
    backend.js            Hosted-backend URL resolution (https-validated) + client
    providers.js          Pluggable detection-API config + response mapping
    credibility.js        Stage-3 pipeline (hosted first, BYO-key fallback)
    llm.js, search.js     BYO-key fallback: LLM provider + Wikipedia evidence
    cache.js              Content-hash cache (namespaced, TTL'd, size-bounded)
    hash.js               SHA-256 helper (Web Crypto)
  popup/                  Toolbar popup UI
  options/                Settings page (sensitivity, backend, keys, scan mode)
  assets/icons/           Extension icons — REQUIRED, see README there

proxy/                    Vercel serverless backend (holds provider keys)
  api/                    detect, credibility, health endpoints
  lib/                    providers, cache + rate limit + daily budget, CORS
scripts/version.mjs       Git tag -> Chrome manifest version mapping
scripts/preflight.mjs     Store-validity gate (icons, version, permissions, policy)
scripts/package.mjs       Stamps the version and zips a distributable archive
test/                     Tests (Node built-in runner)
docs/STORE_LISTING.md     Chrome Web Store submission package
```

See `PROJECT_CONTEXT.md` §4 for how these components interact.

## The hosted backend

`proxy/` is a Vercel serverless app that holds the detection provider keys, so
the published extension works with **no user API key**. It exposes
`POST /api/detect`, `POST /api/credibility`, and `GET /api/health`.

A single free Google AI Studio key (`GEMINI_API_KEY`) is enough to make both
features work. Adding a free Hugging Face token (`HF_TOKEN`) upgrades detection
to a purpose-built model. See [`proxy/README.md`](./proxy/README.md) for the
full setup, and `proxy/.env.example` for every variable.

Check any deployment's real state:

```bash
curl https://<your-deployment>/api/health
```

`ready: true` with an empty `warnings` array means the extension will work.
Anything in `warnings` names the exact misconfiguration — an unkeyed backend is
the difference between working AI detection and every card silently falling back
to the local heuristic.

### CI/CD

- **CI** (`.github/workflows/ci.yml`) runs lint, format check, tests, and the
  store preflight on every push to `main` and every pull request.
- **Release** (`.github/workflows/release.yml`) stamps the tag version into
  `manifest.json`, re-runs preflight against the staged build, packages a
  versioned `.zip`, and publishes a GitHub Release when a `v*` tag is pushed.

## Privacy

The extension reads only the visible text of LinkedIn feed posts, sends it with
no identifier attached, and can be switched to fully local analysis in one click.
See [`PRIVACY.md`](./PRIVACY.md).

## Status

Feature-complete and hardened for release. Remaining before Web Store
submission: extension icons (`src/assets/icons/`) and a keyed backend
deployment. `npm run preflight` reports exactly what is still missing.

## License

[MIT](./LICENSE)
