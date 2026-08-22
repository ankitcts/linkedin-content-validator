// Guards the tag -> Chrome manifest version mapping. A wrong version here means
// either a rejected Web Store upload (duplicate/invalid version) or an RC that
// sorts below the release it precedes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toChromeVersion,
  isReleaseCandidate,
  assertChromeVersion,
  compareChromeVersions,
} from '../scripts/version.mjs';

test('strips the v prefix from a release tag', () => {
  assert.equal(toChromeVersion('v1.2.0'), '1.2.0');
  assert.equal(toChromeVersion('1.2.0'), '1.2.0');
});

test('maps an RC suffix to a 4th component', () => {
  assert.equal(toChromeVersion('v1.2.0-rc.1'), '1.2.0.1');
  assert.equal(toChromeVersion('v1.2.0-rc.12'), '1.2.0.12');
});

// This test previously asserted the OPPOSITE of the truth, and did so with a
// string comparison that only happened to pass for single-digit RCs. Both are
// pinned correctly here, because the consequence is expensive: uploading an RC
// to the Web Store permanently blocks its own final release.
test('an RC sorts ABOVE its final release — so RC builds must never be uploaded', () => {
  assert.equal(compareChromeVersions('1.2.0', '1.2.0.0'), 0, 'a missing component is zero');
  assert.ok(
    compareChromeVersions(toChromeVersion('v1.2.0-rc.1'), toChromeVersion('v1.2.0')) > 0,
    'rc.1 outranks the final release it precedes',
  );
});

test('RCs are monotonic past nine, where a string compare would fail', () => {
  assert.ok(compareChromeVersions('1.2.0.10', '1.2.0.9') > 0);
  assert.ok('1.2.0.10' < '1.2.0.9', 'demonstrates why lexical comparison is wrong here');
  const ordered = ['v1.2.0-rc.1', 'v1.2.0-rc.2', 'v1.2.0-rc.9', 'v1.2.0-rc.10', 'v1.2.0-rc.11'];
  for (let i = 1; i < ordered.length; i++) {
    assert.ok(
      compareChromeVersions(toChromeVersion(ordered[i]), toChromeVersion(ordered[i - 1])) > 0,
      `${ordered[i]} must outrank ${ordered[i - 1]}`,
    );
  }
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

test('identifies every prerelease, not just -rc', () => {
  assert.ok(isReleaseCandidate('v1.2.0-rc.1'));
  assert.ok(isReleaseCandidate('v1.2.0-rc1'));
  // -beta.3 also maps to a 4-component version that outranks the final, so it
  // must be classified as a prerelease too. It previously was not.
  assert.ok(isReleaseCandidate('v1.2.0-beta.3'));
  assert.ok(!isReleaseCandidate('v1.2.0'));
  assert.ok(!isReleaseCandidate('1.2.0'));
});

test('rejects all-zero versions, which Chrome refuses', () => {
  for (const zero of ['0', '0.0', '0.0.0', '0.0.0.0']) {
    assert.throws(() => assertChromeVersion(zero), /all zeros/, `${zero} must be rejected`);
  }
  assert.equal(assertChromeVersion('0.0.1'), '0.0.1', 'a non-zero component is fine');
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
