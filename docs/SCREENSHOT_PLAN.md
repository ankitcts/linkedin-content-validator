# Screenshot plan — Chrome Web Store listing

Concrete shot list for the store listing. Someone with Chrome, a LinkedIn
account and this repo should be able to follow it top-to-bottom and end up with
files ready to upload.

## Store constraints

| Constraint | Value |
|---|---|
| Dimensions | **1280×800** (use this) or 640×400 — no other sizes |
| Format | 24-bit PNG (no alpha) or JPEG |
| Count | 1 minimum, **5 maximum** |
| Aspect ratio | Fixed 8:5 — the dashboard will not accept an off-size image |

Produce all five at 1280×800. Do not mix 1280×800 and 640×400 in one listing —
the gallery scales them inconsistently.

**Filename convention:** `store/screenshots/01-verdict.png` … `05-settings.png`.
`store/` is gitignored-adjacent housekeeping; keep the originals somewhere you
can re-export from, because a LinkedIn redesign will eventually force a reshoot.

---

## Prerequisites (do these once, before any shot)

1. **Use a clean Chrome profile.** `chrome://settings` → add a new profile named
   e.g. "store-shots". This keeps your real bookmarks, avatar, email address and
   extension row out of frame. Sign into LinkedIn there with the test account
   below.
2. **Use a throwaway/secondary LinkedIn account**, not your main one. Every shot
   below is of *your own* post, authored by that account.
3. **Load the extension unpacked** from `src/` (`chrome://extensions` → Developer
   mode → Load unpacked). Do not use a packaged build — you want to be able to
   tweak `sensitivity` between shots.
4. **Set the window to exactly 1280×800 content area.** Easiest reliable method:
   open DevTools → toggle device toolbar (⌘⇧M) → "Responsive" → type `1280` ×
   `800` → set DPR to 1 → device toolbar menu (⋮) → **Capture screenshot**.
   That writes a pixel-exact 1280×800 PNG with no OS chrome, no URL bar and no
   tab strip. Prefer this over an OS screenshot + crop.
   - If you want the browser frame visible for one "hero" shot, take an OS
     screenshot instead and crop to exactly 1280×800 — but hide the bookmarks
     bar (⌘⇧B) and use a blank new-tab-free window first.
5. **Pick one theme and stay in it.** Light for shots 1–4; shot 5 may show dark
   if you want to advertise the theme toggle. Set it in the popup, not the OS,
   so it is deterministic.
6. **Zoom must be 100%** (⌘0). A zoomed page produces soft text at 1280px.

---

## The seed post (drives shots 1–3)

Post this from the test account, as a normal text post, then screenshot it in
your own feed. It is written to trip several Stage-1 detector signals at once so
the card renders a high-confidence verdict *and* a rich "Why?" list, without
needing any backend.

> In today's fast-paced world, most teams are still doing this wrong — and it's
> costing them more than they realise.
>
> Here's what I've learned after a decade in the trenches: it's not about working
> harder, it's about working smarter. Leadership isn't a title, it's a practice.
>
> Three things that moved the needle for us:
>
> 🚀 We leveraged a robust, cutting-edge framework to unlock the power of our data.
> 💡 We fostered a holistic culture that empowered every single contributor.
> 📈 We delivered seamless, game-changing outcomes that resonate with customers.
>
> At the end of the day, the key takeaway is simple: clarity, consistency, and
> courage. That's a testament to what a team can do when it embarks on a journey
> of genuine transformation.
>
> What's the one thing that moved the needle for your team? 👇
>
> #Leadership #Growth #Innovation

Why this text: it is over the `MIN_WORDS = 40` gate, and it hits the AI-phrase
lexicon, `"it's not X, it's Y"`, rule-of-three, emoji-bullet structure, hashtag
cluster, em-dash use and one-line-paragraph "broetry" — so the "Why?" panel is
full rather than showing one lonely signal.

**Verify before shooting:** the card should appear automatically under the post.
If it does not, lower **Sensitivity threshold** in Settings until it does
(default is 45; the post above should score comfortably above it). Do not
screenshot a card that required sensitivity 0 — that misrepresents the default
experience.

---

## Shot 1 — The card in the feed (the hero shot)

