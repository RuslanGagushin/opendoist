#!/usr/bin/env node
// Component tests: the app's React components in jsdom, with a fake server. No network needed.
//
//   npm run test:ui
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const here = join(root, 'tests/ui');
mkdirSync(join(root, '.cache'), { recursive: true });
const out = mkdtempSync(join(root, '.cache/ui-')); // inside the project, so node_modules resolve
try {
  const files = readdirSync(here).filter((f) => /\.test\.tsx?$/.test(f));
  await build({
    entryPoints: files.map((f) => join(here, f)),
    outdir: out,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    define: { 'import.meta.env.DEV': 'false' },
    logLevel: 'warning',
  });
  const tests = files.map((f) => join(out, f.replace(/\.tsx?$/, '.mjs')));
  // Force exit: the store's request timeouts would otherwise keep a finished test file alive for 30 s.
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(join(here, 'setup.mjs')).href, '--test', '--test-force-exit', '--test-timeout=60000', ...tests], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} finally {
  rmSync(out, { recursive: true, force: true });
}
