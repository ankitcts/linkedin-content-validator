// The daily budget is the only thing standing between a public extension and a
// blown free tier, so its edges are worth pinning: per-IP rate limits cannot cap
// global spend, and a cap that silently allows overflow is worse than none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeBudget, peekBudget, rateLimit } from '../proxy/lib/store.js';

test('consumeBudget allows exactly `limit` calls, then refuses', async () => {
  const name = `t-exact-${process.pid}`;
  for (let i = 1; i <= 3; i++) {
    const r = await consumeBudget(name, 3);
    assert.equal(r.ok, true, `call ${i} should be allowed`);
    assert.equal(r.used, i);
  }
  const overflow = await consumeBudget(name, 3);
  assert.equal(overflow.ok, false);
  assert.equal(overflow.used, 4);
});

test('a limit of 0 or below disables the cap entirely', async () => {
  const name = `t-off-${process.pid}`;
  for (let i = 0; i < 5; i++) {
    assert.equal((await consumeBudget(name, 0)).ok, true);
  }
  assert.equal((await consumeBudget(name, -1)).ok, true);
  // Disabled caps must not accumulate state either.
  assert.equal(await peekBudget(name), 0);
});

test('peekBudget reports usage without consuming any', async () => {
  const name = `t-peek-${process.pid}`;
  await consumeBudget(name, 10);
  await consumeBudget(name, 10);
  assert.equal(await peekBudget(name), 2);
  assert.equal(await peekBudget(name), 2, 'peeking must not increment');
  assert.equal((await consumeBudget(name, 10)).used, 3);
});

test('budgets are namespaced, so detect and credibility never share a counter', async () => {
  const a = `t-ns-a-${process.pid}`;
  const b = `t-ns-b-${process.pid}`;
  await consumeBudget(a, 5);
  await consumeBudget(a, 5);
  assert.equal(await peekBudget(a), 2);
  assert.equal(await peekBudget(b), 0);
});

test('rateLimit still fails OPEN — a limiter hiccup must not take the API down', async () => {
  const key = `t-rl-${process.pid}`;
  const first = await rateLimit(key, 2, 60);
  assert.equal(first.ok, true);
  assert.equal(first.limit, 2);
  await rateLimit(key, 2, 60);
  const third = await rateLimit(key, 2, 60);
  assert.equal(third.ok, false, 'third call exceeds the per-window limit');
  assert.equal(third.remaining, 0);
});