**Priority: highest. This is the tile most people judge the extension by.**

- **On screen:** the seed post with the Authenticity Notes card rendered directly
  beneath it. Card header visible: verdict chip ("Likely AI-generated"), the
  confidence bar, and the state label. The `Why? N signals detected` summary row
  visible but collapsed. The disclaimer line visible at the card's foot.
- **Extension state:** default install, automatic scanning on, cloud backend on.
- **Backend required?** **No** for a `Local` state chip. **Yes** if you want the
  chip to read **"Verified"** — that label only appears when Stage 2 returned a
  real provider result. See "Backend dependency" below.
- **Staging:** scroll so the post's author row is at the top of the viewport and
  the whole card fits without cropping. Leave a sliver of the next post visible
  at the bottom edge so it reads as "in a real feed" rather than a mock.
- **Avoid:** the left rail profile card (your name, photo, connection count) —
  scroll it out of frame or collapse the window width so LinkedIn drops the rail.
  Also avoid the top nav's messaging/notification badges.

## Shot 2 — "Why?" expanded, showing the evidence list

**Priority: highest after shot 1. This is the actual differentiator — a score
alone is a commodity; the signal list is not.**

- **On screen:** the same card with the `Why?` `<details>` expanded, showing the
  labelled signals with their details — e.g. "AI-phrase lexicon: 9 stock
  phrases: in today's fast-paced world, leverage, robust…", "Rule-of-three
  phrasing", `"It's not X, it's Y" construction`, "Emoji-bullet structure",
  "Uniform sentence length".
- **Extension state:** click the `Why?` row to expand. Nothing else changes.
- **Backend required?** **No.** Works today on Stage-1 heuristics alone.
- **Staging:** you may need to scroll the post partially out of frame so the full
  signal list fits in 800px. That is fine — enough of the post should remain for
  context (2–3 lines), with the expanded card taking the bulk of the frame.
- **Avoid:** truncating the signal list at the bottom edge mid-row. Either fit
  the whole list or cut cleanly after a complete row.

## Shot 3 — In-post passage highlighting

- **On screen:** the post body with the flagged passages painted in the amber
  highlight (dotted underline), so it is obvious *which words* triggered the
  verdict. The card should be at least partly visible below to connect the two.
- **Extension state:** default. Highlighting is automatic when the card renders.
- **Backend required?** **No.**
- **Requires:** a Chrome version supporting the CSS Custom Highlight API — it
  degrades to a silent no-op elsewhere, so confirm the highlight is actually
  painted before you shoot. If nothing is highlighted, you are on a build without
  it and this shot is not available.
- **Staging:** zoom the *page* is not an option (breaks 1280×800 fidelity), so
  instead pick a viewport scroll position where 4–6 highlighted phrases are
  visible at once. Highlight density is what sells this shot.

## Shot 4 — "Check facts" result with claim statuses

**Backend required? YES — this shot cannot be produced on local heuristics.**

- **On screen:** the fact-check section expanded under the card, showing the
  credibility verdict, and the claim list with each claim marked
  **supported** / **unverified** / **disputed**, plus the "Sources checked"
  links and the beta disclaimer.
- **Extension state:** click **"Check facts (beta)"** on the card and wait for
  the result to settle. Do not screenshot the loading state.
- **What has to be true first:**
  - The backend at `linkedin-content-validator.vercel.app` (or your own
    deployment set in Settings) is deployed **with `GEMINI_API_KEY` set**, and
    `GET /api/health` returns `ready: true` with an empty `warnings` array; **or**
  - the cloud backend is disabled in Settings and you have supplied a Hugging
    Face token, in which case the fallback path (Wikipedia evidence + HF LLM)
    produces the result instead. This path returns Wikipedia sources, which look
    weaker in a screenshot — prefer the keyed backend.
- **Use a different post for this one.** The seed post above has no checkable
  factual claims, so the claim list will be thin or empty. Author a second test
  post containing 2–3 concrete, verifiable, non-controversial claims (e.g. about
  a public company's founding year, a widely reported product launch date, a
  well-known statistic) so the panel renders a meaningful mix of statuses.
