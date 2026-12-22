#!/usr/bin/env node
// Building and publishing the desktop app with in-app updates.
//
//   node scripts/release.mjs build [tauri build arguments]
//       `tauri build`, with the results in release/. The app can update itself to when UPDATE_PRIVATE_KEY is set:
//       the base64 of an Ed25519 key in PEM (the secret MACOS_UPDATE_PRIVATE_KEY, which the
//       versions before Tauri trust on macOS). There it also makes the ZIP and the
//       mac-update.json those versions update from.
//   node scripts/release.mjs feeds <folder> <version>
//       Writes the update feeds next to the installers in the folder: latest.json for this app,
//       latest.yml for the versions before Tauri on Windows.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, randomBytes, scryptSync, sign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const { productName } = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const REPO = 'https://github.com/RuslanGagushin/opendoist';

/** BLAKE2b with a digest of 32 bytes (RFC 7693), which node:crypto only has with 64. */
function blake2b256(input) {
  const mask = (1n << 64n) - 1n;
  const iv = [
    0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
    0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
  ];
  const sigma = [
    '0123456789abcdef', 'ea489fd61c02b753', 'b8c052fdae367194', '7931dcbe265a40f8', '905724afe1bc683d',
    '2c6a0b834d75fe19', 'c51fed4a0763928b', 'db7ec13950f4862a', '6fe9b308c2d714a5', 'a2847615fb9e3cd0',
  ];
  const h = [...iv];
  h[0] ^= 0x01010000n ^ 32n;
  const blocks = Math.max(1, Math.ceil(input.length / 128));
  const padded = Buffer.alloc(blocks * 128);
  input.copy(padded);
  for (let block = 0; block < blocks; block++) {
    const last = block === blocks - 1;
    const m = Array.from({ length: 16 }, (_, i) => padded.readBigUInt64LE(block * 128 + i * 8));
    const v = [...h, ...iv];
    v[12] ^= BigInt(last ? input.length : (block + 1) * 128);
    if (last) v[14] ^= mask;
    const turn = (x, n) => ((x >> n) | (x << (64n - n))) & mask;
    const mix = (a, b, c, d, x, y) => {
      v[a] = (v[a] + v[b] + x) & mask;
      v[d] = turn(v[d] ^ v[a], 32n);
      v[c] = (v[c] + v[d]) & mask;
      v[b] = turn(v[b] ^ v[c], 24n);
      v[a] = (v[a] + v[b] + y) & mask;
      v[d] = turn(v[d] ^ v[a], 16n);
      v[c] = (v[c] + v[d]) & mask;
      v[b] = turn(v[b] ^ v[c], 63n);
    };
    for (let round = 0; round < 12; round++) {
      const s = [...sigma[round % 10]].map((i) => m[parseInt(i, 16)]);
      for (let i = 0; i < 4; i++) mix(i, 4 + i, 8 + i, 12 + i, s[2 * i], s[2 * i + 1]);
      for (let i = 0; i < 4; i++) mix(i, 4 + ((i + 1) % 4), 8 + ((i + 2) % 4), 12 + ((i + 3) % 4), s[8 + 2 * i], s[9 + 2 * i]);
    }
    for (let i = 0; i < 8; i++) h[i] ^= v[i] ^ v[i + 8];
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) out.writeBigUInt64LE(h[i], i * 8);
  return out;
}

/** The Ed25519 key as Tauri wants it: minisign's key files, the secret one with an empty password. */
function tauriKeys(key) {
  const { d, x } = key.export({ format: 'jwk' });
  const seed = Buffer.from(d, 'base64url');
  const pub = Buffer.from(x, 'base64url');
  const id = createHash('sha256').update(pub).digest().subarray(0, 8);
  const secret = Buffer.concat([seed, pub]);
  const file = (comment, ...parts) =>
    Buffer.from(`untrusted comment: ${comment}\n${Buffer.concat(parts.map((p) => Buffer.from(p))).toString('base64')}\n`).toString('base64');

  const checksum = blake2b256(Buffer.concat([Buffer.from('Ed'), id, secret]));
  const plain = Buffer.concat([id, secret, checksum]);
  const salt = randomBytes(32);
  // minisign's opslimit and memlimit for scrypt with N = 2^15, r = 8, p = 1.
  const limits = Buffer.alloc(16);
  limits.writeBigUInt64LE(1n << 20n, 0);
  limits.writeBigUInt64LE(1n << 25n, 8);
  const mask = scryptSync('', salt, plain.length, { N: 1 << 15, r: 8, p: 1, maxmem: 1 << 26 });
  return {
    secret: file('rsign encrypted secret key', 'EdScB2', salt, limits, plain.map((b, i) => b ^ mask[i])),
    public: file('minisign public key', 'Ed', id, pub),
  };
}

