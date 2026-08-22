#!/usr/bin/env node
// Store-submission preflight. Fails loudly on anything that would get the
// extension rejected by the Chrome Web Store (or silently ship broken), so a
// bad build never reaches a tag. Run standalone (`npm run preflight`) or
// implicitly as part of `npm run package`.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertChromeVersion } from './version.mjs';

// Which directory to validate. Defaults to the working source tree; the
// packaging script points it at the staged build so the *shipped* artifact —
// version stamp and all — is what actually gets checked.
const dirArg = process.argv.indexOf('--dir');
const SRC = dirArg !== -1 && process.argv[dirArg + 1] ? process.argv[dirArg + 1] : 'src';
const errors = [];
const warnings = [];

const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

// --- manifest ---------------------------------------------------------------
const manifestPath = join(SRC, 'manifest.json');
if (!existsSync(manifestPath)) {
  fail(`${manifestPath} is missing.`);
  report();
}
let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (err) {
  fail(`${manifestPath} is not valid JSON: ${err.message}`);
  report();
}

if (manifest.manifest_version !== 3) {
  fail('manifest_version must be 3 — MV2 is no longer accepted by the Web Store.');
}

// The name limit rose from 45 to 75 characters in Feb 2024; the description
// cap is still 132.
if (!manifest.name || manifest.name.length > 75) {
  fail(`manifest.name must be 1-75 characters (got ${manifest.name ? manifest.name.length : 0}).`);
}
if (!manifest.description || manifest.description.length > 132) {
  fail(
    `manifest.description must be 1-132 characters (got ${
      manifest.description ? manifest.description.length : 0
    }).`,
  );
}

try {
  // The manifest grammar, not the tag grammar: a stamped RC is 4 components.
  assertChromeVersion(manifest.version);
} catch (err) {
  fail(`manifest.version "${manifest.version}" is not Chrome-legal: ${err.message}`);
}
if (manifest.version === '0.0.0') {
  fail('manifest.version is still the 0.0.0 placeholder — package via a tag, or bump it.');
}

// --- icons ------------------------------------------------------------------
// The Web Store requires a 128x128 for the listing; 16/32/48 are what Chrome
// paints in the toolbar and the extensions page. Missing icons are the single
// most common first-submission rejection.
const REQUIRED_ICONS = [16, 32, 48, 128];

/** Read a PNG's intrinsic size from its IHDR chunk (no dependencies). */
function pngSize(path) {
  const buf = readFileSync(path);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(signature)) return null;
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

if (!manifest.icons) {
  fail('manifest.icons is missing — the Web Store cannot list an extension without a 128x128.');
}

for (const size of REQUIRED_ICONS) {
  const declared = manifest.icons && manifest.icons[String(size)];
  if (!declared) {
    fail(`manifest.icons["${size}"] is not declared.`);
    continue;
  }
  const iconPath = join(SRC, declared);
  if (!existsSync(iconPath)) {
    fail(`Icon file missing: ${iconPath} (declared as manifest.icons["${size}"]).`);
    continue;
  }
  const dims = pngSize(iconPath);
  if (!dims) {
    fail(`${iconPath} is not a valid PNG.`);
  } else if (dims.width !== size || dims.height !== size) {
    fail(`${iconPath} must be exactly ${size}x${size} (found ${dims.width}x${dims.height}).`);
  }
}

// --- permissions ------------------------------------------------------------
// Broad host wildcards trigger manual review and are the most common cause of
// a multi-week review delay. Google's minimum-permissions guidance names
// `permissions`, `optional_permissions` AND `host_permissions` explicitly, so
// an optional broad pattern is not invisible to review — it just isn't fatal,
// because it is only ever granted after an explicit user action.
for (const host of manifest.host_permissions || []) {
  if (/^https?:\/\/\*\//.test(host) || host === '<all_urls>') {
    fail(`host_permissions entry "${host}" matches every site — scope it to a specific origin.`);
  } else if (/\/\/\*\.[^/]+\.\w+\//.test(host) && !host.includes('linkedin.com')) {
    warn(`host_permissions entry "${host}" is a subdomain wildcard — reviewers often query these.`);
  }
}
for (const host of manifest.optional_host_permissions || []) {
  if (/^https?:\/\/\*\//.test(host) || host === '<all_urls>') {
    warn(
      `optional_host_permissions includes "${host}". Optional and user-granted, so it is ` +
        `allowed — but it is a documented closer-examination trigger. Keep the written ` +
        `justification in docs/STORE_LISTING.md ready to paste.`,
    );
  }
}

// --- referenced files exist -------------------------------------------------
const referenced = [
  manifest.background && manifest.background.service_worker,
  manifest.action && manifest.action.default_popup,
  manifest.options_ui && manifest.options_ui.page,
  ...(manifest.content_scripts || []).flatMap((cs) => [...(cs.js || []), ...(cs.css || [])]),
  // action.default_icon paths that aren't already covered by the icon check above.
  ...Object.values((manifest.action && manifest.action.default_icon) || {}).filter(
    (rel) => !Object.values(manifest.icons || {}).includes(rel),
  ),
].filter(Boolean);

for (const rel of referenced) {
  if (!existsSync(join(SRC, rel))) fail(`manifest references a missing file: ${SRC}/${rel}`);
}

// --- store-submission collateral -------------------------------------------
if (!existsSync('PRIVACY.md')) {
  fail('PRIVACY.md is missing — the Web Store requires a privacy policy URL for this extension.');
}
if (!existsSync('LICENSE')) {
  warn('LICENSE is missing — the repository is public with no license terms.');
}

// --- report -----------------------------------------------------------------
function report() {
  for (const w of warnings) console.warn(`[preflight] warn:  ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(`[preflight] ERROR: ${e}`);
    console.error(`\n[preflight] ${errors.length} blocking issue(s). Not store-ready.`);
    process.exit(1);
  }
  console.log(
    `[preflight] OK — ${manifest.name} v${manifest.version} is store-ready` +
      `${warnings.length ? ` (${warnings.length} warning(s))` : ''}.`,
  );
}

report();
