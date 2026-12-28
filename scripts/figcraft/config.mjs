// Where the transfer to FigCraft runs and what it needs. Everything it writes goes to .cache/figcraft.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const slash = (p) => p.replaceAll('\\', '/');
export const ROOT = slash(resolve(import.meta.dirname, '../..'));
export const WORK = ROOT + '/.cache/figcraft';
export const CAP = WORK + '/cap'; // the app's screens: layers as JSON and a picture of each
export const OUT = WORK + '/out'; // the only folder FigCraft may read and write
export const FILE = OUT + '/OpenDoist.figcraft';
export const API = 'http://127.0.0.1:4010';
export const APP = 'http://127.0.0.1:5199';

function program(name, env, places) {
  const found = process.env[env] ?? places.find((p) => p && existsSync(p));
  if (!found) throw new Error(`${name} not found: set ${env} to its path`);
  return found;
}
const pf = process.env.ProgramFiles ?? '';
export const chromePath = () =>
  program('Chrome', 'CHROME_BIN', [
    join(pf, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]);
export const figcraftPath = () => program('figcraft-cli', 'FIGCRAFT_CLI', [join(pf, 'ArtCraft/FigCraft/figcraft-cli.exe')]);
