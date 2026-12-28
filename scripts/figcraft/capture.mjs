// Reads the screens of one device (d: desktop, p: phone) in both themes; run with `device shard shards`.
import { chrome, sleep } from './cdp.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { API, APP, CAP, WORK } from './config.mjs';
const s = JSON.parse(readFileSync(WORK + '/seed.json')),
  W = readFileSync(import.meta.dirname + '/walk.js', 'utf8');
const MODE = process.argv[2];
const c = await chrome(9333 + (+process.argv[3] || 0) + (MODE === 'p' ? 10 : 0)),
  { send, ev } = c;
await send('Page.enable');
await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `{const D=Date;const t=new D();t.setHours(9,12,0,0);const off=t-D.now();const N=class extends D{constructor(...a){a.length?super(...a):super(D.now()+off)}static now(){return D.now()+off}};window.Date=N;}
document.addEventListener('DOMContentLoaded',()=>{const e=document.createElement('style');e.textContent="body{font-family:'Inter Variable',Inter,sans-serif!important}*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}";document.head.append(e)})`,
});
const vp = async (m) => {
  await send(
    'Emulation.setDeviceMetricsOverride',
    m === 'phone' ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false },
  );
  await send('Emulation.setTouchEmulationEnabled', { enabled: m === 'phone' });
};
const nav = async () => {
  await send('Page.navigate', { url: APP + '/' });
  for (let i = 0; i < 60; i++) {
    await sleep(100);
    if (await ev("!!document.querySelector('.login,.content')").catch(() => 0)) break;
  }
  await sleep(300);
};
const st = (e) => ev(`import('/src/store/store.ts').then(async m=>{const S=m.useStore;const s=S.getState();${e};await new Promise(r=>setTimeout(r,500))})`);
const snap = async (name) => {
  const o = {};
  for (const th of ['light', 'dark']) {
    await ev(`document.documentElement.dataset.theme='${th}';new Promise(r=>setTimeout(r,250))`);
    const raw = await ev(W);
    if (!raw || raw.length < 1500) {
      console.log('EMPTY SCREEN', name, raw?.slice(0, 300));
      await c.kill();
      process.exit(1);
    }
    o[th] = JSON.parse(raw);
    const p = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${CAP}/${name}.${th}.png`, Buffer.from(p.data, 'base64'));
  }
  await ev(`document.documentElement.dataset.theme='light'`);
  writeFileSync(`${CAP}/${name}.json`, JSON.stringify(o));
  console.log(name, JSON.stringify(o.light).length);
};
const go = (v) => st(`s.set({detailTaskId:null,settingsOpen:false,quickAdd:{open:false},projectDialog:null});s.go(${JSON.stringify(v)})`);
const esc = async () => {
  await st(`s.set({detailTaskId:null,settingsOpen:false,quickAdd:{open:false},projectDialog:null})`);
};

const type = async (t) => {
  await send('Input.insertText', { text: t });
  await sleep(1200);
};
const d = MODE,
  P = s.project,
  board = `S.setState({projectLayout:{'${P}':'board'}})`;
const kinds = d === 'd' ? ['today', 'upcoming', 'calendar', 'inbox', 'filters', 'completed'] : ['today', 'upcoming', 'calendar', 'inbox'];
const steps = [
  ...kinds.map((k) => async () => {
    await go({ kind: k });
    await snap(d + '-' + k);
  }),
  async () => {
    await go({ kind: 'project', id: P });
    await snap(d + '-project');
  },
  async () => {
    await go({ kind: 'today' });
    await st(`s.set({detailTaskId:'${s.task}'})`);
    await sleep(500);
    await snap(d + '-detail');
    await esc();
  },
  async () => {
    await go({ kind: 'today' });
    await st(`s.set({quickAdd:{open:true}})`);
    await type('Call mum tomorrow 5pm p1 #Home');
    await snap(d + '-quickadd');
    await esc();
  },
  async () => {
    await go({ kind: 'today' });
    await st(`s.set({settingsOpen:true})`);
    await snap(d + '-settings');
    await esc();
  },
  ...(d === 'p'
    ? [
        async () => {
          await go({ kind: 'browse' });
          await snap('p-lists');
        },
      ]
    : [
        async () => {
          await go({ kind: 'project', id: P });
          await st(board);
          await snap('d-board');
          await st(`S.setState({projectLayout:{}})`);
        },
        async () => {
          await go({ kind: 'search', q: 'the' });
          await sleep(500);
          await snap('d-search');
        },
        async () => {
          await go({ kind: 'today' });
          await st(`s.set({projectDialog:{mode:'new'}})`);
          await snap('d-newproject');
          await esc();
        },
      ]),
];
const [sh, of] = [+process.argv[3], +process.argv[4]];
await vp(d === 'd' ? 'desktop' : 'phone');
await nav();
if (sh === 0) await snap(d + '-login');
await st(`await s.signIn(${JSON.stringify(API)},${JSON.stringify(s.token)});s.setTheme('light')`);
await sleep(1000);
await nav();
await sleep(500);
for (const [i, f] of steps.entries()) if (i % of === sh) await f();
await c.kill();
