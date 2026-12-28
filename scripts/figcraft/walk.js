// Runs in the page: the drawn layers of the screen as a tree of boxes, texts, icons and images, with measured places.
(() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const cc = new Map();
  const col = (c) => {
    if (!c || c === 'transparent' || c === 'none') return null;
    if (cc.has(c)) return cc.get(c);
    let r;
    const m = c.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
    if (m) r = [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    else {
      const a = c.match(/\/ ([\d.]+)\)$/);
      const al = a ? +a[1] : 1;
      const o = al ? c.replace(/ \/ [\d.]+\)$/, ')') : c;
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = o;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      r = [d[0], d[1], d[2], al];
    }
    r = r[3] === 0 ? null : r;
    cc.set(c, r);
    return r;
  };
  const shadows = (s) => {
    if (s === 'none') return [];
    const out = [];
    let d = 0,
      cur = '';
    for (const ch of s) {
      if (ch === '(') d++;
      if (ch === ')') d--;
      if (ch === ',' && !d) {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    out.push(cur);
    return out
      .map((x) => {
        x = x.trim();
        const inset = /inset/.test(x);
        x = x.replace('inset', '').trim();
        const m = x.match(/^(.*?)\s(-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px$/);
        return m && { c: col(m[1]), x: +m[2], y: +m[3], b: +m[4], s: +m[5], inset };
      })
      .filter((x) => x && x.c);
  };
  const f = parseFloat;
  const vis = (cs, r) => ({
    bg: col(cs.backgroundColor),
    bgi: cs.backgroundImage !== 'none' ? cs.backgroundImage.replace(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/g, (_, r, g, b, a) => `rgba(${[r, g, b].map((x) => Math.round(x * 255)).join(', ')}, ${a ?? 1})`).slice(0, 200) : undefined,
    bw: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(f),
    bc: [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].map(col),
    bs: cs.borderTopStyle,
    bf: +(cs.backdropFilter?.match(/blur\(([\d.]+)px\)/)?.[1] ?? 0) || undefined,
    rad: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) =>
      v.includes('%') ? (f(v) / 100) * Math.min(r.w, r.h) : f(v),
    ),
    sh: shadows(cs.boxShadow),
    op: f(cs.opacity),
    clip: cs.overflowX !== 'visible' || cs.overflowY !== 'visible',
  });
  const font = (cs) => ({
    c: col(cs.color),
    fs: f(cs.fontSize),
    fw: +cs.fontWeight,
    ff: cs.fontFamily.split(',')[0].replace(/"/g, ''),
    lh: cs.lineHeight === 'normal' ? f(cs.fontSize) * 1.21 : f(cs.lineHeight),
    ls: f(cs.letterSpacing) || 0,
    ta: cs.textAlign,
    tt: cs.textTransform,
    td: cs.textDecorationLine,
    ell: cs.textOverflow === 'ellipsis',
    tn: /tabular/.test(cs.fontVariantNumeric),
    ws: cs.whiteSpace,
  });
  const R = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  const ff = (cs) => ({
    d: cs.display,
    fd: cs.flexDirection,
    fw: cs.flexWrap,
    gap: [f(cs.rowGap) || 0, f(cs.columnGap) || 0],
    ai: cs.alignItems,
    jc: cs.justifyContent,
  });
  const pseudo = (el, p) => {
    const cs = getComputedStyle(el, p);
    if (cs.content === 'none' || cs.content === 'normal' || cs.display === 'none') return null;
    if (+cs.opacity === 0) return null;
    const tx = /^"(.+)"$/.exec(cs.content);
    if (tx && cs.position === 'static' && (cs.display === 'inline' || /flex/.test(getComputedStyle(el).display))) {
      const e = el.getBoundingClientRect(),
        fo = font(cs),
        g = document.createElement('canvas').getContext('2d');
      g.font = `${fo.fw} ${fo.fs}px "${fo.ff}"`;
      const w = g.measureText(tx[1]).width;
      return {
        k: 'text',
        t: tx[1],
        r: { x: e.left + f(getComputedStyle(el).paddingLeft), y: e.top + (e.height - fo.lh) / 2, w, h: fo.lh },
        lines: 1,
        lh0: fo.lh,
        f: fo,
        z: 0,
        pos: 'static',
      };
    }
    const w = f(cs.width),
      h = f(cs.height);
    const bb = cs.boxSizing === 'border-box';
    const W = bb ? w : w + f(cs.paddingLeft) + f(cs.paddingRight) + f(cs.borderLeftWidth) + f(cs.borderRightWidth),
      H = bb ? h : h + f(cs.paddingTop) + f(cs.paddingBottom) + f(cs.borderTopWidth) + f(cs.borderBottomWidth);
    const er = el.getBoundingClientRect(),
      e = getComputedStyle(el);
    let x, y;
    if (cs.position === 'absolute') {
      x = er.left + f(e.borderLeftWidth) + f(cs.left);
      y = er.top + f(e.borderTopWidth) + f(cs.top);
    } else {
      // in flow: left/right end of the content box, centred
      const L = er.left + f(e.borderLeftWidth) + f(e.paddingLeft);
      x = p === '::before' ? L : er.right - f(e.paddingRight) - W;
      if (!el.childNodes.length) x = er.left + (er.width - W) / 2;
      y = er.top + (er.height - H) / 2;
    }
    const m = cs.transform.match(/^matrix\((.*)\)$/);
    let rot = 0;
    if (m) {
      const a = m[1].split(',').map(f);
      x += a[4];
      y += a[5];
      rot = Math.round((Math.atan2(a[1], a[0]) * 180) / Math.PI);
    }
    const r = { x, y, w: W, h: H };
    if (!(W > 0 && H > 0)) return null;
    const v = vis(cs, r);
    const t = /^"(.+)"$/.exec(cs.content);
    if (!v.bg && !v.bgi && !v.sh.length && !v.bw.some((q, i) => q && v.bc[i]) && !t) return null;
    return {
      k: 'box',
      cls: p,
      r,
      v,
      rot,
      pos: cs.position,
      z: f(cs.zIndex) || 0,
      ps: 1,
      txt: t?.[1],
      kids: [],
      flex: { d: 'block' },
      mask: cs.maskImage !== 'none' ? 1 : undefined,
    };
  };
  const textNode = (n, cs) => {
    const g = document.createRange();
    if (!n.data.trim()) return null;
    const a0 = n.data.search(/\S/);
    g.setStart(n, a0);
    g.setEnd(n, n.data.trimEnd().length);
    const rs = [...g.getClientRects()].filter((r) => r.width > 0);
    if (!rs.length || !n.data.trim()) return null;
    const lines = [...new Set(rs.map((r) => Math.round(r.top)))].length;
    const b = g.getBoundingClientRect();
    return { k: 'text', t: n.data.replace(/\s+/g, ' ').trim(), r: R(b), lines, lh0: rs[0].height, f: font(cs), z: 0, pos: 'static' };
  };
  const walk = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || f(cs.opacity) === 0 || cs.clipPath === 'inset(50%)') return null;
    if (cs.visibility === 'hidden' && !el.children.length) return null;
    const r = R(el.getBoundingClientRect());
    const tag = el.tagName.toLowerCase();
    const base = {
      cls: typeof el.className === 'string' ? el.className : (el.getAttribute('class') ?? ''),
      tag,
      r,
      z: cs.position === 'static' ? 0 : f(cs.zIndex) || 0,
      pos: cs.position,
      grow: f(cs.flexGrow),
      aria: el.getAttribute('aria-label') ?? undefined,
      task: el.dataset?.taskId,
    };
    if (tag === 'svg') {
      if (r.w === 0 || cs.visibility === 'hidden') return null;
      return {
        ...base,
        k: 'svg',
        c: col(cs.color),
        st: col(cs.stroke),
        fi: col(cs.fill),
        sw: f(cs.strokeWidth),
        vb: el.getAttribute('viewBox'),
        op: f(cs.opacity),
        m: el.getScreenCTM().a < 0 ? 1 : 0,
        rot: Math.round((Math.atan2(el.getScreenCTM().b, el.getScreenCTM().a) * 180) / Math.PI),
        d: [...el.querySelectorAll('path')].map((p) => p.getAttribute('d')),
        html: el.outerHTML.slice(0, 400),
      };
    }
    const v = vis(cs, r);
    if (tag === 'img') return { ...base, k: 'img', src: el.src, v, kids: [] };
    let kids = [];
    const add = (x) => x && kids.push(x);
    if (cs.visibility !== 'hidden') add(pseudo(el, '::before'));
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      if (!['checkbox', 'radio', 'date', 'range'].includes(el.type)) {
        const ph = !el.value;
        let t = tag === 'select' ? el.selectedOptions[0]?.text : el.type === 'password' && el.value ? '•'.repeat(el.value.length) : el.value || el.placeholder;
        if (t && col(cs.color)) {
          const fo = font(cs);
          if (ph && tag !== 'select') fo.c = col(getComputedStyle(el, '::placeholder').color);
          const px = r.x + (tag === 'select' ? 4 : 0) + f(cs.paddingLeft) + f(cs.borderLeftWidth),
            w = r.w - f(cs.paddingLeft) - f(cs.paddingRight) - f(cs.borderLeftWidth) * 2;
          const cw = document.createElement('canvas').getContext('2d');
          cw.font = `${fo.fw} ${fo.fs}px "${fo.ff}"`;
          const tw = cw.measureText(t).width;
          const lines = tag === 'textarea' ? Math.max(1, Math.round((el.scrollHeight - f(cs.paddingTop) - f(cs.paddingBottom)) / fo.lh)) : 1;
          const h = lines * fo.lh;
          const y = tag === 'textarea' ? r.y + f(cs.paddingTop) + f(cs.borderTopWidth) : r.y + (r.h - fo.lh) / 2;
          kids.push({
            k: 'text',
            t,
            r: { x: px, y, w: lines > 1 ? w : Math.min(w, tw), h },
            lines,
            lh0: fo.lh,
            fixw: lines > 1 ? w : undefined,
            f: fo,
            z: 0,
            pos: 'static',
          });
        }
      }
    } else
      for (const n of el.childNodes) {
        if (n.nodeType === 3) {
          if (cs.visibility !== 'hidden') add(textNode(n, cs));
        } else if (n.nodeType === 1) add(walk(n));
      }
    if (cs.visibility !== 'hidden') add(pseudo(el, '::after'));
    if (v.clip) kids = kids.filter((k) => k.r.x < r.x + r.w - 0.5 && k.r.x + k.r.w > r.x + 0.5 && k.r.y < r.y + r.h - 0.5 && k.r.y + k.r.h > r.y + 0.5);
    if (cs.visibility === 'hidden') {
      v.bg = null;
      v.bw = [0, 0, 0, 0];
      v.sh = [];
    }
    const paint = v.bg || v.bf || v.bgi || v.sh.length || v.bw.some((q, i) => q && v.bc[i]);
    if (!paint && !kids.length) return null;
    return { ...base, k: 'box', v, flex: ff(cs), mask: cs.maskImage !== 'none' ? 1 : undefined, kids, type: el.type };
  };
  return JSON.stringify(walk(document.body));
})();
