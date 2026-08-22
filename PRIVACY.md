# Privacy Policy — Authenticity Notes for LinkedIn

**Last updated:** 2026-08-22
**Extension:** Authenticity Notes for LinkedIn (Chrome, Manifest V3)
**Contact:** ankitcts@gmail.com

This policy describes exactly what the extension reads, what leaves your device,
who processes it, and how long it is kept. It is written to be verifiable: the
extension is open source, and every behaviour below corresponds to code you can
read at <https://github.com/ankitcts/linkedin-content-validator>.

---

## 1. What the extension reads

On `https://www.linkedin.com/*` only, the extension reads the **visible text of
LinkedIn posts** as they scroll into view — wherever LinkedIn renders a post
body, which includes the main feed, post permalinks, profile activity, company
pages and search results. That is the entire input to the analysis.

It does **not** read, collect, or transmit:

- your name, email, LinkedIn profile, connections, or account identifiers
- post authors' names or profile URLs
- the content of private messages, notifications, or job applications
- images, video, or attachments
- your browsing history or activity on any other website
- passwords, payment information, or health/financial data

The extension has no analytics, no telemetry, no advertising SDK, and no
third-party tracking of any kind.

## 2. What leaves your device

| Stage | What is sent | Where | When |
|---|---|---|---|
| **Stage 1 — local scoring** | Nothing. | Runs entirely in your browser. | Every post |
| **Stage 2 — AI-generation check** | The post's plain text (max 8,000 characters) | Our backend at `linkedin-content-validator.vercel.app` | Automatically, for posts that pass your sensitivity threshold |
| **Stage 3 — "Check facts"** | The post's plain text (max 8,000 characters) | Our backend, which queries Google Gemini with Search grounding | **Only** when you click "Check facts" |
| **Stage 3 fallback** *(only if you supply your own token)* | The post's plain text to Hugging Face; a search query of up to 200 characters derived from the post's own words to Wikipedia | Hugging Face and the Wikimedia Foundation — **not** our backend | Only when our backend is disabled or unreachable **and** you have entered a Hugging Face token |

Post text is sent **without** any identifier — no user ID, no account, no
cookie, no LinkedIn session data. We operate no user accounts, so requests are
not tied to an identity. As with any HTTPS request, the connection necessarily
carries your IP address; we use it solely as a short-lived rate-limiting
counter (see §4) and never store it alongside post text.

To stop **all** network transmission, tick **"Disable cloud backend"** in
Settings *and* leave the Hugging Face token field empty. Disabling the backend
alone stops all traffic to us — but if a token is present, "Check facts" then
falls back to contacting Hugging Face and Wikipedia directly instead (see the
table above). With the backend disabled and no token, nothing leaves your
device and Stage 1 continues to work fully offline.

## 3. Who processes the data, and why

Our backend is a thin, open-source relay (see `proxy/` in the repository). It
exists so the extension works without asking you for an API key. It forwards
post text to whichever detection provider is configured:

- **Google Gemini** (Google LLC) — AI-generation estimate and, for "Check facts",
  claim analysis with Google Search grounding.
  Google's terms: <https://ai.google.dev/gemini-api/terms>
- **Hugging Face** (Hugging Face, Inc.) — open-source AI-text detection model,
  when configured. <https://huggingface.co/privacy>

If — and only if — you disable our backend and supply your own Hugging Face
token, the "Check facts" fallback contacts two parties **directly from your
browser**, bypassing our backend entirely:

- **Hugging Face** (Hugging Face, Inc.) — receives the post text for claim
  analysis. <https://huggingface.co/privacy>
- **Wikimedia Foundation** — receives a search query of up to 200 characters
  built from the post's own words, used to gather reference snippets. It does
  not receive the full post.
  <https://foundation.wikimedia.org/wiki/Policy:Privacy_policy>

These providers process the post text to return a score. We do not authorise
them to use it for any other purpose. Note that post text you submit is public
content already published on LinkedIn.

## 4. What is stored, and for how long

**On your device** (`chrome.storage`), split deliberately across two areas:

- **`chrome.storage.sync`** — your preferences: sensitivity threshold, scan
  mode, theme, and whether analysis is enabled. If you have Chrome Sync turned
  on, Chrome roams these to your Google Account so they follow you between
  devices. They contain no post content and no credentials.
- **`chrome.storage.local`** — the backend URL, the optional API token if you
  supply one, and any model override. These are deliberately kept out of sync:
  a credential should not roam.
- a cache of analysis results, keyed by a SHA-256 hash of the post text, so the
  same post is never re-analysed. This cache expires automatically and is capped
  in size.

Clearing the extension's storage, or uninstalling it, removes all of this.

**On our backend:**

- A cache of analysis results keyed by the SHA-256 hash of the post text.
  Detection results expire after 24 hours; credibility results after 6 hours.
  The cache stores the score and the hash — the hash is one-way and the original
  text is not recoverable from it.
- Per-IP request counters used solely for rate limiting, held in a rolling
  60-second window. Separately, a global daily request counter is kept to stay
  within provider quotas; it counts requests only and is not tied to any IP.

We keep **no** server-side logs of post text, and no user accounts exist.

## 5. Your choices

- **Turn off automatic analysis:** click the toolbar icon and untick "Analyze
  posts as I scroll".
- **Stop all network requests:** Settings → Advanced → tick "Disable cloud
  backend" **and** clear the Hugging Face token field. Doing only the first
  redirects "Check facts" to Hugging Face and Wikipedia rather than stopping it.
- **Never trigger fact-checking:** simply don't click "Check facts". It is
  strictly on-demand.
- **Delete everything stored locally:** remove the extension, or clear its data
  from `chrome://extensions`.
- **Self-host:** deploy your own copy of `proxy/` and point the extension at it
  in Settings, so no data reaches our infrastructure at all.

## 6. Children

This extension is not directed at children under 13 and does not knowingly
process their data.

## 7. Security

Traffic to the backend uses HTTPS. Provider API keys are held server-side in
environment variables and are never shipped in the extension package. The
extension requests the narrowest host permissions it can: LinkedIn plus its own
backend, with anything else requested optionally and only after you opt in.

## 8. Changes

Material changes to this policy will be published in this file and reflected in
the extension's Chrome Web Store listing, with the "Last updated" date revised.

## 9. Contact

Questions or a data request: **ankitcts@gmail.com**, or open an issue at
<https://github.com/ankitcts/linkedin-content-validator/issues>.
