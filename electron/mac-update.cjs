const { createHash, verify } = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const { mkdtemp, realpath, rm, stat } = require('node:fs/promises');
const path = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('node:util');

const run = promisify(execFile);
const releases = 'https://github.com/RuslanGagushin/opendoist/releases';
const versionPattern = /^\d+\.\d+\.\d+$/;

function readManifest({ payload, signature }, key, version) {
  if (typeof payload !== 'string' || typeof signature !== 'string' ||
      !verify(null, Buffer.from(payload), key, Buffer.from(signature, 'base64'))) {
    throw new Error('The macOS update signature is invalid.');
  }
  const manifest = JSON.parse(payload);
  if (manifest.version !== version || manifest.file !== `OpenDoist-${version}-arm64.zip` ||
      typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
    throw new Error('The signed macOS update manifest is invalid.');
  }
  return manifest;
}

function isNewer(candidate, current) {
  if (!versionPattern.test(candidate) || !versionPattern.test(current)) return false;
  const installed = current.split('.').map(Number);
  for (const [index, part] of candidate.split('.').map(Number).entries()) {
    if (part !== installed[index]) return part > installed[index];
  }
  return false;
}

function createMacUpdater(app, setUpdate) {
  const key = fs.readFileSync(path.join(__dirname, 'mac-update-public.pem'), 'utf8');
  let manifest;
  let staged;
  let busy = false;
  let installing = false;
  app.on('will-quit', () => {
    if (staged && !installing) {
      try {
        fs.rmSync(staged.directory, { force: true, recursive: true });
      } catch (error) {
        console.error('Could not clean up the staged macOS update:', error.message);
      }
    }
  });

  return {
    async checkForUpdates() {
      if (busy || staged) return;
      busy = true;
      manifest = undefined;
      setUpdate({ status: 'checking', error: null });
      try {
        const response = await fetch('https://api.github.com/repos/RuslanGagushin/opendoist/releases/latest', {
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) throw new Error(`GitHub release check failed (HTTP ${response.status}).`);
        const release = await response.json();
        const version = release.tag_name?.replace(/^v/, '');
        if (!isNewer(version, app.getVersion())) {
          setUpdate({ status: 'current', version: null, percent: 0 });
          return;
        }
        if (!release.assets?.some((asset) => asset.name === 'mac-update.json')) {
          throw new Error('This release must be installed from its DMG.');
        }
        const metadata = await fetch(`${releases}/download/v${version}/mac-update.json`, {
          signal: AbortSignal.timeout(30_000),
        });
        if (!metadata.ok) throw new Error(`Update manifest download failed (HTTP ${metadata.status}).`);
        manifest = readManifest(await metadata.json(), key, version);
        setUpdate({ status: 'available', version, percent: 0 });
      } finally {
        busy = false;
      }
    },

    async downloadUpdate() {
      if (busy || staged || !manifest) return;
      busy = true;
      let directory;
      setUpdate({ status: 'downloading', percent: 0, error: null });
      try {
        const bundle = await realpath(path.resolve(process.execPath, '../../..'));
        if (path.basename(bundle) !== 'OpenDoist.app' || bundle.startsWith('/Volumes/') ||
            bundle.includes('/AppTranslocation/')) {
          throw new Error('Move OpenDoist to Applications before updating.');
        }
        // Stage beside the installed bundle so the eventual renames stay on the same volume.
        directory = await mkdtemp(path.join(path.dirname(bundle), '.opendoist-update-'));
        const original = await stat(bundle);
        const archive = path.join(directory, manifest.file);
        const response = await fetch(`${releases}/download/v${manifest.version}/${manifest.file}`, {
          signal: AbortSignal.timeout(15 * 60_000),
        });
        if (!response.ok || !response.body) throw new Error(`Update download failed (HTTP ${response.status}).`);
        const hash = createHash('sha256');
        const size = Number(response.headers.get('content-length'));
        let received = 0;
        let percent = 0;
        const meter = new Transform({
          transform(chunk, encoding, next) {
            hash.update(chunk);
            received += chunk.length;
            const progress = size > 0 ? Math.min(99, Math.floor(received * 100 / size)) : 0;
            if (progress > percent) {
              percent = progress;
              setUpdate({ percent });
            }
            next(null, chunk);
          },
        });
        await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(archive, { mode: 0o600 }));
        if (hash.digest('hex') !== manifest.sha256) throw new Error('The macOS update download failed signature verification.');

        const extracted = path.join(directory, 'extracted');
        await run('/usr/bin/ditto', ['-x', '-k', archive, extracted]);
        const replacement = path.join(extracted, 'OpenDoist.app');
        const { stdout: identifier } = await run('/usr/libexec/PlistBuddy', [
          '-c', 'Print CFBundleIdentifier', path.join(replacement, 'Contents/Info.plist'),
        ]);
        const { stdout: version } = await run('/usr/libexec/PlistBuddy', [
          '-c', 'Print CFBundleShortVersionString', path.join(replacement, 'Contents/Info.plist'),
        ]);
        if (identifier.trim() !== 'app.opendoist.client' || version.trim() !== manifest.version) {
          throw new Error('The macOS update contains an unexpected app bundle.');
        }
        await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', replacement]);
        staged = { directory, bundle, replacement, original };
        setUpdate({ status: 'ready', percent: 100 });
      } finally {
        busy = false;
        if (directory && !staged) await rm(directory, { force: true, recursive: true });
      }
    },

    async quitAndInstall() {
      if (!staged || busy) return;
      busy = true;
      try {
        const { directory, bundle, replacement, original } = staged;
        const current = await stat(bundle);
        if (current.ino !== original.ino || current.dev !== original.dev) {
          throw new Error('OpenDoist changed on disk. Restart the app before updating.');
        }
        // Use files outside the running bundle after it exits.
        const helper = path.join(directory, 'install.sh');
        fs.writeFileSync(helper, fs.readFileSync(path.join(__dirname, 'mac-update-install.sh')), { mode: 0o600 });
        const log = fs.openSync(path.join(app.getPath('userData'), 'mac-update.log'), 'a', 0o600);
        let child;
        try {
          child = spawn('/bin/sh', [helper, String(process.pid), directory, bundle, replacement, String(original.ino)], {
            detached: true,
            stdio: ['ignore', log, log],
          });
          await new Promise((resolve, reject) => child.once('spawn', resolve).once('error', reject));
        } finally {
          fs.closeSync(log);
        }
        child.unref();
        installing = true;
        app.quit();
      } catch (error) {
        if (!installing) {
          const { directory } = staged;
          staged = undefined;
          await rm(directory, { force: true, recursive: true }).catch((cleanupError) => {
            console.error('Could not clean up the staged macOS update:', cleanupError.message);
          });
        }
        throw error;
      } finally {
        busy = false;
      }
    },
  };
}

module.exports = { createMacUpdater, readManifest, isNewer };
