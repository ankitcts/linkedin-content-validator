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
import { toChromeVersion } from './version.mjs';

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
execFileSync(process.execPath, ['scripts/preflight.mjs', '--dir', buildDir], { stdio: 'inherit' });

rmSync(outFile, { force: true });
// Zip the *contents* of the staged dir so manifest.json sits at the archive root.
execFileSync('zip', ['-r', '-q', join(process.cwd(), outFile), '.', '-x', '.gitkeep'], {
  cwd: buildDir,
  stdio: 'inherit',
});

console.log(`[package] Wrote ${outFile}`);