function build(args) {
  const config = {};
  const env = { ...process.env };
  delete env.UPDATE_PRIVATE_KEY;
  let key = null;
  if (process.env.UPDATE_PRIVATE_KEY) {
    key = createPrivateKey(Buffer.from(process.env.UPDATE_PRIVATE_KEY, 'base64').toString('utf8'));
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 private key');
    const keys = tauriKeys(key);
    Object.assign(env, { TAURI_SIGNING_PRIVATE_KEY: keys.secret, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '' });
    config.bundle = { createUpdaterArtifacts: true };
    config.plugins = { updater: { pubkey: keys.public } };
  }
  if (process.env.WINDOWS_CERTIFICATE_THUMBPRINT) {
    config.bundle = {
      ...config.bundle,
      windows: { certificateThumbprint: process.env.WINDOWS_CERTIFICATE_THUMBPRINT, digestAlgorithm: 'sha256', timestampUrl: 'http://timestamp.digicert.com' },
    };
  }
  const tauri = join(root, 'node_modules/@tauri-apps/cli/tauri.js');
  const run = spawnSync(process.execPath, [tauri, 'build', '--config', JSON.stringify(config), ...args, '--', '--locked'], { cwd: root, env, stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status ?? 1);

  // Under the names the releases have.
  const out = join(root, 'release');
  const bundle = join(root, 'src-tauri/target/release/bundle');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  const take = (from, to) => {
    for (const end of ['', '.sig']) if (existsSync(join(bundle, from + end))) copyFileSync(join(bundle, from + end), join(out, to + end));
  };
  take(`nsis/${productName}_${version}_x64-setup.exe`, `${productName}-Setup-${version}.exe`);
  take(`dmg/${productName}_${version}_aarch64.dmg`, `${productName}-${version}-arm64.dmg`);
  take(`macos/${productName}.app.tar.gz`, `${productName}-${version}-arm64.app.tar.gz`);

  if (process.platform === 'darwin' && key) {
    const file = `${productName}-${version}-arm64.zip`;
    execFileSync('ditto', ['-c', '-k', '--keepParent', join(bundle, 'macos', productName + '.app'), join(out, file)]);
    const sha256 = createHash('sha256').update(readFileSync(join(out, file))).digest('hex');
    const payload = JSON.stringify({ version, file, sha256 });
    const signature = sign(null, Buffer.from(payload), key).toString('base64');
    writeFileSync(join(out, 'mac-update.json'), JSON.stringify({ payload, signature }));
  }
  console.log(readdirSync(out).join('\n'));
}

function feeds(folder, released) {
  const at = (name) => join(folder, name);
  const url = (name) => `${REPO}/releases/download/v${released}/${name}`;
  const setup = `${productName}-Setup-${released}.exe`;
  const app = `${productName}-${released}-arm64.app.tar.gz`;
  const date = new Date().toISOString();
  const platforms = {};
  for (const [platform, name] of [['windows-x86_64', setup], ['darwin-aarch64', app]]) {
    platforms[platform] = { signature: readFileSync(at(name + '.sig'), 'utf8').trim(), url: url(name) };
  }
  const android = url(`${productName}-${released}.apk`); // src-tauri/core/src/release.rs
  writeFileSync(at('latest.json'), JSON.stringify({ version: released, pub_date: date, platforms, android }, null, 2) + '\n');

  // What electron-updater reads.
  const sha512 = createHash('sha512').update(readFileSync(at(setup))).digest('base64');
  const size = statSync(at(setup)).size;
  writeFileSync(
    at('latest.yml'),
    `version: ${released}\nfiles:\n  - url: ${setup}\n    sha512: ${sha512}\n    size: ${size}\npath: ${setup}\nsha512: ${sha512}\nreleaseDate: '${date}'\n`,
  );
}

const [command, ...args] = process.argv.slice(2);
if (command === 'build') build(args);
else if (command === 'feeds' && args.length === 2) feeds(...args);
else {
  console.error('usage: release.mjs build [arguments] | feeds <folder> <version>');
  process.exitCode = 1;
}
