# Chrome Web Store submission package

Everything needed for the listing, in the order the dashboard asks for it.
Preflight (`npm run preflight`) enforces the technical half; this file carries
the half that lives in the dashboard rather than the repo.

## 0. Before you start

| Item | Status | Owner |
|---|---|---|
| Developer account ($5 one-time, non-refundable) | **todo** | you |
| Icons 16/32/48/128 in `src/assets/icons/` | **todo** | you — see `src/assets/icons/README.md` |
| Backend keyed with a provider (see `proxy/README.md`) | **todo** | you |
| Privacy policy URL | ready → link below | — |
| Packaged zip | `npm run package` | automated on tag |

Privacy policy URL to paste into the dashboard:

```
https://github.com/ankitcts/linkedin-content-validator/blob/main/PRIVACY.md
```

## 1. Store listing fields

**Name** (45 char max, currently 33)

```
Authenticity Notes for LinkedIn
```

**Short description** (132 char max, currently 108)

```
Community Notes-style AI-generation context cards under LinkedIn posts — with the evidence behind each verdict.
```

**Category:** Social & Communication
**Language:** English

**Detailed description**

```
Authenticity Notes adds a Community Notes-style context card directly below
LinkedIn posts, showing how likely a post is to be AI-generated — and, crucially,
the specific signals behind that judgement.

WHY
LinkedIn is increasingly full of AI-generated posts presented as authentic
personal insight. Readers have no fast way to gauge that claim in the feed.
This extension adds context as evidence, never as an accusation.

HOW IT WORKS
• Instant local verdict. Stylometric heuristics run in your browser the moment a
  post scrolls into view — no network round-trip, no waiting, no blank state.
• Deeper check. The post text is scored by a detection model, and the card
  upgrades in place from "Preliminary" to "Verified".
• Check facts (beta). On demand only, the post's factual claims are assessed
  against live web sources, each marked supported, unverified, or disputed.

WHAT MAKES IT DIFFERENT
• Evidence-first. Every verdict expands into the exact signals that produced it —
  AI-phrase lexicon hits, sentence-length uniformity, "it's not X, it's Y"
  constructions, rule-of-three lists, engagement-bait structure.
• Passages are highlighted inside the post itself, without modifying LinkedIn's
  own page.
• Probabilistic framing throughout. Every card carries a visible disclaimer:
  this is a signal, not proof, and detectors can be wrong.

PRIVACY
No account. No tracking. No analytics. No advertising. The extension reads only
the visible text of LinkedIn feed posts, sends it with no identifier attached,
and can be switched to fully offline local-only analysis in one click. Full
policy: https://github.com/ankitcts/linkedin-content-validator/blob/main/PRIVACY.md

Open source: https://github.com/ankitcts/linkedin-content-validator
```

## 2. Graphic assets (you produce these)

| Asset | Size | Required |
|---|---|---|
| Store icon | 128×128 PNG | yes |
| Screenshot | 1280×800 or 640×400 PNG | yes — at least 1, up to 5 |
| Small promo tile | 440×280 PNG | optional |
| Marquee promo tile | 1400×560 PNG | optional |

Screenshot suggestions, in priority order:

1. A card under a real LinkedIn post, verdict chip + confidence bar visible.
2. The "Why?" section expanded, showing the signal list — this is the differentiator.
3. In-post passage highlighting.
4. The "Check facts" result with claims marked supported/unverified/disputed.
5. The popup and settings page.

## 3. Privacy practices tab

This is where most first submissions get rejected. Answer exactly:

**Single purpose description**

```
Displays an AI-generation likelihood score with supporting evidence beneath
posts in the LinkedIn feed, so readers can judge whether content was
machine-written.
```

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Stores the user's own settings (sensitivity threshold, scan mode, theme) and a local cache of analysis results keyed by content hash, so the same post is not re-analysed. |
| `https://www.linkedin.com/*` | The extension's entire function is to add context cards to posts in the LinkedIn feed. It reads post text and injects the card on this site only. |
| `https://linkedin-content-validator.vercel.app/*` | The extension's own open-source backend, which performs the AI-generation check so users are not required to supply an API key. |
| `optional_host_permissions` | Requested only if the user opts into a self-hosted backend or supplies their own provider token. Never requested by default. |

**Data usage disclosures — tick exactly these:**

- [x] **Website content** — "The visible text of LinkedIn feed posts is sent for AI-generation analysis."
- [ ] Personally identifiable information — **no**
- [ ] Health, financial, authentication, personal communications, location, web history, user activity — **no**

**Certification checkboxes — all three are true for this extension:**

- [x] Data is not sold to third parties
- [x] Data is not used for purposes unrelated to the single purpose
- [x] Data is not used to determine creditworthiness or for lending

## 4. Submit

```bash
npm run preflight     # must pass clean
npm run package       # produces dist/linkedin-content-validator-<version>.zip
```

Upload the zip, fill in the fields above, submit. Expect **1–7 days** for
review; extensions that read page content on a named site are usually reviewed
by hand. If rejected, the notice names the exact policy — fix and resubmit; the
version must be bumped for every re-upload, which the tag-driven release flow
handles automatically.

## 5. Post-launch

- Watch the review status and user reviews in the dashboard.
- `GET /api/health` on the backend confirms which providers are live.
- LinkedIn ships DOM changes regularly; if cards stop appearing, the fix is
  almost always confined to `src/content/selectors.js`.
