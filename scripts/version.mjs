// Version helpers shared by the packaging and preflight scripts.
//
// Chrome requires manifest `version` to be 1-4 dot-separated integers, each
// 0-65535, with no leading zeros (except "0" itself), and not all zero. Our git
// tags are semver-ish and prefixed ("v1.2.0", "v1.2.0-rc.1"), so we normalise:
//   v1.2.0        -> 1.2.0
//   v1.2.0-rc.1   -> 1.2.0.1   (RC number becomes a 4th component, so each RC
//                               is distinct and monotonically above the last)
//
// ⚠ CRITICAL, and the opposite of what is intuitive: an RC sorts ABOVE its own
// final release, NOT below it. Chrome treats a missing integer as zero, so
// "1.2.0" compares as "1.2.0.0", and 1.2.0.1 (rc.1) is therefore NEWER than
// 1.2.0 (final). The Web Store only accepts uploads whose version increases.
//
// Consequence: NEVER upload an RC artifact to the Chrome Web Store. Doing so
// permanently blocks that version's final release — the dashboard will reject
// 1.2.0 as not-newer than the 1.2.0.1 already uploaded, and the only escape is
// burning a version number. RC builds exist for preview deployment and local
// testing only; `isReleaseCandidate()` marks them so the release workflow can
// publish them as GitHub prereleases rather than store candidates.
// See https://developer.chrome.com/docs/extensions/reference/manifest/version

const PART = /^(0|[1-9]\d*)$/;

/**
 * Validate an already-formed manifest version string. Chrome accepts 1-4
 * components here — note this is a WIDER grammar than toChromeVersion() accepts
 * as *input*, which takes a 1-3 component tag and may emit a 4th for an RC.
 * Conflating the two rejects the very versions this module produces.
 * @param {string} version
 * @throws {Error} describing the first violation
 */
export function assertChromeVersion(version) {
  const raw = String(version || '').trim();
  if (!raw) throw new Error('empty version');
  const parts = raw.split('.');
  if (parts.length < 1 || parts.length > 4) {
    throw new Error(`"${raw}" must have 1-4 dot-separated numeric components`);
  }
  for (const part of parts) {
    if (!PART.test(part)) {
      throw new Error(`"${raw}" has a non-numeric or leading-zero component ("${part}")`);
    }
    if (Number(part) > 65535) {
      throw new Error(`"${raw}" has a component above Chrome's 65535 limit ("${part}")`);
    }
  }
  // Chrome: "They must not be all zero. For example, 0 and 0.0.0.0 are invalid."
  if (parts.every((part) => Number(part) === 0)) {
    throw new Error(`"${raw}" is all zeros, which Chrome rejects`);
  }
  return raw;
}

/**
 * Convert a git tag (or bare version) into a Chrome-legal manifest version.
 * @param {string} tag e.g. "v1.2.0", "1.2.0", "v1.2.0-rc.3"
 * @returns {string} e.g. "1.2.0", "1.2.0.3"
 * @throws {Error} when the tag cannot be expressed as a Chrome version
 */
export function toChromeVersion(tag) {
  const raw = String(tag || '').trim();
  if (!raw) throw new Error('empty version');

  const withoutPrefix = raw.replace(/^v/i, '');
  const [core, prerelease = ''] = withoutPrefix.split('-', 2);

  const parts = core.split('.');
  if (parts.length < 1 || parts.length > 3) {
    throw new Error(`"${raw}" must have 1-3 dot-separated numeric components`);
  }

  // An -rc.N / -beta.N suffix becomes the 4th component. A bare prerelease
  // label with no number is rejected: it can't be ordered.
  if (prerelease) {
    const match = prerelease.match(/(\d+)$/);
    if (!match) {
      throw new Error(
        `prerelease "${prerelease}" has no trailing number to map to a 4th component`,
      );
    }
    while (parts.length < 3) parts.push('0');
    parts.push(match[1]);
  }

  // Validate the assembled result under the manifest grammar (up to 4 parts).
  return assertChromeVersion(parts.join('.'));
}

/**
 * True when a tag is a prerelease — anything carrying a suffix after the core
 * version. Deliberately broader than /-rc\d+/: `toChromeVersion` accepts any
 * suffix ending in a number (`-beta.3` -> `1.2.0.3`), and every one of those
 * produces a 4-component version that outranks its final release. Classifying
 * only `-rc` would let `-beta.3` through as if it were a shippable release.
 * @param {string} tag
 */
export function isReleaseCandidate(tag) {
  const raw = String(tag || '')
    .trim()
    .replace(/^v/i, '');
  return raw.includes('-');
}

/**
 * Compare two manifest versions the way Chrome does: component-wise, left to
 * right, with a MISSING COMPONENT TREATED AS ZERO. This is the rule that makes
 * an RC outrank its final release, and it is why comparing these as strings is
 * wrong — '1.2.0.10' < '1.2.0.9' lexically, but 10 > 9 numerically.
 * @returns {-1|0|1} negative if a < b, 0 if equal, positive if a > b
 */
export function compareChromeVersions(a, b) {
  const A = String(a).split('.').map(Number);
  const B = String(b).split('.').map(Number);
  for (let i = 0; i < 4; i++) {
    const x = A[i] ?? 0;
    const y = B[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
