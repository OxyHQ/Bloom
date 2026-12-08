// Route B: the ORIGINAL's rendered DOM + computed styles -> a `.bloom` module (visual layer only, no logic).
// node gen.mjs <extraction.json> <name> <x0,y0,x1,y1> <out.bloom> [gaps.json]
import { readFileSync, writeFileSync } from 'node:fs';
const [file, name, regionArg, out, gapsOut] = process.argv.slice(2);
const d = JSON.parse(readFileSync(file, 'utf8'));
const reg = regionArg.split(',').map(Number);
const els = d.els;
const gaps = [];
const gap = (kind, value, where) => {
  gaps.push({ kind, value, where });
};

// ---- palette: Bloom colour role -> resolved rgb (from the page's own CSS variables, via Bloom's token table)
const roleVar = {};
for (const m of readFileSync(
  '/Users/nate/Developer/OxyHQ/Bloom/.worktrees/convert-pilot/docs/bloom-language-tokens.mdx',
  'utf8',
).matchAll(/^\| `'(\w+)'` \| [^|]*var\((--[\w-]+)\)/gm))
  roleVar[m[1]] = m[2];
const lin2s = (x) => {
  const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};
const rgbOf = (c) => {
  const o = /^oklab\(([-\d.]+) ([-\d.]+) ([-\d.]+)(?: \/ ([\d.]+%?))?\)/.exec(c);
  if (o) {
    const [L, a, b] = [+o[1], +o[2], +o[3]];
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b,
      m_ = L - 0.1055613458 * a - 0.0638541728 * b,
      s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l = l_ ** 3,
      m = m_ ** 3,
      sc = s_ ** 3;
    return {
      r: lin2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * sc),
      g: lin2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * sc),
      b: lin2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * sc),
      a: o[4] === undefined ? 1 : o[4].endsWith('%') ? parseFloat(o[4]) / 100 : +o[4],
    };
  }
  return rgbOf0(c);
};
const rgbOf0 = (c) => {
  const m = /rgba?\(([^)]*)\)/.exec(c);
  if (!m) return null;
  const p = m[1]
    .split(/[ ,\/]+/)
    .filter(Boolean)
    .map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
};
const roles = [];
for (const [role, v] of Object.entries(roleVar)) {
  const c = rgbOf(d.palette[v] ?? '');
  if (c) roles.push({ role, ...c });
}
roles.push(
  { role: 'white', r: 255, g: 255, b: 255, a: 1 },
  { role: 'black', r: 0, g: 0, b: 0, a: 1 },
);
const OPAC = [5, 10, 20, 25, 30, 40, 45, 55, 60, 70, 75, 80, 85, 90];
const colour = (c, where) => {
  const x = rgbOf(c);
  if (!x || x.a === 0) return null;
  const hit = roles.find(
    (q) => Math.abs(q.r - x.r) <= 1 && Math.abs(q.g - x.g) <= 1 && Math.abs(q.b - x.b) <= 1,
  );
  if (!hit) {
    gap('colour', c, where);
    return null;
  }
  if (x.a >= 0.995) return hit.role;
  const pct = Math.round(x.a * 100);
  const o = OPAC.find((v) => v === pct);
  if (!o) {
    gap('opacity-of-colour', `${c} (${pct}%)`, where);
    return hit.role;
  }
  return `${hit.role}/${o}`;
};
const SPEC = JSON.parse(
  readFileSync(
    '/Users/nate/Developer/OxyHQ/Bloom/.worktrees/convert-pilot/packages/bloom-language/spec/language.json',
    'utf8',
  ),
).scales;
const inv = (sc) => {
  const m = new Map();
  for (const [k, v] of Object.entries(SPEC[sc])) {
    if (k[0] === '$' || typeof v !== 'number') continue;
    if (!m.has(v) || (/^\d/.test(m.get(v)) && !/^\d/.test(k))) m.set(v, k);
  }
  return m;
};
const INV = {
  space: inv('space'),
  fontSize: inv('fontSize'),
  leadingPx: inv('leadingPx'),
  corner: inv('corner'),
  borderWidth: inv('borderWidth'),
};
const snap = (scale, v, what, where) => {
  const r = Math.round(v * 100) / 100;
  const t = INV[scale].get(r);
  if (t === undefined) {
    gap(what, `${r}px not in ${scale}`, where);
    return null;
  }
  return t;
};
const px = (v) => (v == null || v === 'normal' || v === 'auto' ? 0 : parseFloat(v) || 0);
const num = (n) => String(Math.round(n * 100) / 100);
const q = (s) => JSON.stringify(s);

// ---- tree of the region
const T = 3;
const inside = (e) =>
  e.x >= reg[0] - T &&
  e.y >= reg[1] - T &&
  e.x + e.w <= reg[2] + T &&
  e.y + e.h <= reg[3] + T &&
  e.w > 0 &&
  e.h > 0;
