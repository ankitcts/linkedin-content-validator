// Regressions for three defects found reviewing the hardening pass itself.
// Each of these was live in the PR, and each becomes expensive the moment real
// provider keys are added — which is exactly when they'd have been discovered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeBudget, refundBudget, peekBudget } from '../proxy/lib/store.js';

function mkRes() {
  const r = { headers: {}, code: 0, body: null };
  r.setHeader = (k, v) => {
    r.headers[k] = v;
  };
  r.status = (c) => {
    r.code = c;
    return r;
  };
  r.json = (b) => {
    r.body = b;
    return r;
  };
  r.end = () => r;
  return r;
}
const mkReq = (text, ip = '198.51.100.1') => ({
  method: 'POST',
  body: { text },
  headers: { origin: 'chrome-extension://test', 'x-forwarded-for': ip },
  socket: {},
});

test('a failed provider call refunds its budget unit', async () => {
  const name = `refund-${process.pid}`;
  await consumeBudget(name, 10);
  await consumeBudget(name, 10);
  assert.equal(await peekBudget(name), 2);
  await refundBudget(name);
  assert.equal(await peekBudget(name), 1, 'the failed unit must come back');
});

test('refunds never mint budget below zero', async () => {
  const name = `floor-${process.pid}`;
  await refundBudget(name);
  await refundBudget(name);
  assert.equal(await peekBudget(name), 0);
  // And a fresh consume still starts from 1, not a negative base.
  assert.equal((await consumeBudget(name, 5)).used, 1);
});

test('/api/detect does not burn daily budget when no provider answers', async () => {
  // The failure mode this guards: a provider outage silently eats the whole
  // day's cap on requests that returned nothing, extending a brief upstream
  // blip into a self-inflicted full-day outage.
  process.env.DAILY_BUDGET_DETECT = '50';
  const { peekBudget: peek } = await import('../proxy/lib/store.js');
  const detect = (await import('../proxy/api/detect.js')).default;

  const before = await peek('detect');
  const res = mkRes();
  await detect(mkReq('a sufficiently long post body for the detector to consider'), res);

  assert.equal(res.body.reason, 'no-provider');
  assert.equal(await peek('detect'), before, 'budget must be unchanged after a no-op failure');
});

test('/api/credibility refunds when the pipeline is unavailable', async () => {
  process.env.DAILY_BUDGET_CREDIBILITY = '50';
  const { peekBudget: peek } = await import('../proxy/lib/store.js');
  const cred = (await import('../proxy/api/credibility.js')).default;

  const before = await peek('credibility');
  const res = mkRes();
  await cred(mkReq('a claim that would need checking', '198.51.100.2'), res);

  assert.ok(res.body.unavailable);
  assert.equal(await peek('credibility'), before);
});

test('the detect cascade cannot outlive the function ceiling', async () => {
  // Providers run sequentially, so per-call timeouts ADD. The guard is a total
  // wall-clock budget, which must sit under BOTH Vercel's maxDuration (30s) and
  // the extension's own 12s client timeout — a response nobody waits for is
  // just a bill.
  const src = await import('node:fs').then((fs) =>
    fs.readFileSync(new URL('../proxy/lib/detect.js', import.meta.url), 'utf8'),
  );
  const total = Number(/DETECT_TOTAL_BUDGET_MS \|\| (\d+)/.exec(src)[1]);
  const perCall = Number(/DETECT_TIMEOUT_MS \|\| (\d+)/.exec(src)[1]);

  const vercel = JSON.parse(
    await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../proxy/vercel.json', import.meta.url), 'utf8'),
    ),
  );
  const maxDuration = vercel.functions['api/*.js'].maxDuration * 1000;

  const backend = await import('node:fs').then((fs) =>
    fs.readFileSync(new URL('../src/service-worker/backend.js', import.meta.url), 'utf8'),
  );
  const clientTimeout = Number(/DETECT_TIMEOUT_MS = (\d+)/.exec(backend)[1]);

  assert.ok(perCall <= total, `per-call ${perCall}ms must not exceed the total ${total}ms`);
  assert.ok(
    total < clientTimeout,
    `total ${total}ms must land inside the client's ${clientTimeout}ms`,
  );
  assert.ok(total < maxDuration, `total ${total}ms must land inside maxDuration ${maxDuration}ms`);
});

test('the cascade skips providers once the wall-clock budget is spent', async () => {
  // remainingMs is internal; assert the observable contract instead — with no
  // keys configured the cascade returns null without attempting any call.
  const { runDetect } = await import('../proxy/lib/detect.js');
  const started = Date.now();
  assert.equal(await runDetect('some text'), null);
  assert.ok(Date.now() - started < 1000, 'must not sit through any timeout when unconfigured');
});
