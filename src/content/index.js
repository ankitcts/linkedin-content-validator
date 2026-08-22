// Content-script entry point. Loaded last, after constants/selectors/detector/
// card have populated the shared `LCV` namespace. See PROJECT_CONTEXT.md §4.
//
// Responsibilities:
//   - MutationObserver on the feed to catch newly-rendered posts
//   - IntersectionObserver (+200px margin) to trigger scoring as posts enter view
//   - find post text via LCV.SELECTORS.postText (stable data-testid hook), run
//     LCV.detect() for the Stage-1 card
//   - inject the card via LCV.renderCard() as a block sibling under the post text
//   - request a Stage-2 deep check from the service worker and upgrade the card
globalThis.LCV = globalThis.LCV || {};

(function initContentScript() {
  const LCV = globalThis.LCV;

  // Guard against double-injection (e.g. SPA navigations re-running the script).
  if (LCV.__initialized) return;
  LCV.__initialized = true;

  // Diagnostics are opt-in: a shipped extension must not add noise to every
  // LinkedIn page. Enable with `localStorage.setItem('LCV_DEBUG', '1')` (or the
  // storage flag) and reload — the heartbeat then confirms the script loaded.
  let debug = false;
  try {
    debug = localStorage.getItem('LCV_DEBUG') === '1';
  } catch {
    // localStorage can be blocked; debug simply stays off.
  }
  const log = (...args) => {
    if (debug) console.info('[LCV]', ...args);
  };
  log('Authenticity Notes: content script active');

  const SELECTORS = LCV.SELECTORS;
  const MIN_WORDS = LCV.MIN_WORDS || 40;

  // User settings mirrored from chrome.storage.sync (written by popup/options).
  // sensitivity 45 == the "possibly AI-assisted" threshold: the detector is
  // deliberately conservative (most AI-styled posts score ~45-55), so a higher
  // default would gate nearly every post and surface no cards.
  const DEFAULTS = { enabled: true, scanMode: 'auto', sensitivity: 45, theme: 'auto' };
  const settings = { ...DEFAULTS };

  // Theme: 'auto' follows the OS/browser; 'light'/'dark' are explicit. The card's
  // theme toggle flips to an explicit value; the popup can set any of the three.
  function prefersDark() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch {
      return false;
    }
  }
  function resolveTheme() {
    if (settings.theme === 'light' || settings.theme === 'dark') return settings.theme;
    return prefersDark() ? 'dark' : 'light';
  }
  function applyThemeToAll(theme) {
    document.querySelectorAll('[data-lcv-card]').forEach((h) => {
      if (typeof h.lcvSetTheme === 'function') h.lcvSetTheme(theme);
    });
  }

  // Posts we've registered with the IntersectionObserver, and posts we've
  // already fully handled (scored + possibly carded). WeakSets so detached DOM
  // nodes are garbage-collected without leaking.
  const observed = new WeakSet();
  const handled = new WeakSet();

  // Settings load asynchronously, but IntersectionObserver callbacks can fire
  // first — so gate scoring on this promise. Without it, a user who has DISABLED
  // the extension still gets the first screenful of posts carded.
  const settingsReady = chrome.storage.sync
    .get(DEFAULTS)
    .then((stored) => {
      Object.assign(settings, stored);
      applyThemeToAll(resolveTheme());
    })
    .catch(() => {
      // Storage unavailable; the built-in defaults already apply.
    });

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        const target = entry.target;
        settingsReady.then(() => {
          if (settings.enabled && settings.scanMode === 'auto') processPost(target);
        });
      }
    },
    { rootMargin: '200px' },
  );

  // Collapse horizontal whitespace but PRESERVE line breaks, so the detector's
  // paragraph/emoji-line signals can see the post's structure. (Runs of blank
  // lines are capped.)
  function normalize(text) {
    return (text || '')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function wordCount(text) {
    return text ? text.split(/\s+/).filter(Boolean).length : 0;
  }

  // Gates, scores, injects the Stage-1 card, and kicks off Stage-2 for one post.
  // `textEl` is the post's body text element (SELECTORS.postText).
  function processPost(textEl) {
    if (!textEl || handled.has(textEl)) return;
    handled.add(textEl);

    // innerText reflects rendered line breaks (<br>, block boundaries), which
    // textContent drops; fall back to textContent where innerText is unavailable.
    const raw = textEl.innerText || textEl.textContent || '';
    const text = normalize(raw);
    if (wordCount(text) < MIN_WORDS) return;

    let result;
    try {
      result = LCV.detect(text);
    } catch {
      return;
    }
    if (!result) return;

    // The options "sensitivity threshold" gates which posts surface a card;
    // low-scoring (likely human) posts stay uncluttered and skip the paid
    // Stage-2 round-trip.
    if (Number(result.score) < settings.sensitivity) return;

    // Anchor the card after the text's block-level ancestor (LinkedIn wraps the
    // body in a <p>), so it lands as a block sibling under the post text.
    const anchor = textEl.closest(SELECTORS.anchorBlock) || textEl;
    if (!anchor || !anchor.isConnected) return;

    const host = LCV.renderCard(result, { state: 'preliminary', theme: resolveTheme() });
    anchor.insertAdjacentElement('afterend', host);
    log('card injected — score', result.score);

    // On-demand Stage-3 credibility check when the user clicks "Check facts".
    host.addEventListener('lcv-factcheck', () => requestCredibility(text, host));
    // Theme toggle in the card header — flip to an explicit theme, persist, and
    // apply to every card on the page.
    host.addEventListener('lcv-theme-toggle', () => {
      const next = resolveTheme() === 'dark' ? 'light' : 'dark';
      settings.theme = next;
      applyThemeToAll(next);
      try {
        chrome.storage.sync.set({ theme: next });
      } catch {
        // Extension context invalidated; the in-page theme still updated.
      }
    });

    // Paint the flagged passages inside the post itself (best-effort).
    try {
      highlightSpans(textEl, result.spans);
    } catch {
      // Highlighting must never break the card or the feed.
    }

    requestDeepCheck(text, host, result);
  }

  // Stage-2: ask the service worker for a deep check and settle the card.
  //   - real provider result  -> repaint as 'verified' with the provider verdict
  //   - no provider / failure  -> keep the Stage-1 heuristic, settle as 'local'
  // Crucially we do NOT overwrite the informative Stage-1 verdict with the
  // service worker's neutral placeholder when no provider is configured.
  function requestDeepCheck(text, host, localResult) {
    const settleLocal = () => {
      if (typeof host.lcvUpdate === 'function') host.lcvUpdate(localResult, { state: 'local' });
    };
    try {
      chrome.runtime.sendMessage({ type: 'deep-check', text }, (response) => {
        if (chrome.runtime.lastError || !response || response.unavailable) {
          settleLocal();
          return;
        }
        if (typeof host.lcvUpdate === 'function') {
          host.lcvUpdate(response, { state: 'verified' });
        }
      });
    } catch {
      // Extension context invalidated; keep the preliminary card.
    }
  }

  // Stage-3: on-demand credibility / claim analysis (LLM + web evidence).
  function requestCredibility(text, host) {
    if (typeof host.lcvRenderCredibility !== 'function') return;
    host.lcvRenderCredibility('loading');
    try {
      chrome.runtime.sendMessage({ type: 'credibility-check', text }, (response) => {
        if (chrome.runtime.lastError || !response || response.unavailable) {
          host.lcvRenderCredibility('error', response || {});
          return;
        }
        host.lcvRenderCredibility('done', response);
      });
    } catch {
      host.lcvRenderCredibility('error', {});
    }
  }

  // --- In-post passage highlighting ---------------------------------------
  // Paints the detector's flagged passages using the CSS Custom Highlight API,
  // which styles text ranges WITHOUT mutating the DOM — so LinkedIn's own
  // markup/React is untouched and a feed re-render can't leave orphaned wrapper
  // nodes behind. No-ops silently where the API is unavailable.
  const HIGHLIGHT_NAME = 'lcv-ai-flag';
  let highlight = null;

  // Ranges added to the Highlight registry are held by it indefinitely, and each
  // one pins the text node it covers. On an infinite feed that is an unbounded
  // leak: scroll long enough and the registry holds thousands of Ranges over DOM
  // LinkedIn has already discarded. We keep an insertion-ordered list and evict
  // oldest-first, plus drop any Range whose node has since detached.
  const activeRanges = [];
  const MAX_ACTIVE_RANGES = 500;
  // One post can't monopolise the budget by repeating a flagged phrase.
  const MAX_RANGES_PER_POST = 40;

  function trimHighlights(hl) {
    // Cheap first pass: discard Ranges whose container left the document.
    for (let i = activeRanges.length - 1; i >= 0; i--) {
      const range = activeRanges[i];
      const node = range.startContainer;
      if (!node || !node.isConnected) {
        hl.delete(range);
        activeRanges.splice(i, 1);
      }
    }
    // Still over budget: evict oldest-first.
    while (activeRanges.length > MAX_ACTIVE_RANGES) {
      hl.delete(activeRanges.shift());
    }
  }

  function highlightSupported() {
    return (
      typeof CSS !== 'undefined' &&
      !!CSS.highlights &&
      typeof Highlight !== 'undefined' &&
      typeof document.createRange === 'function' &&
      typeof document.createTreeWalker === 'function'
    );
  }

  // Lazily create the shared Highlight registry entry and inject the page-level
  // style for its ::highlight() pseudo (once).
  function ensureHighlight() {
    if (highlight) return highlight;
    highlight = new Highlight();
    CSS.highlights.set(HIGHLIGHT_NAME, highlight);
    const style = document.createElement('style');
    style.id = 'lcv-highlight-style';
    style.textContent =
      `::highlight(${HIGHLIGHT_NAME}){background-color:rgba(230,168,0,0.28);` +
      `text-decoration:underline dotted rgba(180,120,0,0.9);}`;
    (document.head || document.documentElement).append(style);
    return highlight;
  }

  // Adds a Range over every occurrence of each flagged passage within `root`.
  function highlightSpans(root, spans) {
    if (!root || !Array.isArray(spans) || !spans.length || !highlightSupported()) return;
    const needles = spans
      .map((span) => span && span.text)
      .filter((text) => typeof text === 'string' && text.length >= 3);
    if (!needles.length) return;

    const hl = ensureHighlight();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let added = 0;
    outer: for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const hay = node.nodeValue;
      if (!hay) continue;
      for (const needle of needles) {
        let idx = hay.indexOf(needle);
        while (idx !== -1) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + needle.length);
          hl.add(range);
          activeRanges.push(range);
          if (++added >= MAX_RANGES_PER_POST) break outer;
          idx = hay.indexOf(needle, idx + needle.length);
        }
      }
    }
    if (added) trimHighlights(hl);
  }

  // Registers any not-yet-observed post text elements with the
  // IntersectionObserver (each is one textual feed post).
  function registerPosts(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll(SELECTORS.postText).forEach((textEl) => {
      if (observed.has(textEl)) return;
      observed.add(textEl);
      io.observe(textEl);
    });
  }

  // On-demand mode / popup "Scan now": score every currently-rendered post
  // regardless of viewport or scan mode.
  function scanNow() {
    document.querySelectorAll(SELECTORS.postText).forEach((textEl) => processPost(textEl));
  }

  // Debounced MutationObserver: LinkedIn injects posts continuously as the feed
  // renders and paginates. Coalesce bursts into one registration pass per frame,
  // and scan only the subtrees that were actually added — a full-document
  // querySelectorAll on every animation frame is real scroll jank on a long feed.
  let scheduled = false;
  let pendingRoots = [];
  let lastFullScan = 0;
  const FULL_SCAN_INTERVAL_MS = 2000;

  function scheduleRegister(records) {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1) pendingRoots.push(node);
      }
    }
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const roots = pendingRoots;
      pendingRoots = [];
      for (const root of roots) {
        if (root.isConnected) registerPosts(root);
      }
      // Safety net for posts that appear without a matching addedNodes record
      // (in-place re-render, attribute-driven reveal). Rate-limited, so it costs
      // one document scan every couple of seconds rather than one per frame.
      const now = Date.now();
      if (now - lastFullScan > FULL_SCAN_INTERVAL_MS) {
        lastFullScan = now;
        registerPosts(document);
      }
    });
  }

  const mo = new MutationObserver(scheduleRegister);
  mo.observe(document.documentElement, { childList: true, subtree: true });

  // Popup triggers an on-demand scan of the active tab via a runtime message.
  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === 'lcv-scan') scanNow();
  });

  // Keep settings live so toggling enable/mode/sensitivity/theme in the popup or
  // options page takes effect without a page reload.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [key, change] of Object.entries(changes)) {
      if (key in settings) settings[key] = change.newValue;
    }
    if ('theme' in changes) applyThemeToAll(resolveTheme());
  });

  // Follow the OS theme when in 'auto'.
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      if (settings.theme === 'auto') applyThemeToAll(resolveTheme());
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystemThemeChange);
    else if (mq.addListener) mq.addListener(onSystemThemeChange);
  } catch {
    // matchMedia unavailable; explicit theme still works.
  }

  // Catch posts already in the DOM at load (script runs at document_idle).
  registerPosts(document);
})();