const kids = new Map();
for (const e of els) (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)).push(e);
const SVGINNER = new Set([
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'path',
  'g',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'ellipse',
  'clippath',
  'mask',
  'use',
  'text',
  'tspan',
]);
const bgUrl = (s) => {
  const m = /url\("?([^")]+)"?\)/.exec(s.backgroundImage || '');
  return m ? m[1] : null;
};
const hasPaint = (e) =>
  rgbOf(e.s.backgroundColor)?.a > 0 ||
  bgUrl(e.s) ||
  ['img', 'svg'].includes(e.tag) ||
  ['Top', 'Right', 'Bottom', 'Left'].some(
    (k) => px(e.s['border' + k + 'Width']) > 0 && rgbOf(e.s['border' + k + 'Color'])?.a > 0,
  );
const worth = (e) => {
  if (!inside(e)) return false;
  if (e.text || hasPaint(e)) return true;
  return (kids.get(e.i) ?? []).some(worth);
};

const mods = (e, parent, where, leaf = false) => {
  const s = e.s,
    m = [];
  const S = (v, what) => snap('space', v, what, where);
  const pad = ['Top', 'Right', 'Bottom', 'Left'].map((k) => px(s['padding' + k]));
  const mar = ['Top', 'Right', 'Bottom', 'Left'].map((k) => px(s['margin' + k]));
  const sides = (arr, fn) => {
    const [t, r, b, l] = arr;
    const add = (edge, v) => {
      const t = S(v, fn);
      if (t) m.push(edge ? `.${fn}(${q(edge)}, ${q(t)})` : `.${fn}(${q(t)})`);
    };
    if (t === r && r === b && b === l) {
      if (t) add(null, t);
      return;
    }
    if (t === b && t) add('vertical', t);
    else {
      if (t) add('top', t);
      if (b) add('bottom', b);
    }
    if (l === r && l) add('horizontal', l);
    else {
      if (l) add('left', l);
      if (r) add('right', r);
    }
  };
  sides(pad, 'padding');
  sides(mar, 'margin');
  const dirRow = s.flexDirection === 'row';
  const gp = px(dirRow ? s.columnGap : s.rowGap);
  if (gp) {
    const t = S(gp, 'spacing');
    if (t) m.push(`.spacing(${q(t)})`);
  }
  if (!leaf) {
    const ai = {
      'flex-start': 'start',
      center: 'center',
      'flex-end': 'end',
      baseline: 'baseline',
      stretch: 'stretch',
      normal: 'stretch',
    }[s.alignItems];
    if (ai) m.push(`.align(${q(ai)})`);
    const jc = {
      center: 'center',
      'flex-end': 'end',
      'space-between': 'between',
      'space-around': 'around',
      'space-evenly': 'evenly',
    }[s.justifyContent];
    if (jc) m.push(`.justify(${q(jc)})`);
  }
  if (parent) {
    if (parseFloat(s.flexGrow) > 0) m.push(`.flex("1")`);
    const as = { 'flex-start': 'start', center: 'center', 'flex-end': 'end' }[s.alignSelf];
    if (as) m.push(`.alignSelf(${q(as)})`);
  }
  const bg = colour(s.backgroundColor, where);
  if (bg) m.push(`.background(${q(bg)})`);
  const bw = ['Top', 'Right', 'Bottom', 'Left'].map((k) => px(s['border' + k + 'Width']));
  for (const [i, k] of ['Top', 'Right', 'Bottom', 'Left'].entries())
    if (bw[i] > 0) {
      const c = colour(s['border' + k + 'Color'], where);
      const t = snap('borderWidth', bw[i], 'borderWidth', where);
      if (c && t) m.push(`.border(${q(c)}, ${q(t)}, ${q(['top', 'right', 'bottom', 'left'][i])})`);
    }
  const r0 = px(s.borderTopLeftRadius);
  if (r0 > 0) {
    if (r0 >= Math.min(e.w, e.h) / 2) m.push(`.corner("full")`);
    else {
      const t = snap('corner', r0, 'corner', where);
      if (t) m.push(`.corner(${q(t)})`);
    }
  }
  const op = parseFloat(s.opacity);
  if (op < 1) {
    const pct = Math.round(op * 100);
    if ([5, 10, 20, 25, 30, 40, 45, 55, 60, 70, 75, 80, 85, 90].includes(pct))
      m.push(`.opacity(${q(String(pct))})`);
    else gap('opacity', String(op), where);
  }
  if (s.overflow === 'hidden') m.push(`.clipped()`);
  return m;
};
const frame = (e, where) => {
  const w = snap('space', e.w, 'frame.width', where),
    h = snap('space', e.h, 'frame.height', where);
  const a = [];
  if (w) a.push(`width: ${q(w)}`);
  if (h) a.push(`height: ${q(h)}`);
  return a.length ? `.frame(${a.join(', ')})` : null;
};
const fmtMods = (m, ind) => m.map((x) => `\n${ind}${x}`).join('');

