import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluate, feed, root, seed, signAs9, startServer, until } from './lib.mjs';

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const ps = (script) => execFileSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
const shot = (name) => ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${join(root, 'shots', name)}')`);
const oldDir = ps(`(Get-ItemProperty 'HKCU:\\Software\\f2324cef-1c41-5ba0-8455-c595df584251').InstallLocation`);
console.log('old version in', oldDir, readdirSync(oldDir).length, 'files');
const server = await startServer();
seed(server);
const run = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
ps(`New-Item '${run}' -Force -ErrorAction SilentlyContinue | Out-Null; Set-ItemProperty '${run}' 'app.opendoist.client' '"${oldDir}\\OpenDoist.exe" --hidden'`);

const setup = join(root, 'release', `OpenDoist-Setup-${version}.exe`);
execFileSync(setup, ['--updated', '/S'], { stdio: 'inherit' });
const app = join(process.env.LOCALAPPDATA, 'OpenDoist', 'opendoist.exe');
await until('new version installed', 60, () => existsSync(app));
await until('old version gone', 20, () => !existsSync(join(oldDir, 'OpenDoist.exe')) && !existsSync(oldDir));
console.log(ps(`Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | ? DisplayName -like '*OpenDoist*' | select DisplayName,DisplayVersion,InstallLocation | fl | Out-String`));

// Run by an administrator, WebView2 takes this from the policy only.
ps(`New-Item 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments' -Force | New-ItemProperty -Name 'opendoist.exe' -Value '--remote-debugging-port=9222' | Out-Null`);
process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222';
spawn(app, [], { detached: true, stdio: 'ignore' }).unref();
await until('signed in; the outbox was sent', 60, async () => (await server.tasks()).some((t) => t.title === 'From the outbox'));
shot('0-first.png');
console.log(ps(`(Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'").CommandLine | select -First 1`));
await until('dark theme kept', 10, () => evaluate(9222, `localStorage.getItem('ot.prefs').includes('dark')`));
await until('the token left localStorage', 10, () => evaluate(9222, `localStorage.getItem('ot.session') === null`));
console.log('settings', JSON.stringify(await evaluate(9222, 'window.otNative.getSettings()')));
const login = ps(`Get-ItemProperty '${run}','${run.replace('HKCU', 'HKLM')}' | Out-String -Width 300`); // an administrator's goes to HKLM
console.log(login);
if (login.includes('app.opendoist.client') || !login.includes('opendoist.exe')) throw new Error('login item');
shot('1-start.png');

// The update: the same installer, called 9.0.0.
const asked = [];
const exe = `OpenDoist-Setup-${version}.exe`;
writeFileSync(join(root, 'release/latest.json'), JSON.stringify({ version: '9.0.0', platforms: { 'windows-x86_64': { signature: await signAs9(exe), url: 'http://127.0.0.1:18090/' + exe } } }));
feed(asked);
console.log(JSON.stringify(await evaluate(9222, 'window.otNative.checkForUpdates()')));
await evaluate(9222, 'window.otNative.downloadUpdate()');
await until('update ready', 60, async () => { const s = await evaluate(9222, 'window.otNative.getUpdateState()'); if (s.error) throw new Error(s.error); return s.status === 'ready'; });
const pid = () => ps(`(Get-Process opendoist).Id -join ','`);
const before = pid();
await evaluate(9222, 'void window.otNative.installUpdate()');
await until('installed and started again', 90, () => { const now = pid(); return now && now !== before; });
await until('still signed in', 30, async () => (await evaluate(9222, 'document.body.innerText')).includes('Inbox'));
shot('2-updated.png');
process.exit(0);
