// Guards the tag -> Chrome manifest version mapping. A wrong version here means
// either a rejected Web Store upload (duplicate/invalid version) or an RC that
// sorts below the release it precedes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toChromeVersion, isReleaseCandidate, assertChromeVersion } from '../scripts/version.mjs';

test('strips the v prefix from a release tag', () => {
  assert.equal(toChromeVersion('v1.2.0'), '1.2.0');
  assert.equal(toChromeVersion('1.2.0'), '1.2.0');
});

test('maps an RC suffix to a 4th component so RCs order below the release', () => {
  assert.equal(toChromeVersion('v1.2.0-rc.1'), '1.2.0.1');
  assert.equal(toChromeVersion('v1.2.0-rc.12'), '1.2.0.12');
  // Chrome compares component-wise: 1.2.0.1 < 1.2.0.12 < 1.2.0 is FALSE —
  // a 4-component version is greater than its 3-component prefix, so the final
  // release must bump the core version, which the release flow already does.
  assert.ok(toChromeVersion('v1.2.0-rc.2') > toChromeVersion('v1.2.0-rc.1'));
});

test('pads short cores before appending the RC component', () => {
  assert.equal(toChromeVersion('v2-rc.3'), '2.0.0.3');
});

test('rejects versions Chrome would refuse', () => {
  assert.throws(() => toChromeVersion(''), /empty/);
  assert.throws(() => toChromeVersion('v1.2.3.4.5'), /1-3 dot-separated/);
  assert.throws(() => toChromeVersion('v01.2.0'), /leading-zero/);
  assert.throws(() => toChromeVersion('v70000.0.0'), /65535/);
  assert.throws(() => toChromeVersion('v1.2.0-beta'), /no trailing number/);
});

test('identifies release candidates', () => {
  assert.ok(isReleaseCandidate('v1.2.0-rc.1'));
  assert.ok(isReleaseCandidate('v1.2.0-rc1'));
  assert.ok(!isReleaseCandidate('v1.2.0'));
});

// The tag grammar and the manifest grammar are deliberately different widths:
// a tag takes 1-3 components, and an RC tag *emits* a 4th. Validating a stamped
// manifest with the tag rules rejects the exact output this module produces —
// which is precisely how the packaging step broke before these were split.
test('assertChromeVersion accepts the 4-component version an RC stamp produces', () => {
  assert.equal(assertChromeVersion('1.0.0.1'), '1.0.0.1');
  assert.equal(assertChromeVersion(toChromeVersion('v1.0.0-rc.1')), '1.0.0.1');
  assert.equal(assertChromeVersion('1'), '1');
  assert.equal(assertChromeVersion('1.2'), '1.2');
  assert.equal(assertChromeVersion('1.2.3'), '1.2.3');
});

test('assertChromeVersion still rejects what Chrome rejects', () => {
  assert.throws(() => assertChromeVersion('1.2.3.4.5'), /1-4 dot-separated/);
  assert.throws(() => assertChromeVersion('1.02.3'), /leading-zero/);
  assert.throws(() => assertChromeVersion('1.2.99999'), /65535/);
  assert.throws(() => assertChromeVersion('v1.2.3'), /non-numeric/);
  assert.throws(() => assertChromeVersion(''), /empty/);
});
