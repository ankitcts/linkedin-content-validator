# Chrome Web Store submission package

Everything needed for the listing, in the order the dashboard asks for it.
Preflight (`npm run preflight`) enforces the technical half; this file carries
the half that lives in the dashboard rather than the repo.

## 0. Before you start

| Item | Status | Owner |
|---|---|---|
| Developer account ($5 one-time, non-refundable) | **todo** | you |
| Icons 16/32/48/128 in `src/assets/icons/` | **todo** — preflight blocks the build until these exist | you — see `src/assets/icons/README.md` |
| Backend keyed with a provider (see `proxy/README.md`) | **todo** | you |
| Screenshots (≥1, 1280×800) | **todo** — see [`SCREENSHOT_PLAN.md`](./SCREENSHOT_PLAN.md) | you |
| `PRIVACY.md` factual corrections | **todo — blocks submission** (see §3.7) | you |
| Privacy policy URL | ready → link below | — |
| Packaged zip | `npm run package` | automated on tag |

Privacy policy URL to paste into the dashboard:

```
https://github.com/ankitcts/linkedin-content-validator/blob/main/PRIVACY.md
```

## 1. Store listing fields

**Name** (**75** char max — not 45; currently **31**)

```
Authenticity Notes for LinkedIn
```

The limit changed in **February 2024** from 45 (English only) to a universal
**75** characters for `manifest.name`
([PSA](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/mpDvFpT0KJM/m/WWFFQZFyAAAJ),
[docs](https://developer.chrome.com/docs/extensions/reference/manifest/name)).
Staying under ~45 is still good practice — longer names truncate in store search
results and in the extensions UI — but 45 is no longer the hard limit.

> **Note:** `scripts/preflight.mjs` still enforces the old 45-char ceiling. It
> passes today (31 chars), but it would wrongly block a legitimate 46–75 char
> name. Harmless for now; fix before you ever rename.

This must match `manifest.name` — it does (31 chars, identical string).
`manifest.name` is what Chrome shows in the toolbar and on `chrome://extensions`.
I could not find an official page giving the dashboard "Title" field a limit
separate from `manifest.name`; assume they are the same field.

**Short description** (132 char max, currently **111**)

```
Community Notes-style AI-generation context cards under LinkedIn posts — with the evidence behind each verdict.
```

**Category:** ⚠️ **Pick from the dashboard dropdown — do not copy an old name.**
Google restructured the taxonomy from 11 categories to 17, grouped under
*Productivity*, *Lifestyle* and *Make Chrome Yours*
([announcement](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/YS-HD7Ta3EQ)).
"Social & Communication" is the **old** name. The closest current fits are
**Social Networking** (Lifestyle group) or **Communication**. The dashboard's
own dropdown is authoritative — I could not verify the full 17-item list from an
official page, only that the old name is gone.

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
No account. No tracking. No analytics. No advertising. The extension reads the
visible text of LinkedIn posts and sends it to our backend for analysis with no
user ID, account or cookie attached. Turn off the cloud backend and leave the
optional token blank, and Stage 1 runs entirely on your device with no network
requests at all. Full policy:
https://github.com/ankitcts/linkedin-content-validator/blob/main/PRIVACY.md

Open source: https://github.com/ankitcts/linkedin-content-validator
```

> **Why that wording changed:** the previous draft said the extension "reads only
> the visible text of LinkedIn **feed** posts" and can be "switched to fully
> offline local-only analysis **in one click**". Neither is accurate against the
> code — the content script is injected on every `www.linkedin.com` page, and
> "Disable cloud backend" only stops *our* backend; with a Hugging Face token set
> it reroutes traffic to Hugging Face and Wikipedia instead of stopping it. A
> listing that overstates privacy is a Listing Requirements violation
> ([policy](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements/))
> and the same two claims still need correcting in `PRIVACY.md`.

**Detailed description length:** Google documents **no** character limit for
this field — the widely-cited "16,000" figure has no official source. Watch the
dashboard's own counter. What *is* enforced is content: a blank description is an
automatic rejection, repeating a keyword more than 5 times is keyword spam, and
unattributed user testimonials are prohibited
([Listing Requirements](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements/)).

## 2. Graphic assets (you produce these)

| Asset | Size | Required | Notes |
|---|---|---|---|
| Store icon | 128×128 PNG | **yes** | Draw the artwork at **96×96** and leave **16px of transparent padding on every side**. With no alpha channel, Google frames it with rounded corners. |
| Screenshot | 1280×800 (preferred) or 640×400 | **yes** — 1 min, 5 max | Square corners, **no padding — full bleed**. Don't mix the two sizes in one listing. Must not be blurry, distorted or pixelated, and must show real functionality. |
| Small promo tile | 440×280 PNG/JPEG | strongly recommended | Not a hard blocker, but *"extensions that don't have a small promotional image will be shown after extensions that do."* Avoid text; must read at half size. |
| Marquee promo tile | 1400×560 PNG/JPEG | **skip it** | This existed mainly to chase the "Featured" badge, which Google is **sunsetting** — self-nominations closed 20 Aug 2026. Not worth producing now. |

Sources: [images spec](https://developer.chrome.com/docs/webstore/images),
[listing tab](https://developer.chrome.com/docs/webstore/cws-dashboard-listing),
[Aug 2026 store changes](https://developer.chrome.com/blog/cws-review-updates-2026).
Only the **icon and screenshots** are rejection-worthy if missing
([Listing Requirements](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements/)).

*Unverified:* Google never states the permitted **file format for screenshots**
(PNG/JPEG is documented only for promo tiles), never states the aspect-ratio rule
in words, and has no published rule about text or borders inside screenshots.
Use PNG and you are safe.

Screenshots are **required** — the listing cannot be submitted with zero. Use
1280×800 for all of them and do not mix sizes within one listing.

The full shot list — what must be in frame, what state the extension has to be
in, what must NOT appear, and which shots need a keyed backend — is in
[`SCREENSHOT_PLAN.md`](./SCREENSHOT_PLAN.md). Summary, in priority order:

1. A card under a LinkedIn post, verdict chip + confidence bar visible. *(no backend needed)*
2. The "Why?" section expanded, showing the signal list — this is the differentiator. *(no backend needed)*
3. In-post passage highlighting. *(no backend needed)*
4. The "Check facts" result with claims marked supported/unverified/disputed. **(requires a keyed backend — do not fake it)**
5. The popup and settings page. *(no backend needed)*

Shoot these from a **throwaway LinkedIn account posting your own text**, in a
clean Chrome profile. No real third-party names, headlines or profile photos may
appear in any frame — that is both a store-review risk and a privacy problem of
exactly the kind this extension claims to mitigate.

## 3. Privacy practices tab

This is where most first submissions get rejected. Your answers here must be
**consistent with `PRIVACY.md` and with what the code actually does** —
inconsistency between the three is itself a Listing Requirements violation.
Nothing can be published or updated until this tab is complete
([user-data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)).

### 3.1 Single purpose description

The 2026 policy update raised the bar: collected data must now be **"strictly
necessary"** to the disclosed single purpose
([Jul 2026 update](https://developer.chrome.com/blog/cws-policy-updates-2026),
enforced from 1 Aug 2026). So the single-purpose statement has to explicitly
cover *sending post text off-device for model analysis* — otherwise the
transmission is out of scope and non-compliant by construction.

```
Authenticity Notes analyses the text of posts on linkedin.com and displays an
AI-generation likelihood score, together with the specific writing signals that
produced it, in a context card beneath each post — so readers can judge whether
a post was machine-written. To produce that score the extension sends the post's
plain text to its own backend for analysis by an AI-text-detection model, and,
only when the reader explicitly clicks "Check facts", for claim-level
credibility analysis. It does nothing else.
```

### 3.2 Permission justifications

The dashboard renders **one justification field per permission declared in the
manifest** — *"If there are permissions listed here that you don't require,
remove them from your manifest and upload a new version before continuing"*
([docs](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)).

| Permission | Justification |
|---|---|
| `storage` | Stores the user's own settings (sensitivity threshold, scan mode, theme, enabled state) and a local, device-only cache of analysis results keyed by a SHA-256 hash of the post text, so the same post is not re-analysed and the backend is not called twice for identical text. No browsing history and no post content is stored beyond that cache. |
| `https://www.linkedin.com/*` | The extension's entire function is to add context cards to LinkedIn posts. The content script reads the post body text and injects the card on this site only, and is never injected on any other site. |
| `https://linkedin-content-validator.vercel.app/*` | The extension's own open-source backend (source in `proxy/` in the public repository), which performs the AI-generation check server-side so users are not required to obtain or paste an API key. It receives only the post's plain text — no user identifier, account, or cookie. |
| `optional_host_permissions: ["https://*/*"]` | **See the dedicated wording in §3.3 — do not use a one-line answer here.** |

### 3.3 The `https://*/*` optional host permission — read this before submitting

**Honest assessment: this will draw reviewer attention, and the previous
one-line justification was not adequate for a manual review.**

What is in your favour:

- The pattern is **officially sanctioned for exactly this use case**. Chrome's
  own [permissions docs](https://developer.chrome.com/docs/extensions/reference/api/permissions)
  state developers *"can include `https://*/*` in `optional_host_permissions` to
  specify any origin at request time"*, and the
  [declare-permissions guide](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions)
  uses `https://*/*` in `optional_host_permissions` as its own worked example.
- Google actively encourages optional permissions: *"Consider using optional
  permissions wherever the functionality of your extension permits."*
- It produces **no install-time warning**. Nothing is granted until the user
  types a URL into Settings and accepts Chrome's own prompt.
- The code backs the story up: `src/options/options.js` calls
  `chrome.permissions.request()` inside a change handler with **only the single
  origin the user just typed** — not the wildcard.

What is against you:

- Least-privilege is applied to optional declarations too. Google's
  violation-remediation guidance for minimum-permissions ("Purple Potassium")
  says to remove unused entries from *"`permissions`, `optional_permissions`,
  and `host_permissions`"* — optional is named explicitly
  ([troubleshooting](https://developer.chrome.com/docs/webstore/troubleshooting)).
- The [review process page](https://developer.chrome.com/docs/webstore/review-process)
  names *"Host permissions patterns like `*://*/*`, `https://*/*`, and
  `<all_urls>`"* as giving *"extensive access to the user's web activity"*, and
  lists *"dangerous permission requests"* among the signals that cause closer
  examination. It does **not** carve out optional permissions from that sentence.
- You are also a new extension, probably from a new developer account. Expect to
  hit two or three of the slow-review triggers at once.

**Paste this as the justification:**

```
This is declared so that a user who does not want to use our hosted backend can
point the extension at their own self-hosted deployment of it. Because that URL
is chosen by the user and cannot be known in advance, Chrome requires a broad
optional pattern to be declared in order for a narrow runtime request to be
possible at all.

Nothing is granted by this declaration. It produces no install-time warning and
the default configuration never touches it. Access is requested only from the
extension's own Settings page, inside a user-gesture handler, and only for the
single specific origin the user has just typed in (see requestOrigins() and the
backendUrl change handler in src/options/options.js in the public repository) —
the wildcard itself is never requested. Two further fixed origins,
https://router.huggingface.co/* and https://en.wikipedia.org/*, are requested
the same way if and only if the user supplies their own Hugging Face token to
run analysis without our backend. Non-HTTPS URLs are rejected before any
permission is requested.
```

**Optional hardening if a reviewer pushes back:** declare
`https://router.huggingface.co/*` and `https://en.wikipedia.org/*` explicitly in
`optional_host_permissions` alongside the wildcard. It does not narrow the
wildcard, but it demonstrates that the only non-user-supplied origins are known
and enumerated.

### 3.4 Remote code — this field was missing from this checklist entirely

The dashboard asks whether the extension executes remote code, and *"extensions
that call remote code and do not declare and justify it using the field shown
above **will be rejected**"*
([docs](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)).

**Answer: "No, I am not using remote code."**

That is correct here. Remote code means JS or WASM **executed** by the browser
from outside the package. Fetching JSON *data* is explicitly not remote code
([MV3 requirements](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements)).
This extension sends text to its backend and receives a `{ score, signals }` JSON
object which it renders — it never evaluates anything it receives. Keep it that
way: the moment the backend returns something the extension interprets as logic,
this answer changes and review gets substantially slower.

### 3.5 Data usage disclosures

The nine categories, with Google's own definitions:

| Category | Tick? | Reasoning |
|---|---|---|
| **Website content** — *"text, images, sounds, videos, or hyperlinks"* | **YES** | The post's plain text is read and transmitted. |
| **Personally identifiable information** — *"name, address, email address, age, or identification number"* | **⚠️ read below** | |
| Health information | no | Not read. |
| Financial and payment information | no | Not read. |
| Authentication information | no | The optional HF token is the user's own credential, stored locally and never transmitted anywhere except to Hugging Face as the user's own auth header. |
| Personal communications — *"emails, texts, or chat messages"* | no | DMs are never read; only post bodies. |
| Location | no | Not read. Note the backend does see the request IP, as any HTTPS server does, and uses it only as a 60-second rate-limit counter. |
| **Web history** — *"The list of web pages a user has visited… page title and time of visit"* | no | No URLs, titles or visit times are collected or transmitted. |
| **User activity** — *"network monitoring, clicks, mouse position, scroll, or keystroke logging"* | no | Scroll position triggers analysis locally via IntersectionObserver but is never recorded or transmitted. |

> **⚠️ The PII call is a genuine judgement call, and the old "no" was too
> confident.** LinkedIn post text routinely contains people's names, company
> names and contact details, and this extension transmits post text verbatim to
> a backend and on to an LLM provider. The extension does not *target* PII, but
> it does not filter it either — so PII is transmitted incidentally whenever a
> post contains it.
>
> Under the 2026 disclosure rules — all collection must be disclosed
> *"regardless of whether the data is closely related to the extension's single
> purpose"* ([Jul 2026 update](https://developer.chrome.com/blog/cws-policy-updates-2026))
> — the defensible answer is to **tick "Personally identifiable information"**
> and explain that it is incidental to the post text rather than sought. Ticking
> it costs a line on the listing; not ticking it and being caught is a
> misrepresentation finding, and you get **only one appeal per violation**
> ([Jan 2025 update](https://developer.chrome.com/blog/cws-policy-updates-2025)).
> If you decide to answer "no", write down why before you submit, because you may
> have to defend it once and only once.

### 3.6 Certification checkboxes

All three are true for this extension. Google renders them publicly as
*"This developer declares that your data is…"*:

- [x] *"Not being sold to third parties, outside of the approved use cases"*
- [x] *"Not being used or transferred for purposes that are unrelated to the item's core functionality"*
- [x] *"Not being used or transferred to determine creditworthiness or for lending purposes"*

(The dashboard phrases these in the first person, "I certify that…"; the
semantics match the [Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use).)

### 3.7 Privacy policy URL — mandatory here

*"If your Product handles any user data, then you must post an accurate and up
to date privacy policy"*, disclosing *"All parties the user data will be shared
with"*
([policy](https://developer.chrome.com/docs/webstore/program-policies/privacy)).
Required even for data that never leaves the device — so there is no argument
for omitting it here.

**Before you paste the URL, `PRIVACY.md` needs correcting.** It currently
misdescribes the code in several places (scope of what is read, what "disable
cloud backend" actually stops, and the list of third parties that receive data —
Wikipedia is not named). Since the policy must name *all* parties data is shared
with, and Chrome's own
[AI guidance](https://developer.chrome.com/docs/extensions/ai) says to *"update
your privacy policy to include what information is shared"*, fix those before
submitting rather than after a rejection.

## 4. Submit

```bash
npm run preflight     # must pass clean
npm run package       # produces dist/linkedin-content-validator-<version>.zip
```

Upload the zip, fill in the fields above, submit. Extensions that read page
content on a named site and transmit it off-device are reviewed by hand, so
budget days rather than hours. If rejected, the notice names the exact policy —
fix and resubmit. **Every upload must carry a version strictly greater than the
one currently in the dashboard**; the tag-driven release flow does not enforce
that on its own (see the warning below), so check it before you upload.

> ### ⚠️ Never upload an `-rc` build to the store item
>
> `scripts/version.mjs` maps `v1.2.0-rc.1` to the manifest version `1.2.0.1`.
> Chrome compares versions component-wise and **treats a missing component as
> zero**, so `1.2.0` is compared as `1.2.0.0` — which means `1.2.0.1` is
> **NEWER** than `1.2.0`, not older.
> ([Chrome docs](https://developer.chrome.com/docs/extensions/reference/manifest/version):
> "A missing integer is equal to zero.")
>
> Consequence: if you upload the `1.2.0-rc.1` zip to the store item, you can
> never upload the final `1.2.0` afterwards — the dashboard will reject it as
> not-newer, and the RC will have permanently blocked its own release.
>
> RC zips are for local/unpacked testing and the GitHub Release only. Upload
> **final tags only** (`v1.2.0` → `1.2.0`). If you have already uploaded an RC,
> your only route forward is to bump the core version (ship `v1.2.1`).

### How long review actually takes

**Google publishes no numeric SLA.** The only official figures live on the
[review process page](https://developer.chrome.com/docs/webstore/review-process),
which Google last updated in **December 2021**: *"For most extensions, review is
completed within a few days, but it can take up to a few weeks"*, and you may
contact developer support if it exceeds **three weeks**. The August 2026 store
update ([post](https://developer.chrome.com/blog/cws-review-updates-2026)) says
only that Google is working to restore timelines to standard levels after a
submission-volume surge — no targets, no percentages. Treat any specific "X day"
figure you read elsewhere as invented.

Plan for the slow end. The documented triggers for closer examination are: new
developer account, new extension, **dangerous/broad permission requests**,
significant code changes, remote-code declarations, and hard-to-review code.
This submission hits at least three. Ship the code unminified — it already is,
which genuinely helps here.

One useful recent addition: **automated checks now run as soon as you upload a
package to your draft**, so install failures surface before formal review begins.

### Other 2025–2026 rules worth knowing before you submit

- **One appeal per violation.** *"Once a verdict has been determined, developers
  won't be able to re-appeal"*
  ([Jan 2025 update](https://developer.chrome.com/blog/cws-policy-updates-2025)).
  If you are rejected, do not fire off a quick reply — prepare the appeal
  properly, because you get exactly one.
- **Two published extensions per account by default** (themes exempt), as of the
  Aug 2026 changes. More can be requested in the dashboard, usually granted
  immediately. Not a constraint for one extension, but worth knowing.
- **You must proactively tell users if your data handling changes** after
  install — changing LLM provider, adding telemetry, or changing retention now
  requires an in-product notice, not just a quiet `PRIVACY.md` edit
  ([Jul 2026 update](https://developer.chrome.com/blog/cws-policy-updates-2026)).
- **Deferred publishing expires after 30 days** from review completion; after
  that you must resubmit.
- Context for expectations: roughly **17% of extensions created in the past year
  use AI**. This is a crowded, closely-scrutinised category right now.

## 5. Post-launch

- Watch the review status and user reviews in the dashboard.
- `GET /api/health` on the backend confirms which providers are live.
- LinkedIn ships DOM changes regularly; if cards stop appearing, the fix is
  almost always confined to `src/content/selectors.js`.
