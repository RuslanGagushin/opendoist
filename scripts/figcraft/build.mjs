// Turns the read screens into FigCraft layers: auto layout where it gives the measured places, colours as
// variables (a colour is a token when both its light and its dark value are), icons and controls as components.
import { mcp } from './mcp.mjs';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { CAP, FILE, OUT, ROOT, WORK } from './config.mjs';
copyFileSync(ROOT + '/public/icon.png', OUT + '/icon.png');
const DESK = [
  'login',
  'today',
  'upcoming',
  'calendar',
  'inbox',
  'project',
  'board',
  'filters',
  'completed',
  'search',
  'detail',
  'quickadd',
  'settings',
  'newproject',
];
const PH = ['login', 'today', 'upcoming', 'calendar', 'inbox', 'lists', 'project', 'detail', 'quickadd', 'settings'];
const TITLE = {
  login: 'Login',
  today: 'Today',
  upcoming: 'Upcoming',
  calendar: 'Calendar',
  inbox: 'Inbox',
  project: 'Project',
  board: 'Project board',
  filters: 'Labels',
  completed: 'Completed',
  search: 'Search',
  detail: 'Task detail',
  quickadd: 'Quick add',
  settings: 'Settings',
  newproject: 'Add project',
  lists: 'Lists',
};
// ---- tokens
const css = readFileSync(ROOT + '/src/styles/tokens.css', 'utf8');
const blk = (s) => {
  const i = css.indexOf(s);
  return css.slice(i, css.indexOf('\n}', i));
};
const grab = (b, base) => {
  const o = { ...base };
  for (const m of b.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6}|rgba\([^)]*\)|var\(--[\w-]+\))/gi)) o[m[1]] = m[2];
  return o;
};
const L0 = grab(blk(':root {'), {}),
  D0 = grab(blk(":root[data-theme='dark'] {"), L0);
const res = (o, v) => (v.startsWith('var(') ? res(o, o[v.slice(6, -1)]) : v);
const hx = (v) => {
  if (v[0] === '#') return v.toLowerCase();
  const a = v.match(/[\d.]+/g).map(Number);
  return h(a);
};
const h = (c) =>
  '#' +
  c
    .slice(0, 3)
    .map((x) => Math.round(x).toString(16).padStart(2, '0'))
    .join('') +
  (c[3] < 1
    ? Math.round(c[3] * 255)
        .toString(16)
        .padStart(2, '0')
    : '');
