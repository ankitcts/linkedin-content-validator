#!/usr/bin/env node
// Packages the extension into a versioned zip under dist/, with manifest.json
// at the archive root (as Chrome expects).
//
// The source tree is staged into dist/build/ first so the release version can be
// stamped into the *shipped* manifest without ever dirtying src/. The staged
// build is then preflighted, so a store-invalid artifact can never be tagged.
//
// Version resolution: $VERSION (the git tag, e.g. "v1.2.0") wins, else
// package.json. Tags are normalised to Chrome's 1-4 numeric components.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { toChromeVersion, isReleaseCandidate } from './version.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const rawVersion = process.env.VERSION ?? pkg.version;
const srcDir = 'src';
const outDir = 'dist';
const buildDir = join(outDir, 'build');

let version;
try {
  version = toChromeVersion(rawVersion);
} catch (err) {
  console.error(`[package] Cannot package "${rawVersion}": ${err.message}`);
  process.exit(1);
}

const outFile = join(outDir, `${pkg.name}-${rawVersion.replace(/^v/i, '')}.zip`);

if (!existsSync(srcDir) || readdirSync(srcDir).length === 0) {
  console.error(`[package] ${srcDir}/ is empty — nothing to package yet.`);
  process.exit(1);
}

// Stage a clean copy and stamp the release version into it.
rmSync(buildDir, { recursive: true, force: true });
mkdirSync(buildDir, { recursive: true });
cpSync(srcDir, buildDir, { recursive: true });

const manifestPath = join(buildDir, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.version = version;
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`[package] Stamped manifest version ${version} (from "${rawVersion}").`);

// Validate the staged artifact — never ship something the store will reject.
// preflight prints its own actionable errors; surfacing execFileSync's stack
// trace on top of them buries the part the reader needs.
try {
  execFileSync(process.execPath, ['scripts/preflight.mjs', '--dir', buildDir], {
    stdio: 'inherit',
  });
} catch {
  console.error('[package] Preflight failed — see the errors above. No archive written.');
  process.exit(1);
}

// Strip files that belong in the repo but not in a user's browser: developer
// docs, OS cruft, and stray placeholders. They inflate the package and invite
// review questions about files with no runtime purpose.
for (const junk of ['assets/icons/README.md']) {
  rmSync(join(buildDir, junk), { force: true });
}
for (const cruft of execFileSync('find', [
  buildDir,
  '-name',
  '.DS_Store',
  '-o',
  '-name',
  '.gitkeep',
])
  .toString()
  .split('\n')
  .filter(Boolean)) {
  rmSync(cruft, { force: true });
}

rmSync(outFile, { force: true });
// Zip the *contents* of the staged dir so manifest.json sits at the archive root.
execFileSync('zip', ['-r', '-q', join(process.cwd(), outFile), '.'], {
  cwd: buildDir,
  stdio: 'inherit',
});

// Remove the staging dir so `gh release create dist/*.zip` can't pick up stale
// artifacts from an earlier run, and the tree is left clean.
rmSync(buildDir, { recursive: true, force: true });

console.log(`[package] Wrote ${outFile}`);
if (isReleaseCandidate(rawVersion)) {
  console.log(
    `[package] "${rawVersion}" is a PRERELEASE. Chrome sorts ${version} ABOVE its final ` +
      `release — do NOT upload this archive to the Chrome Web Store, or the final release ` +
      `is permanently blocked. Preview/testing only.`,
  );
}
