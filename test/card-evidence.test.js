// The credibility card renders model-supplied source URLs as clickable links.
// That is the only place in the extension where a remote string becomes an
// href, so the scheme filter and the link hygiene are worth pinning explicitly.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://www.linkedin.com/feed/',
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.URL = dom.window.URL;

// card.js is a classic content script: it attaches to the shared LCV global.
globalThis.LCV = {};
const load = (rel) => {
  const src = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
  dom.window.eval(src);
};
// constants first (card.js reads LCV.VERDICTS / THRESHOLDS), then the card.
dom.window.LCV = globalThis.LCV;
load('../src/content/constants.js');
load('../src/content/card.js');
const { renderCard } = dom.window.LCV;

let host;
beforeEach(() => {
  host = renderCard({ score: 70, signals: [] }, { state: 'local', theme: 'light' });
});

const sources = () => [...host.shadowRoot.querySelectorAll('.lcv-cred__source a')];

test('renders https sources as links under a "Sources checked" heading', () => {
  host.lcvRenderCredibility('done', {
    verdict: 'mixed',
    confidence: 60,
    claims: [],
    summary: 'Mixed evidence.',
    evidence: [
      { title: 'Reuters report', url: 'https://www.reuters.com/article/x' },
      { title: 'BBC News', url: 'https://www.bbc.co.uk/news/y' },
    ],
  });

  const links = sources();
  assert.equal(links.length, 2);
  assert.equal(links[0].textContent, 'Reuters report');
  assert.equal(links[0].href, 'https://www.reuters.com/article/x');
  assert.ok(host.shadowRoot.querySelector('.lcv-cred__sources-title'));
});

test('external links cannot hand the opened tab a handle on this page', () => {
  host.lcvRenderCredibility('done', {
    verdict: 'authentic',
    confidence: 90,
    claims: [],
    evidence: [{ title: 'Source', url: 'https://example.com/a' }],
  });
  const [link] = sources();
  assert.equal(link.target, '_blank');
  assert.ok(link.rel.includes('noopener'));
  assert.ok(link.rel.includes('noreferrer'));
});

test('non-http(s) URLs are dropped rather than rendered', () => {
  host.lcvRenderCredibility('done', {
    verdict: 'dicey',
    confidence: 30,
    claims: [],
    evidence: [
      { title: 'XSS', url: 'javascript:alert(1)' },
      { title: 'Data', url: 'data:text/html,<script>alert(1)</script>' },
      { title: 'File', url: 'file:///etc/passwd' },
      { title: 'Junk', url: 'not a url' },
      { title: 'Good', url: 'https://example.com/ok' },
    ],
  });
  const links = sources();
  assert.equal(links.length, 1, 'only the https source should survive');
  assert.equal(links[0].href, 'https://example.com/ok');
});

test('source titles are set as text, never parsed as markup', () => {
  host.lcvRenderCredibility('done', {
    verdict: 'mixed',
    confidence: 50,
    claims: [],
    evidence: [{ title: '<img src=x onerror=alert(1)>', url: 'https://example.com/a' }],
  });
  const [link] = sources();
  assert.equal(link.textContent, '<img src=x onerror=alert(1)>');
  assert.equal(link.querySelector('img'), null);
});

test('the sources list is capped', () => {
  host.lcvRenderCredibility('done', {
    verdict: 'mixed',
    confidence: 50,
    claims: [],
    evidence: Array.from({ length: 20 }, (_, i) => ({
      title: `S${i}`,
      url: `https://example.com/${i}`,
    })),
  });
  assert.ok(sources().length <= 6);
});

test('missing or empty evidence renders no sources section at all', () => {
  host.lcvRenderCredibility('done', { verdict: 'authentic', confidence: 80, claims: [] });
  assert.equal(sources().length, 0);
  assert.equal(host.shadowRoot.querySelector('.lcv-cred__sources-title'), null);
});

test('each failure reason maps to its own actionable message', () => {
  const cases = [
    ['daily-budget', /midnight UTC/i],
    ['quota', /quota/i],
    ['timeout', /too long/i],
    ['network', /connection/i],
    ['no-key', /isn’t configured/i],
    ['no-token', /Settings/i],
    ['http-429', /Too many requests/i],
  ];
  for (const [reason, pattern] of cases) {
    host.lcvRenderCredibility('error', { reason });
    const msg = host.shadowRoot.querySelector('.lcv-cred__msg').textContent;
    assert.match(msg, pattern, `reason "${reason}" produced: ${msg}`);
  }
});