const vars = new Map();
for (const k of Object.keys(L0)) vars.set(k, [hx(res(L0, L0[k])), hx(res(D0, D0[k]))]);
const PREF = {
  text: ['text', 'text-2', 'text-3', 'accent-text', 'accent', 'on-accent', 'on-today', 'p1', 'd-overdue', 'due-fg'],
  fill: ['lane', 'bg', 'bg-nav', 'panel', 'panel-strong', 'accent-soft', 'accent', 'accent-strong', 'danger-strong', 'scrim', 'p1', 'p2', 'p3', 'p4', 'text-3'],
  stroke: ['line', 'line-2', 'line-input', 'accent', 'p1', 'p2', 'p3', 'p4', 'text-3'],
};
const used = new Set();
const extra = new Map();
const paint = (l, d, role, hint) => {
  if (!l && !d) return null;
  l ??= [...d.slice(0, 3), 0];
  d ??= [...l.slice(0, 3), 0];
  const a = h(l),
    b = h(d);
  for (const k of [...PREF[role], ...vars.keys()]) {
    const v = vars.get(k);
    if (v && v[0] === a && v[1] === b) {
      used.add(k);
      return { $var: k };
    }
  }
  if (a === b) return a;
  const key = a + b;
  if (!extra.has(key)) {
    let n = 'derived/' + (hint || role).replace(/[^\w-]+/g, '-').replace(/^-|-$/g, ''),
      i = 2,
      q = n;
    while ([...extra.values()].some((e) => e.n === q)) q = n + '-' + i++;
    extra.set(key, { n: q, v: [a, b] });
  }
  return { $var: extra.get(key).n };
};
// ---- icons
const ic = readFileSync(ROOT + '/src/components/Icon.tsx', 'utf8');
const ICON = new Map();
for (const m of ic.matchAll(/^\s*(\w+):\s*'([^']+)'/gm)) ICON.set(m[2], m[1]);
const icons = new Map();
const r2 = (x) => Math.round(x * 100) / 100;
const NAMES = {
  'cal-grid': 'Month grid',
  sidebar: 'Sidebar',
  content: 'Content',
  'task-group': 'Task list',
  task: 'Task',
  meta: 'Meta',
  modal: 'Dialog',
  scrim: 'Scrim',
  tabbar: 'Tab bar',
  fab: 'Add button',
  'sb-brand': 'Brand',
  'sb-search': 'Search',
  'sb-user': 'Account',
  'add-task-row': 'Quick add field',
};
const nm = (n) => {
  if (n.tag === 'body') return 'Screen';
  const c = (n.cls || '').split(/\s+/)[0];
  if (c.startsWith('::')) return c === '::before' ? 'Before' : 'After';
  const b = NAMES[c] ?? (c ? c.replace(/-/g, ' ') : n.tag);
  return b[0].toUpperCase() + b.slice(1);
};
const firstText = (n) => {
  if (n.k === 'text') return n.t;
  for (const k of n.kids ?? []) {
    const t = firstText(k);
    if (t) return t;
  }
};
const styles = new Map();
let stats = { frames: 0, auto: 0, abs: 0 };
function text(n, d, par) {
  if (!n.f.c && !d.f.c) return null;
  const f = n.f,
    lh = r2(f.lh);
  const multi = n.lines > 1;
  let y = n.r.y - (lh - n.lh0) / 2,
    hh = multi ? Math.round((n.r.h - n.lh0) / lh + 1) * lh : lh;
  const pr = par?.r;
  const trunc = !multi && pr && n.r.x + n.r.w > pr.x + pr.w + 0.9 && (f.ell || par.v?.clip);
  const st = `${f.fs}/${f.fw}/${lh}/${r2(f.ls)}/${f.tt}` + (/^Inter/.test(f.ff) ? '' : '/' + f.ff);
  const s = {
    type: 'text',
    name: n.t.slice(0, 40),
    text: n.t,
    x: n.r.x,
    y,
    w: multi && pr ? Math.max(n.r.w, pr.w) : trunc ? pr.x + pr.w - n.r.x : n.r.w,
    h: hh,
    mode: multi ? 'height' : trunc ? 'truncate' : 'hug',
    st,
    props: {
      fontFamily: /^Inter/.test(f.ff) ? 'Inter' : f.ff,
      fontWeight: f.fw,
      fontSize: f.fs,
      lineHeight: lh,
      letterSpacing: r2(f.ls),
      fill: paint(f.c, d.f.c, 'text', n.t.startsWith('@') ? 'label-' + n.t.slice(1) : 'text') ?? '#000000',
      textAlign: ['center', 'right'].includes(f.ta) ? f.ta : 'left',
      ...(f.tt === 'uppercase' && { textCase: 'upper' }),
      ...(f.td.includes('line-through') && { textDecoration: 'strikethrough' }),
      ...(f.tn && { features: { tnum: true } }),
    },
  };
  if (!styles.has(st)) styles.set(st, { fs: f.fs, fw: f.fw, lh, ls: r2(f.ls), tt: f.tt, ff: /^Inter/.test(f.ff) ? '' : f.ff + ' ' });
  if (multi && pr) {
    s.x = pr.x + (par.v?.pl ?? 0);
    if (par.padL != null) s.x = par.padL;
    s.x = n.r.x;
    s.w = n.fixw ? n.fixw : f.fs >= 20 ? n.r.w + 2 : Math.max(n.r.w + 1, Math.min(pr.w, pr.x + pr.w - n.r.x));
  }
  return s;
}
function conv(n, d, par) {
  if (!d) d = n;
  if (n.k === 'text') return text(n, d, par);
  if (n.k === 'svg') {
    const p = n.d.join('');
    const name = 'Icon/' + (ICON.get(p) ?? 'custom-' + p.length);
    const fi = n.fi && n.st ? 1 : 0;
    if (!icons.has(name + (fi ? ' filled' : ''))) icons.set(name + (fi ? ' filled' : ''), { p, fi });
    return {
      type: 'instance',
      comp: name + (fi ? ' filled' : ''),
      icon: 1,
      name: name,
      x: n.r.x,
      y: n.r.y,
      w: n.r.w,
      h: n.r.h,
      sw: r2(((n.sw || 1.6) * n.r.w) / 24),
      c: paint(n.st ?? n.c, d.st ?? d.c, 'text', 'icon'),
      pos: n.pos,
      z: n.z,
      grow: 0,
      op: n.op,
    };
  }
  const v = n.v,
    dv = d.v ?? v;
  const s = {
    type: 'frame',
    name: nm(n),
    cls: n.cls || '',
    tag: n.tag,
    x: n.r.x,
    y: n.r.y,
    w: n.r.w,
    h: n.r.h,
    pos: n.pos,
    z: n.z,
    grow: n.grow || 0,
    ps: n.ps,
    props: { fill: 'none' },
    kids: [],
    binds: [],
  };
  const f = paint(v.bg, dv.bg, 'fill', s.name + '-fill');
  if (f) s.props.fill = f;
  if (n.k === 'img') {
    s.img = 1;
    s.type = 'rectangle';
  }
  // a fade from top to bottom, the only kind of gradient in the app
  const fade = (b) =>
    b?.startsWith('linear-gradient(rgb') &&
    [...b.matchAll(/(rgba?\([^)]+\))(?: ([\d.]+)%)?/g)].map((q, i) => [[...q[1].match(/[\d.]+/g).map(Number), 1].slice(0, 4), q[2] ? q[2] / 100 : i]);
  const [fl, fd] = [fade(v.bgi), fade(dv.bgi)];
  // a clear stop has no colour of its own in the browser: it takes the other stop's
  for (const g of [fl, fd])
    if (g) for (const [i, o] of [[0, 1], [g.length - 1, g.length - 2]]) if (!g[i][0][3]) g[i][0] = [...g[o][0].slice(0, 3), 0];
  if (fl && fd) {
    s.props.fills = [{ type: 'linearGradient', from: [0.5, 0], to: [0.5, 1], stops: fl.map(([c, at]) => ({ color: h(c), position: at })) }];
    delete s.props.fill;
    s.name = 'Fade';
    // a colour that is the same in both themes and is no token stays as it is
    fl.forEach(([c], i) => {
      const p = paint(c, fd[i]?.[0], 'fill', 'fade');
      if (p?.$var) s.binds.push([`fills/0/stops/${i}/color`, p.$var]);
    });
  }
  let ring = null;
  const sh = [];
  v.sh.forEach((q, i) => {
    const dq = dv.sh[i] ?? q;
    if (!q.b && !q.x && !q.y && q.s > 0 && !ring) ring = { q, dq };
    else if (!q.inset || q.b) sh.push([q, dq]);
    else sh.push([q, dq]);
  });
  const bi = [0, 1, 2, 3].filter((i) => (v.bw[i] > 0 && (v.bc[i] || dv.bc[i]) && v.bs !== 'none') || (v.bw[i] > 0 && v.bc[i]));
  if (bi.length) {
    const p = paint(v.bc[bi[0]], dv.bc[bi[0]], 'stroke', s.name + '-border');
    s.props.stroke = p;
    s.props.strokeAlign = 'inside';
    if (bi.length === 4 && new Set(v.bw).size === 1) s.props.strokeWeight = v.bw[0];
    else {
      const [t, r, b, l] = v.bw.map((w, i) => (bi.includes(i) ? w : 0));
      Object.assign(s.props, { strokeWeight: Math.max(t, r, b, l), strokeTopWeight: t, strokeRightWeight: r, strokeBottomWeight: b, strokeLeftWeight: l });
    }
    if (ring) sh.push([ring.q, ring.dq]);
  } else if (ring) {
    s.props.stroke = paint(ring.q.c, ring.dq.c, 'stroke', 'ring');
    s.props.strokeWeight = ring.q.s;
    s.props.strokeAlign = ring.q.inset ? 'inside' : 'outside';
  }
  if (sh.length) {
    s.props.effects = sh.map(([q, dq], i) => {
      const p = paint(q.c, dq.c, 'fill', 'shadow');
      if (p?.$var) s.binds.push([i, p.$var]);
      return { type: q.inset ? 'innerShadow' : 'dropShadow', color: h(q.c), offset: [q.x, q.y], radius: q.b, spread: q.s };
    });
  }
  if (v.bf) (s.props.effects ??= []).push({ type: 'backgroundBlur', radius: v.bf });
  if (v.rad.some(Boolean)) {
    const m = Math.min(n.r.w, n.r.h) / 2,
      q = v.rad.map((x) => r2(Math.min(x, m)));
    s.props.cornerRadius = new Set(q).size === 1 ? q[0] : q;
  }
  if (v.op < 1) s.props.opacity = v.op;
  s.props.clip = !!v.clip;
  if (v.bgi?.startsWith('conic')) {
    const m = v.bgi.match(/(rgba?\([^)]+\)) ([\d.]+)%/);
    const dm = dv.bgi.match(/(rgba?\([^)]+\)) ([\d.]+)%/);
    const g = (x) => [...x.match(/[\d.]+/g).map(Number), 1].slice(0, 4);
    s.type = 'ellipse';
    s.name = 'Progress';
    s.props = { fill: paint(g(m[1]), g(dm[1]), 'stroke'), arcStart: -90, arcSweep: r2(+m[2] * 3.6) };
    return s;
  }
  const N = (n.kids ?? []).map((k, i) => conv(k, d.kids?.[i], n)).filter(Boolean);
  if (n.txt)
    N.push({
      type: 'text',
      name: n.txt,
      text: n.txt,
      ...{ x: n.r.x, y: n.r.y, w: n.r.w, h: n.r.h, mode: 'hug', st: '14/500/20/0/none' },
      props: { fontFamily: 'Inter', fontSize: 14 },
    });
  if (n.tag === 'select') {
    icons.set('Icon/chevronDown', { p: [...ICON].find((e) => e[1] === 'chevronDown')[0], fi: 0 });
    N.push({
      type: 'instance',
      icon: 1,
      comp: 'Icon/chevronDown',
      name: 'Icon/chevronDown',
      x: n.r.x + n.r.w - 20,
      y: n.r.y + n.r.h / 2 - 8,
      w: 16,
      h: 16,
      sw: 1.6,
      c: { $var: 'text' },
      grow: 0,
    });
  }
  // paint order: z-index. The desktop sidebar's only lets its shadow fall on the list: it stays first in the row
  const order = (k) => (/^sidebar( |$)/.test(k.cls) && !isAbs(k) ? 0 : k.z || (isAbs(k) ? 0.5 : 0));
  s.kids = N.map((k, i) => [k, i])
    .sort((a, b) => order(a[0]) - order(b[0]) || a[1] - b[1])
    .map((x) => x[0]);
  const plain = s.props.fill === 'none' && !s.props.fills && !s.props.stroke && !s.props.effects && !s.img && v.op === 1;
  const keep = /^(task|nav-item|btn|check|tb-pill|modal|sidebar|task-group)( |$)/.test(s.cls) || s.tag === 'button' || s.tag === 'body';
  if (plain && !keep && s.kids.length === 1) {
    const k = s.kids[0];
    const same = Math.abs(k.w - s.w) < 1.2 && Math.abs(k.h - s.h) < 1.2;
    if (k.type === 'text' && s.pos !== 'absolute' && s.pos !== 'fixed' && (k.mode !== 'hug' || s.grow || same || Math.abs(k.w - s.w) < 1.2)) {
      if (s.grow && s.w > k.w + 4) {
        k.grow = s.grow;
        if (k.mode === 'hug' && k.props.textAlign === 'center') {
          const room = Math.max(0, Math.min(k.x - s.x, s.x + s.w - k.x - k.w));
          k.x -= room;
          k.w += room * 2;
          k.mode = 'truncate';
          k.grow = 0;
        } else if (k.mode === 'hug') {
          k.w = s.x + s.w - k.x;
          k.mode = 'truncate';
        }
      }
      k.name = k.name;
      return k;
    }
    if (same && k.type !== 'text' && !v.clip) {
      k.pos = s.pos;
      k.z = s.z;
      k.grow = s.grow;
      return k;
    }
  }
  if (plain && !s.kids.length) return null;
  if (!s.kids.length && !s.img && s.tag !== 'body') {
    s.type = typeof s.props.cornerRadius === 'number' && Math.abs(s.w - s.h) < 0.6 && s.props.cornerRadius >= s.w / 2 - 0.3 ? 'ellipse' : 'rectangle';
    if (s.type === 'ellipse') delete s.props.cornerRadius;
    delete s.props.clip;
  }
  if (/^task( |$)/.test(s.cls)) {
    const t = n.kids && firstText(n);
    if (t) s.name = 'Task / ' + t;
  }
  if (/^dialog|modal/.test(s.cls)) s.name = 'Dialog';
  return s;
}
const isAbs = (k) => k.pos === 'absolute' || k.pos === 'fixed';
const near = (a, b, t = 0.75) => Math.abs(a - b) <= t;
function layout(s, parentAuto) {
  if (!s.kids?.length || s.type !== 'frame') return;
  stats.frames++;
  let flow = s.kids.filter((k) => !isAbs(k));
  const root = s.tag === 'body';
  // layers under the row (hover plates) or over it never take part
  if (!flow.length || root) {
    s.kids.forEach((k) => layout(k));
    return;
  }
  const tryAxis = (ax) => {
    const [p, q, P, Q] = ax === 'h' ? ['x', 'y', 'w', 'h'] : ['y', 'x', 'h', 'w'];
    for (let i = 1; i < flow.length; i++) if (flow[i][p] < flow[i - 1][p] + flow[i - 1][P] - 0.8) return null;
    const g = [];
    for (let i = 1; i < flow.length; i++) g.push(flow[i][p] - flow[i - 1][p] - flow[i - 1][P]);
    const ps = flow[0][p] - s[p],
      pe = s[p] + s[P] - flow.at(-1)[p] - flow.at(-1)[P];
    const m = g.length ? g.reduce((a, b) => a + b) / g.length : 0;
    let between = false;
    if (ps < -0.6) return null;
    if (!g.every((x) => near(x, m, 0.8))) {
      return null;
    }
    if (g.length === 1 && m > 28 && !flow.some((k) => k.grow)) between = true;
    const st = flow.map((k) => k[q] - s[q]),
      en = flow.map((k) => s[q] + s[Q] - k[q] - k[Q]);
    let al,
      a0 = Math.min(...st),
      b0 = Math.min(...en);
    if (a0 < -0.6 || b0 < -0.6) {
      if (!flow.every((k, i) => near(st[i], en[i], 1))) return null;
    }
    if (flow.every((k, i) => near(st[i], en[i], 1.2)) && (ax === 'h' || (flow.length === 1 && !near(st[0], 0)) || flow.some((k) => !near(k[Q], flow[0][Q]))))
      al = 'center';
    else if (st.every((x) => near(x, a0))) al = 'min';
    else if (en.every((x) => near(x, b0))) al = 'max';
    else return null;
    let c0 = Math.max(0, a0),
      c1 = Math.max(0, b0);
    if (al === 'center') c0 = c1 = Math.max(0, Math.min(a0, b0));
    return { ax, p, q, P, Q, gap: r2(m), ps: Math.max(0, ps), pe: Math.max(0, pe), al, c0, c1, between };
  };
  const pref = s.tag && flow.length > 1 && flow[1].x >= flow[0].x + flow[0].w - 1 && flow[1].y < flow[0].y + flow[0].h ? 'h' : 'v';
  const L = tryAxis(flow.length === 1 ? 'h' : pref);
  if (L) {
    stats.auto++;
    const { ax, Q, c0, c1 } = L;
    const pad = ax === 'h' ? [c0, L.pe, c1, L.ps] : [L.ps, c1, L.pe, c0];
    Object.assign(s.props, {
      layout: ax === 'h' ? 'horizontal' : 'vertical',
      gap: L.between ? 0 : L.gap,
      padding: pad.map(r2),
      mainAlign: L.between ? 'spaceBetween' : 'min',
      crossAlign: L.al,
      strokesIncluded: false,
    });
    let fillMain = 0,
      fillCross = 0;
    const cw = s[Q] - c0 - c1;
    for (const k of flow) {
      k.sh = 'fixed';
      k.sv = 'fixed';
      const M = ax === 'h' ? 'sh' : 'sv',
        C = ax === 'h' ? 'sv' : 'sh';
      if (k.grow && (k.type === 'frame' || k.type === 'text') && !L.between) {
        k[M] = 'fill';
        fillMain = 1;
      }
      if (k.type !== 'instance' && near(k[Q], cw, 1) && ax === 'v' && (k.type !== 'text' || k.mode !== 'hug')) {
        k[C] = 'fill';
        fillCross = 1;
      }
    }
    s.hugM = !fillMain && !L.between && L.pe <= 32;
    s.hugC = !fillCross;
    s.L = L;
  } else {
    stats.abs++;
  }
  for (const k of s.kids) {
    if (L && isAbs(k)) k.abs = 1;
    layout(k);
  }
  if (L) {
    const hug = (dim) => {
      const main = (L.ax === 'h') === (dim === 'w');
      return main ? s.hugM : s.hugC && L.al === 'center' ? false : s.hugC;
    };
    s.canHugW = hug('w');
    s.canHugH = hug('h');
  }
}
function sizing(s, parL) {
  // hug where the size follows the content and nothing else sets it
  if (s.type === 'frame' && s.L) {
    if (s.sh !== 'fill' && s.canHugW && s.L.ax === 'h' && s.w < 400 && !s.inSeg && (s.tag === 'button' || /^(meta|m|proj|chip|btn|sb-group)/.test(s.cls)))
      s.sh = 'hug';
    if (s.sv !== 'fill' && s.canHugH && s.L.ax === 'v' && !s.props.clip) s.sv = 'hug';
  }
  s.kids?.forEach((k) => {
    if (/^seg( |$)/.test(s.cls || '')) k.inSeg = 1;
    sizing(k, s.L);
  });
}
// ---- components
const comps = new Map();
const COMP = (s) => {
  const c = ' ' + (s.cls || '') + ' ';
  if (s.tag === 'button' && / check /.test(c)) {
    const p = c.match(/ p([123]) /);
    return (
      'Checkbox/' +
      (/ on /.test(c) ? 'Done' : (p ? 'P' + p[1] : 'None') + (/ part /.test(c) ? ' part' : '')) +
      (/ big /.test(c) ? ' big' : / sm /.test(c) ? ' small' : '')
    );
  }
  if (/ nav-item /.test(c)) return 'Nav item/' + (/ active /.test(c) ? 'Active' : 'Default');
  if (/ btn /.test(c)) return 'Button/' + (/ primary /.test(c) ? 'Primary' : / danger /.test(c) ? 'Danger' : / ghost /.test(c) ? 'Ghost' : 'Secondary');
  if (s.tabItem) return 'Tab/' + (/ on /.test(c) ? 'Active' : 'Default');
  if (/ icon-btn /.test(c) && s.kids.length === 1) return 'Icon button/' + (s.kids[0].name || '').replace('Icon/', '');
};
const isLit = (p) => typeof p === 'string' && p[0] === '#';
const sig = (s) =>
  JSON.stringify([
    s.type,
    s.comp,
    s.sh,
    s.sv,
    s.abs,
    s.mode,
    s.type === 'text' ? (s.mode === 'hug' ? 0 : Math.round(s.w)) : s.sh === 'hug' || s.sh === 'fill' ? 0 : Math.round(s.w),
    s.type === 'text' ? 0 : Math.round(s.h),
    s.icon ? [s.c, s.sw] : 0,
    { ...s.props, fill: isLit(s.props?.fill) ? 'L' : s.props?.fill, padding: s.props?.padding?.map(Math.round), gap: Math.round(s.props?.gap ?? 0) },
    s.kids?.map(sig),
  ]);