const emit = (e, parent, ind) => {
  const where = `${e.tag}@${Math.round(e.x)},${Math.round(e.y)} ${Math.round(e.w)}x${Math.round(e.h)}`;
  const s = e.s;
  if (e.tag === 'svg') {
    let html = e.svgHtml
      .replace(/currentColor/g, s.color)
      .replace(/<svg /, `<svg xmlns="http://www.w3.org/2000/svg" `);
    const uri = 'data:image/svg+xml;utf8,' + encodeURIComponent(html);
    return `${ind}Image(${q(uri)})${fmtMods([frame(e, where), ...mods(e, parent, where, true).filter((x) => x.startsWith('.margin') || x.startsWith('.flex') || x.startsWith('.alignSelf'))].filter(Boolean), ind + '  ')}`;
  }
  const url = e.tag === 'img' ? e.src : bgUrl(s);
  if (url && !(kids.get(e.i) ?? []).some(worth)) {
    return `${ind}Image(${q(url)})${fmtMods([frame(e, where), `.contentFit("cover")`, ...mods(e, parent, where, true)].filter(Boolean), ind + '  ')}`;
  }
  if (e.text && !(kids.get(e.i) ?? []).some(worth)) {
    const m = [];
    const ft = snap('fontSize', px(s.fontSize), 'font', where);
    if (ft) m.push(`.font(${q(ft)})`);
    const fw = {
      300: 'light',
      400: 'regular',
      500: 'medium',
      600: 'semibold',
      700: 'bold',
      800: 'extrabold',
    }[s.fontWeight];
    if (fw && fw !== 'regular') m.push(`.weight(${q(fw)})`);
    const fg = colour(s.color, where);
    if (fg) m.push(`.foreground(${q(fg)})`);
    if (s.lineHeight !== 'normal') {
      const lt = snap('leadingPx', px(s.lineHeight), 'leading', where);
      if (lt) m.push(`.leading(${q(lt)})`);
    }
    if (s.letterSpacing !== 'normal' && px(s.letterSpacing))
      m.push(`.tracking(${q(num(px(s.letterSpacing)) + 'px')})`);
    const lc = parseInt(s.webkitLineClamp);
    if (lc > 0) m.push(`.lines(${lc})`);
    if (/underline/.test(s.textDecorationLine))
      gap('DOM B0960', '.underline not drawn by the DOM renderer (dropped)', where);
    if (/tabular/.test(s.fontVariantNumeric)) m.push('.monospacedDigit()');
    return `${ind}Text(${q((e.raw ?? e.text).trim())})${fmtMods([...m, ...mods(e, parent, where, true)], ind + '  ')}`;
  }
  const ch = (kids.get(e.i) ?? []).filter((c) => !SVGINNER.has(c.tag) && worth(c));
  const stack = s.flexDirection === 'row' ? 'HStack' : 'VStack';
  const body = ch.map((c) => emit(c, e, ind + '  ')).join('\n');
  let m = mods(e, parent, where);
  if (!ch.length) m = [frame(e, where), ...m].filter(Boolean);
  return `${ind}${stack} {${body ? '\n' + body + '\n' + ind : ''}}${fmtMods(m, ind + '  ')}`;
};

const roots = els.filter((e) => inside(e) && !(e.p >= 0 && inside(els[e.p])) && worth(e));
const fillH = Math.max(...roots.map((r) => r.h)) >= 0.95 * 900;
const src = `import Bloom

/// GENERATED by the route-B pilot from the rendered DOM of the original (region ${regionArg}); visual layer only.
public struct ${name}: View {
  public var body: some View {
    VStack {
${roots.map((r) => emit(r, null, '      ')).join('\n')}
    }
    .align("stretch")${fillH ? '\n    .frame(height: "full")' : ''}
    .colorPreset("blue")
  }
}
`;
writeFileSync(out, src);
if (gapsOut)
  writeFileSync(
    gapsOut,
    JSON.stringify(
      {
        rootWidth: Math.max(...roots.map((r) => r.w)),
        x0: Math.min(...roots.map((r) => r.x)),
        y0: Math.min(...roots.map((r) => r.y)),
        gaps,
      },
      null,
      1,
    ),
  );
console.log(
  `${out}: ${src.split('\n').length} lines, roots ${roots.length}, root width ${Math.max(...roots.map((r) => r.w))}, colour/opacity gaps ${gaps.length}`,
);
