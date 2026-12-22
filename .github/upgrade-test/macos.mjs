import { execFileSync, spawn } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { feed, root, seed, signAs9, sleep, startServer, until } from './lib.mjs';

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const sh = (c) => { try { return execFileSync('/bin/sh', ['-c', c], { encoding: 'utf8' }).trim(); } catch (e) { console.log(String(e).slice(0, 300)); return ''; } };
const shot = (name) => sh(`screencapture -x ${join(root, 'shots', name)}`);
const app = '/Applications/OpenDoist.app';

if (process.argv[2] === 'old-updater') {
  // 0.11.15's own updater (mac-update.cjs), told that it is 0.0.1 and given our files.
  const dir = join(root, 'old-electron');
  const key = createPrivateKey(Buffer.from(process.env.UPDATE_PRIVATE_KEY, 'base64').toString());
  writeFileSync(join(dir, 'mac-update-public.pem'), createPublicKey(key).export({ type: 'spki', format: 'pem' }));
  process.execPath = app + '/Contents/MacOS/OpenDoist';
  globalThis.fetch = async (url) =>
    String(url).includes('api.github.com')
      ? Response.json({ tag_name: 'v' + version, assets: [{ name: 'mac-update.json' }] })
      : new Response(readFileSync(join(root, 'release', String(url).split('/').pop())));
  const { createMacUpdater } = createRequire(import.meta.url)(join(dir, 'mac-update.cjs'));
  mkdirSync(join(homedir(), 'Library/Application Support/OpenDoist'), { recursive: true });
  const updater = createMacUpdater(
    { on() {}, getVersion: () => '0.0.1', getPath: () => join(homedir(), 'Library/Application Support/OpenDoist'), quit: () => process.exit(0) },
    (s) => console.log(JSON.stringify(s)),
  );
  await updater.checkForUpdates();
  await updater.downloadUpdate();
  await updater.quitAndInstall();
} else {
  const server = await startServer();
  seed(server);
  const isOld = existsSync(app + '/Contents/Frameworks/Electron Framework.framework');
  console.log('old version installed:', isOld);
  spawn(process.argv[0], [import.meta.filename, 'old-updater'], { stdio: 'inherit' });
  await until('the old updater put the new app in place', 90, () => !existsSync(app + '/Contents/Frameworks/Electron Framework.framework'));
  await until('and started it', 30, () => sh('pgrep -f "^/Applications/OpenDoist.app"'));
  await until('signed in; the outbox was sent', 60, async () => (await server.tasks()).some((t) => t.title === 'From the outbox'));
  await sleep(3);
  shot('1-start.png');
  sh(`osascript -e 'tell application "OpenDoist" to quit'; sleep 2; open --stderr /tmp/od.err ${app}`);
  await sleep(5);
  const { json } = await server.post('/tasks', { title: 'Remind me' });
  const task = json.task ?? json;
  await server.post('/reminders', { task_id: task.id, kind: 'absolute', fire_at: Date.now() + 40_000 });
  await sleep(20);
  shot('2-asked.png');
  // Allow, in the question macOS shows as a notification.
  try { console.log(sh(`osascript -e 'tell application "System Events" to tell process "NotificationCenter" to get entire contents of window 1' | head -c 1500`)); } catch (e) { console.log(String(e)); }
  await sleep(28);
  shot('3-reminder.png');
  console.log('stderr:', sh('cat /tmp/od.err'));
  console.log(sh(`perl -e 'alarm 90; exec @ARGV' log show --last 2m --style compact --predicate '(process == "usernoted" OR process == "NotificationCenter" OR process == "opendoist" OR process == "UserNotificationCenter") AND composedMessage CONTAINS[c] "opendoist"' | cut -c1-330 | tail -40`));
  console.log(sh(`perl -e 'alarm 90; exec @ARGV' log show --last 2m --style compact --predicate 'process == "opendoist" AND subsystem CONTAINS "otification"' | cut -c1-330 | tail -25`));
  console.log(sh(`pgrep -fl "^/Applications/OpenDoist.app"`));

  const asked = [];
  const tar = `OpenDoist-${version}-arm64.app.tar.gz`;
  writeFileSync(join(root, 'release/latest.json'), JSON.stringify({ version: '9.0.0', platforms: { 'darwin-aarch64': { signature: await signAs9(tar), url: 'http://127.0.0.1:18090/' + tar } } }));
  feed(asked);
  const before = sh('pgrep -f "^/Applications/OpenDoist.app"');
  sh(`osascript -e 'tell application "OpenDoist" to quit'; sleep 2; open ${app}`);
  await until('update check', 60, () => asked.length);
  await sleep(2);
  shot('4-update.png');
  const click = (name) => {
    writeFileSync('/tmp/click.applescript', `tell application "System Events" to tell (first process whose bundle identifier is "app.opendoist.client")
      repeat with e in (entire contents of window 1)
        try
          if role of e is "AXButton" and ((name of e as text) contains "${name}" or (description of e as text) contains "${name}") then
            click e
            return "clicked ${name}"
          end if
        end try
      end repeat
      return "no ${name}"
    end tell`);
    try { console.log(execFileSync('osascript', ['/tmp/click.applescript'], { encoding: 'utf8', timeout: 60_000 }).trim()); } catch (e) { console.log(String(e).slice(0, 400)); }
  };
  click('Update'); await sleep(2); click('Updates'); await sleep(2); click('Download update'); await sleep(8);
  shot('5-ready.png');
  click('Restart and install'); await sleep(10);
  shot('6-updated.png');
  console.log('asked', asked, 'pids', before, sh('pgrep -f "^/Applications/OpenDoist.app"'));
  process.exit(0);
}