function componentize(s, top = true) {
  if (s.kids)
    for (let i = 0; i < s.kids.length; i++) {
      const k = s.kids[i];
      componentize(k, false);
      if (k.type !== 'frame') continue;
      const c = COMP(k);
      if (!c) continue;
      const g = c + sig(k);
      if (!comps.has(g)) {
        const fam = c.split('/')[0],
          hasIcon = JSON.stringify(k.kids).includes('Icon/');
        let q = c;
        if (fam === 'Nav item' || fam === 'Tab') q = c + '/' + (hasIcon ? firstText2(k) : 'Project');
        else if (fam === 'Button') q = c + (hasIcon ? ' with icon' : '') + ' ' + Math.round(k.h);
        else q = c + ' ' + Math.round(k.w);
        const names = new Set([...comps.values()].map((x) => x.name));
        let nn = q,
          z = 2;
        while (names.has(nn)) nn = q + ' v' + z++;
        comps.set(g, { name: nn, base: c, spec: k, n: 0 });
      }
      const e = comps.get(g);
      e.n++;
      s.kids[i] = {
        type: 'instance',
        ref: e,
        name: c.split('/')[0] + (firstText2(k) ? ' / ' + firstText2(k) : ''),
        x: k.x,
        y: k.y,
        w: k.w,
        h: k.h,
        pos: k.pos,
        z: k.z,
        abs: k.abs,
        sh: k.sh,
        sv: k.sv,
        src: k,
      };
    }
}
const firstText2 = (s) => (s.type === 'text' ? s.text : (s.kids ?? []).map(firstText2).find(Boolean));
const mark = (s) => {
  if (s.cls === 'tabbar') s.kids.forEach((k) => (k.tabItem = 1));
  s.kids?.forEach(mark);
};
// ---- emit
const m = await mcp(OUT);
const batches = async (cs) => {
  const out = [];
  for (let i = 0; i < cs.length; i += 150) {
    const r = await m.call('batch', { commands: cs.slice(i, i + 150) });
    out.push(...(r.results ?? r));
  }
  return out.map((x) => x.result ?? x);
};
const spec = (s, o) => {
  const p = { ...s.props };
  if (s.type === 'text') {
    p.textAutoResize = { hug: 'widthAndHeight', height: 'height', truncate: 'truncate' }[s.mode];
  }
  if (o.auto && !s.abs) {
    if (s.sh === 'fill' || s.sh === 'hug') p.sizingH = s.sh;
    if (s.sv === 'fill' || s.sv === 'hug') p.sizingV = s.sv;
  } else if (s.type === 'frame') {
    if (s.sh === 'hug') p.sizingH = 'hug';
    if (s.sv === 'hug') p.sizingV = 'hug';
  }
  if (s.abs) p.absolute = true;
  const r = { type: o.type ?? s.type, name: s.name, x: r2(s.x - o.x), y: r2(s.y - o.y), props: p };
  if (s.type === 'text') r.text = s.text;
  if (s.type !== 'text' || s.mode !== 'hug') {
    r.width = Math.max(0.01, r2(s.w));
    r.height = Math.max(0.01, r2(s.h));
  }
  const ks = s.kids?.filter((k) => k.type !== 'instance');
  if (ks?.length) r.children = ks.map((k) => spec(k, { x: s.x, y: s.y, auto: !!s.L }));
  return r;
};
const bindId = (s, r) => {
  s.id = r.id;
  (s.kids?.filter((k) => k.type !== 'instance') ?? []).forEach((k, i) => bindId(k, r.children[i]));
};
const all = (s, f) => {
  f(s);
  s.kids?.forEach((k) => all(k, f));
};
async function finish(roots) {
  // instances, their order and overrides; images; shadow bindings
  const inst = [],
    post = [];
  for (const root of roots)
    all(root, (s) => {
      if (s.img && s.id) post.push({ command: 'image.place', params: { path: OUT + '/icon.png', target: s.id, mode: 'fill' } });
      (s.binds ?? []).forEach(([i, v]) => s.id && post.push({ command: 'variable.bind', params: { ids: [s.id], field: typeof i === 'string' ? i : `effects/${i}/color`, variable: v } }));
      s.kids?.forEach((k, i) => k.type === 'instance' && inst.push([k, s, i]));
    });
  const ids = await batches(
    inst.map(([k, s]) => ({
      command: 'instance.create',
      params: { component: k.icon ? icons.get(k.comp).id : k.ref.id, parent: s.id, x: r2(k.x - s.x), y: r2(k.y - s.y) },
    })),
  );
  inst.forEach(([k], i) => (k.id = ids[i].id));
  await batches(inst.map(([k, s, i]) => ({ command: 'node.reorder', params: { id: k.id, index: i } })));
  const set = inst.map(([k, s]) => {
    const p = { name: k.name };
    const cw = k.icon ? 24 : k.ref.spec.w,
      ch = k.icon ? 24 : k.ref.spec.h;
    const hugW = !k.icon && k.ref.spec.sh === 'hug',
      hugH = !k.icon && k.ref.spec.sv === 'hug';
    if (!near(k.w, cw, 0.05) && !hugW) p.width = r2(k.w);
    if (!near(k.h, ch, 0.05) && !hugH) p.height = r2(k.h);
    if (k.abs) p.absolute = true;
    if (s.L && !k.abs) {
      if (k.sh === 'fill') p.sizingH = 'fill';
      if (k.sv === 'fill') p.sizingV = 'fill';
    }
    if (k.op < 1) p.opacity = k.op;
    return { command: 'node.set', params: { ids: [k.id], props: p } };
  });
  await batches(set);
  // absolute children lose their place when they leave the flow: put them back
  const ab = inst
    .filter(([k, s]) => k.abs || !s.L)
    .map(([k, s]) => ({ command: 'node.set', params: { ids: [k.id], props: { x: r2(k.x - s.x), y: r2(k.y - s.y) } } }));
  await batches(ab);
  const got = await batches(inst.map(([k]) => ({ command: 'node.get', params: { id: k.id, depth: 12 } })));
  inst.forEach(([k], i) => {
    const g = got[i];
    if (k.icon) {
      const c = g.children[0];
      const fi = icons.get(k.comp).fi;
      post.push({ command: 'node.set', params: { ids: [c.id], props: { strokeWeight: k.sw, stroke: k.c, ...(fi && { fill: k.c }) } } });
      return;
    }
    const go = (a, b, n) => {
      // a: this use, b: the component's spec, n: instance layer
      if (a.type === 'text' && a.text !== b.text) post.push({ command: 'node.set', params: { ids: [n.id], props: { characters: a.text } } });
      if (isLit(a.props?.fill) && a.props.fill !== b.props?.fill) post.push({ command: 'node.set', params: { ids: [n.id], props: { fill: a.props.fill } } });
      if (a.type === 'instance') return;
      a.kids?.forEach((x, j) => go(x, b.kids[j], n.children[j]));
    };
    go(k.src, k.ref.spec, g);
  });
  await batches(post);
}
// ---- run
// a bar fixed over the list is drawn by its z-index beside the list, not inside it
const lift = (s) => {
  if (s.cls === 'main') {
    const up = [];
    const take = (n) => {
      n.kids = n.kids?.filter((k) => (k.pos === 'fixed' && k.z ? (up.push(k), false) : (take(k), true)));
    };
    s.kids.forEach(take);
    if (up.length) s.kids = [...s.kids, ...up].sort((a, b) => (a.z || 0) - (b.z || 0));
  } else s.kids?.forEach(lift);
};
const load = (n) => {
  const c = JSON.parse(readFileSync(`${CAP}/${n}.json`));
  const s = conv(c.light, c.dark);
  s.name = n;
  s.x = s.y = 0;
  s.pos = 'static';
  s.props.clip = true;
  mark(s);
  lift(s);
  layout(s);
  sizing(s);
  componentize(s);
  return s;
};
const desk = DESK.map((n) => load('d-' + n)),
  ph = PH.map((n) => load('p-' + n));