- **Avoid:** anything political, medical, or about a named living private
  person. A screenshot showing the extension adjudicating a real claim about a
  real person is both a review risk and a defamation-shaped risk. Keep the
  claims dull and factual.
- **Avoid:** a result where every claim is "unverified" — it makes the feature
  look broken. Re-run with a different post until you get a mix.

## Shot 5 — Popup and Settings (the control surface)

- **On screen:** either (a) the toolbar popup open over a dimmed LinkedIn feed,
  showing "Analyze posts as I scroll", the Theme segmented control and "Scan
  visible posts now"; or (b) the Settings page showing the Sensitivity slider,
  on-demand toggle, and the expanded "Advanced — backend & keys" section.
  If you only have one slot left, **(a) is the better shot** — it shows control
  without exposing the API-key fields.
- **Extension state:** default. If you shoot the Settings page, make sure the
  Hugging Face token field is **empty** — never screenshot a real token, even a
  masked one.
- **Backend required?** **No.**
- **Staging for (a):** popups are hard to capture with the DevTools device
  toolbar because they close on focus loss. Use an OS screenshot of a
  1280×800-sized window instead, or right-click the popup → Inspect to pin it
  open, then capture. Crop to exactly 1280×800.
- **Avoid:** the Chrome toolbar showing your other extensions, your profile
  avatar, or a bookmarks bar. This is the main reason for the clean profile in
  the prerequisites.

---

## Backend dependency, summarised

| Shot | Works today, no backend | Needs a keyed backend |
|---|---|---|
| 1 — card in feed | ✅ (chip reads **Local**) | only for the **Verified** chip |
| 2 — "Why?" signals | ✅ | — |
| 3 — passage highlighting | ✅ | — |
| 4 — Check facts / claims | ❌ | ✅ **required** |
| 5 — popup / settings | ✅ | — |

"Keyed backend" means `proxy/` deployed with at least `GEMINI_API_KEY` set;
`curl https://<deployment>/api/health` must return `ready: true`. Without it,
`/api/detect` and `/api/credibility` answer `{ unavailable: true }`, the card
settles to the Stage-1 local verdict, and "Check facts" shows an error state.

**If you must ship before the backend is keyed:** shots 1, 2, 3 and 5 are a
complete, honest listing. Do not fake shot 4 — a screenshot showing functionality
the installed extension does not perform is a Web Store policy violation
(misleading listing) as well as a bad look, and it is the kind of thing a
reviewer with the extension installed will notice.

---

## Things that must not appear in any screenshot

These are review risks, legal risks, or both. Check every frame against this
list before uploading.

- **Any real person's name, headline, or profile photo** other than the test
  account you control — including in the feed's left rail, the "who viewed your
  profile" panel, comment avatars, the messaging overlay, and the right-hand
  "add to your feed" suggestions. Scroll them out or narrow the window.
- **Your own identity**: browser profile avatar/email, LinkedIn account name in
  the top nav, bookmarks bar, open tabs with personal URLs.
- **Third-party company logos and trademarks** appearing incidentally in feed
  content (sponsored posts especially). Reload the feed until the frame is clean.
- **Any claim of affiliation with LinkedIn.** The screenshots inevitably show
  LinkedIn's UI, which is normal and permitted for a browser extension that
  operates on it — but nothing in the frame should imply endorsement, and the
  listing copy must not describe the extension as official, partnered, or
  approved. Do not overlay LinkedIn's logo onto a promo tile.
- **Real API keys or tokens**, even partially masked, and even in a password
  field.
- **Private or confidential content**: DMs, notification counts, InMail,
  recruiter tooling, anything from a private group.
- **Added marketing chrome that misrepresents the product**: arrows, callouts
  and captions are allowed and often help, but the underlying UI must be the
  real, unedited product. Do not composite a card onto a post it did not score.

## Final checks before upload

- [ ] Every file is exactly 1280×800, PNG, no alpha channel.
- [ ] All five (or fewer) are the same size — no mixing with 640×400.
- [ ] Text is crisp at 100% zoom, DPR 1 (no upscaled retina blur).
- [ ] Shot 1 is the first in the gallery order — it is the one shown largest.
- [ ] No item from the "must not appear" list above is in frame.
- [ ] Shot 4 is either genuine or omitted.
