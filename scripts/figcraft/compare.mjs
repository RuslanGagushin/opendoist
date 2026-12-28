// Compares every frame with the picture of the real screen and saves the frame's own picture beside it.
import { mcp } from './mcp.mjs';
import { readFileSync, cpSync } from 'node:fs';
import { CAP, FILE, OUT, WORK } from './config.mjs';
const [i, n] = process.argv.slice(2).map(Number);
const R = JSON.parse(readFileSync(WORK + '/result.json'))
  .flatMap((r) => [
    [r.name, 'light', r.light, r.page],
    [r.name, 'dark', r.dark, r.page],
  ])
  .filter((_, k) => k % n === i);
const m = await mcp(OUT);
await m.call('open_file', { path: FILE });
for (const [name, th, id] of R) {
  cpSync(`${CAP}/${name}.${th}.png`, `${OUT}/cap/${name}.${th}.png`);
  const r = await m.cmd('inspect.compare', { id, path: `${OUT}/cap/${name}.${th}.png`, density: 2 });
  console.log(name, th, r.changedPercent);
  await m.call('export', { ids: [id], format: 'png', scale: 2, path: `${OUT}/${name}.${th}.png` });
}
m.kill();