console.log(
  'stats',
  stats,
  'icons',
  icons.size,
  'components',
  comps.size,
  'styles',
  styles.size,
  'tokens',
  used.size,
  'derived',
  [...extra.values()].map((e) => e.n + e.v).join(' '),
);
await m.cmd('variable.createCollection', { name: 'Theme', modes: ['Light', 'Dark'] });
const V = [...vars]
  .filter(([k]) => !/^(shade|toast)/.test(k))
  .map(([k, v]) => [k, v])
  .concat([...extra.values()].map((e) => [e.n, e.v]));
await batches(
  V.map(([name, v]) => ({ command: 'variable.create', params: { collection: 'Theme', name, type: 'color', values: { Light: v[0], Dark: v[1] } } })),
);
const pages = await m.cmd('page.list');
const pid = (pages.pages ?? pages)[0].id;
await m.cmd('page.rename', { id: pid, name: 'Components' });
// icons
let i = 0;
const ires = await batches(
  [...icons].map(([n, o]) => ({
    command: 'node.create',
    params: {
      type: 'component',
      name: n,
      x: (i % 10) * 64,
      y: Math.floor(i++ / 10) * 64 + 80,
      width: 24,
      height: 24,
      select: false,
      props: { fill: 'none', clip: false },
      children: [
        {
          type: 'vector',
          path: o.fi ? o.p + 'z' : o.p,
          name: 'Path',
          x: 0,
          y: 0,
          props: {
            fill: o.fi ? { $var: 'text' } : 'none',
            stroke: { $var: 'text' },
            strokeWeight: 1.6,
            strokeAlign: 'center',
            strokeCap: 'round',
            strokeJoin: 'round',
            constraints: { horizontal: 'scale', vertical: 'scale' },
          },
        },
      ],
    },
  })),
);
[...icons.values()].forEach((o, j) => (o.id = ires[j].id));
// other components, one row per family; those that hold others come last
const fam = {};
for (const c of comps.values()) (fam[c.base.split('/')[0]] ??= []).push(c);
let y = Math.ceil(icons.size / 10) * 64 + 220;
const heads = [['Icons', 0]];
for (const f of ['Checkbox', 'Icon button', 'Button', 'Nav item', 'Tab']) {
  if (!fam[f]) continue;
  heads.push([f, y - 80]);
  let x = 0,
    rh = 0;
  const specs = [];
  for (const c of fam[f]) {
    if (x + c.spec.w > 1000) {
      x = 0;
      y += rh + 24;
      rh = 0;
    }
    const s = c.spec;
    const ox = s.x,
      oy = s.y;
    const q = spec(s, { x: ox, y: oy, type: 'component' });
    q.x = x;
    q.y = y;
    q.name = c.name;
    delete q.props.absolute;
    q.select = false;
    specs.push(q);
    x += s.w + 32;
    rh = Math.max(rh, s.h);
  }
  const r = await batches(specs.map((params) => ({ command: 'node.create', params })));
  fam[f].forEach((c, j) => {
    bindId(c.spec, r[j]);
    c.id = r[j].id;
  });
  await finish(fam[f].map((c) => c.spec));
  y += rh + 140;
}
await batches(
  heads.map(([t, yy]) => ({
    command: 'node.create',
    params: { type: 'text', text: t, x: 0, y: yy, select: false, props: { fontFamily: 'Inter', fontWeight: 700, fontSize: 24, fill: { $var: 'text' } } },
  })),
);
await m.cmd('page.setBackground', { color: { $var: 'lane' } });
const result = [];
for (const [pname, set, W, H, cols] of [
  ['Desktop', desk, 1440, 900, 4],
  ['Mobile', ph, 390, 844, 5],
]) {
  const p = await m.cmd('page.add', { name: pname });
  await m.cmd('page.select', { id: p.id });
  await m.cmd('page.setBackground', { color: '#e5e5ea' });
  const rows = Math.ceil(set.length / cols),
    off = rows * (H + 140) + 200;
  const r = await batches(
    set.map((s, j) => {
      const q = spec(s, { x: 0, y: 0 });
      q.x = (j % cols) * (W + 100);
      q.y = Math.floor(j / cols) * (H + 140);
      q.name = TITLE[s.name.slice(2)];
      q.select = false;
      return { command: 'node.create', params: q };
    }),
  );
  set.forEach((s, j) => bindId(s, r[j]));
  await finish(set);
  // text styles
  const by = {};
  for (const s of set)
    all(s, (t) => {
      if (t.type === 'text' && t.id) (by[t.st] ??= []).push(t.id);
    });
  for (const [k, ids] of Object.entries(by)) {
    const o = styles.get(k);
    if (!o) continue;
    if (!o.id) {
      const w = { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' }[o.fw];
      o.name = `${o.ff}${o.fs}/${w}/${o.lh}${o.tt === 'uppercase' ? ' caps' : ''}${o.ls ? ' ' + o.ls : ''}`;
      o.id = (await m.cmd('style.create', { type: 'text', name: o.name, from: ids[0] })).id;
    }
    await m.cmd('style.apply', { ids, style: o.id });
  }
  const dup = [];
  for (const [j, s] of set.entries()) {
    const d = (await m.cmd('edit.duplicate', { ids: [s.id] })).ids[0];
    dup.push(d);
    result.push({ page: pname, name: s.name, light: s.id, dark: d });
    await batches([
      {
        command: 'node.set',
        params: { ids: [d], props: { x: (j % cols) * (W + 100), y: Math.floor(j / cols) * (H + 140) + off, name: TITLE[s.name.slice(2)] + ' (dark)' } },
      },
    ]);
  }
  await m.cmd('variable.setMode', { ids: dup, collection: 'Theme', mode: 'Dark' });
}
await m.cmd('file.saveAs', { path: FILE });
writeFileSync(WORK + '/result.json', JSON.stringify(result));
console.log('saved', result.length);
m.kill();
