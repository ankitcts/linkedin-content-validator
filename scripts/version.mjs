// Version helpers shared by the packaging and preflight scripts.
//
// Chrome requires manifest `version` to be 1-4 dot-separated integers, each
// 0-65535, with no leading zeros (except "0" itself). Our git tags are
// semver-ish and prefixed ("v1.2.0", "v1.2.0-rc.1"), so we normalise:
//   v1.2.0        -> 1.2.0
//   v1.2.0-rc.1   -> 1.2.0.1   (RC number becomes a 4th component, so every
//                               RC is a distinct, monotonically higher version
//                               than the last RC and lower than the final)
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

/** True when a tag is a release candidate (deploys to preview, not the store). */
export function isReleaseCandidate(tag) {
  return /-rc[.-]?\d+$/i.test(String(tag || '').trim());
}
