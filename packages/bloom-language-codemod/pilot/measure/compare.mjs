// Compare two extractions (original vs candidate) inside a region.
// node compare.mjs <orig.json> <cand.json> <region> [--dx n --dy n] [--detail] [--json out]
// region: sidebar | post | trends | a custom x0,y0,x1,y1
import { readFileSync, writeFileSync } from 'node:fs';
const argv = process.argv.slice(2);
const [fa, fb, regionName] = argv;
const flag = (n) => argv.includes(n);
const opt = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 ? Number(argv[i + 1]) : d;
};
const REG = {
  sidebar: [0, 0, 281, 900],
  post: [281, 101, 901, 706],
  trends: [915, 105, 1237, 360],
};
const reg = REG[regionName] ?? regionName.split(',').map(Number);
const A = JSON.parse(readFileSync(fa, 'utf8')).els;
const B = JSON.parse(readFileSync(fb, 'utf8')).els;
const dxB = opt('--dx', 0),
  dyB = opt('--dy', 0); // offset of the candidate's component relative to the original
const alpha = (c) => {
  const m = /rgba?\(([^)]*)\)/.exec(c);
  if (!m) return c === 'transparent' ? 0 : 1;
  const p = m[1].split(/[ ,\/]+/).filter(Boolean);
  return p.length > 3 ? Number(p[3]) : 1;
};
const isPaint = (e) => {
  const s = e.s;
  if (['img', 'svg', 'canvas', 'video'].includes(e.tag)) return 'media';
  if (alpha(s.backgroundColor) > 0) return 'box';
  if (s.backgroundImage && s.backgroundImage !== 'none') return 'box';
  if (s.boxShadow && s.boxShadow !== 'none') return 'box';
  for (const k of ['Top', 'Right', 'Bottom', 'Left'])
    if (parseFloat(s['border' + k + 'Width']) > 0 && alpha(s['border' + k + 'Color']) > 0)
      return 'box';
  return null;
};
const inReg = (x, y, w, h, dx = 0, dy = 0) => {
  const cx = x + w / 2 - dx,
    cy = y + h / 2 - dy;
  return cx >= reg[0] && cx <= reg[2] && cy >= reg[1] && cy <= reg[3];
};
const collect = (els, dx, dy) => {
  const texts = [],
    paints = [];
  for (const e of els) {
    if (e.tr && e.text && inReg(e.tr.x, e.tr.y, e.tr.w, e.tr.h, dx, dy))
      texts.push({ e, text: e.text, x: e.tr.x - dx, y: e.tr.y - dy, w: e.tr.w, h: e.tr.h });
    const p = isPaint(e);
    if (p && e.w > 0 && e.h > 0 && inReg(e.x, e.y, e.w, e.h, dx, dy))
      paints.push({ e, kind: p, x: e.x - dx, y: e.y - dy, w: e.w, h: e.h });
  }
  const ord = (a, b) => a.y - b.y || a.x - b.x;
  return { texts: texts.sort(ord), paints: paints.sort(ord) };
};
const a = collect(A, 0, 0),
  b = collect(B, dxB, dyB);
const rows = [];
const colorEq = (p, q) => {
  const n = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const x = n(p),
    y = n(q);
  if (x.length < 3 || y.length < 3) return p === q;
  for (let i = 0; i < 3; i++) if (Math.abs(x[i] - y[i]) > 1) return false;
  return Math.abs((x[3] ?? 1) - (y[3] ?? 1)) < 0.02;
};
const fam = (f) => f.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
// text: by string, k-th occurrence
const usedB = new Set();
for (const t of a.texts) {
  let idx = -1;
  for (let i = 0; i < b.texts.length; i++)
    if (!usedB.has(i) && b.texts[i].text === t.text) {
      idx = i;
      break;
    }
  if (idx < 0) {
    rows.push({ kind: 'text', key: t.text.slice(0, 40), missing: true });
    continue;
  }
  usedB.add(idx);
  const u = b.texts[idx];
  const d = { x: u.x - t.x, y: u.y - t.y, w: u.w - t.w, h: u.h - t.h };
  const diffs = [];
  const sa = t.e.s,
    sb = u.e.s;
  if (Math.abs(parseFloat(sa.fontSize) - parseFloat(sb.fontSize)) > 0.01)
    diffs.push(`fontSize ${sa.fontSize}->${sb.fontSize}`);
  if (String(sa.fontWeight) !== String(sb.fontWeight))
    diffs.push(`weight ${sa.fontWeight}->${sb.fontWeight}`);
  if (fam(sa.fontFamily) !== fam(sb.fontFamily))
    diffs.push(`family ${fam(sa.fontFamily)}->${fam(sb.fontFamily)}`);
  if (!colorEq(sa.color, sb.color)) diffs.push(`color ${sa.color}->${sb.color}`);
  if (sa.fontStyle !== sb.fontStyle) diffs.push('italic');
  if (sa.textDecorationLine !== sb.textDecorationLine)
    diffs.push(`deco ${sa.textDecorationLine}->${sb.textDecorationLine}`);
  rows.push({
    kind: 'text',
    key: t.text.slice(0, 40),
    d,
    diffs,
    ok1: Math.max(...Object.values(d).map(Math.abs)) <= 1,
  });
}
for (let i = 0; i < b.texts.length; i++)
  if (!usedB.has(i)) rows.push({ kind: 'text', key: b.texts[i].text.slice(0, 40), extra: true });
// paints: greedy nearest same-kind
const usedP = new Set();
for (const p of a.paints) {
  let best = -1,
    bc = 1e9;
  for (let i = 0; i < b.paints.length; i++) {
    if (usedP.has(i) || b.paints[i].kind !== p.kind) continue;
    const q = b.paints[i];
    const c = Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.w - p.w) + Math.abs(q.h - p.h);
    if (c < bc) {
      bc = c;
      best = i;
    }
  }
  const key = `${p.kind}:${p.e.tag}${p.e.src ? ' img' : ''} @${Math.round(p.x)},${Math.round(p.y)} ${Math.round(p.w)}x${Math.round(p.h)}`;
  if (best < 0 || bc > 60) {
    rows.push({ kind: p.kind, key, missing: true });
    continue;
  }
  usedP.add(best);
  const q = b.paints[best];
  const d = { x: q.x - p.x, y: q.y - p.y, w: q.w - p.w, h: q.h - p.h };
  const diffs = [];
  const sa = p.e.s,
    sb = q.e.s;
  if (p.kind === 'box') {
    if (!colorEq(sa.backgroundColor, sb.backgroundColor))
      diffs.push(`bg ${sa.backgroundColor}->${sb.backgroundColor}`);
    for (const k of ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']) {
      const ra = parseFloat(sa['border' + k + 'Radius']),
        rb = parseFloat(sb['border' + k + 'Radius']);
      if (
        Math.abs(Math.min(ra, p.h / 2) - Math.min(rb, q.h / 2)) > 0.5 &&
        Math.abs(ra - rb) > 0.5
      ) {
        diffs.push(`radius ${sa.borderTopLeftRadius}->${sb.borderTopLeftRadius}`);
        break;
      }
    }
    for (const k of ['Top', 'Right', 'Bottom', 'Left'])
      if (
        Math.abs(parseFloat(sa['border' + k + 'Width']) - parseFloat(sb['border' + k + 'Width'])) >
        0.01
      ) {
        diffs.push(`border${k} ${sa['border' + k + 'Width']}->${sb['border' + k + 'Width']}`);
        break;
      }
    if (Math.abs(parseFloat(sa.opacity) - parseFloat(sb.opacity)) > 0.01)
      diffs.push(`opacity ${sa.opacity}->${sb.opacity}`);
  }
  rows.push({ kind: p.kind, key, d, diffs, ok1: Math.max(...Object.values(d).map(Math.abs)) <= 1 });
}
for (let i = 0; i < b.paints.length; i++)
  if (!usedP.has(i))
    rows.push({
      kind: b.paints[i].kind,
      key: `${b.paints[i].kind}:${b.paints[i].e.tag} @${Math.round(b.paints[i].x)},${Math.round(b.paints[i].y)} ${Math.round(b.paints[i].w)}x${Math.round(b.paints[i].h)}`,
      extra: true,
    });
const orig = rows.filter((r) => !r.extra);
const matched = orig.filter((r) => !r.missing);
const ok1 = matched.filter((r) => r.ok1);
const styleOk = matched.filter((r) => r.ok1 && r.diffs.length === 0);
const sum = {
  region: regionName,
  origElements: orig.length,
  matched: matched.length,
  missing: orig.length - matched.length,
  extra: rows.filter((r) => r.extra).length,
  within1px: ok1.length,
  within1pxAndStyle: styleOk.length,
  pctGeometry: +((100 * ok1.length) / Math.max(1, orig.length)).toFixed(1),
  pctExact: +((100 * styleOk.length) / Math.max(1, orig.length)).toFixed(1),
  styleDiffs: matched.reduce((n, r) => n + r.diffs.length, 0),
  maxAbsDelta: +Math.max(
    0,
    ...matched.map((r) => Math.max(...Object.values(r.d).map(Math.abs))),
  ).toFixed(1),
  meanAbsDelta: +(
    matched.reduce((n, r) => n + Object.values(r.d).reduce((s, v) => s + Math.abs(v), 0) / 4, 0) /
    Math.max(1, matched.length)
  ).toFixed(2),
};
console.log(JSON.stringify(sum));
if (flag('--detail'))
  for (const r of rows)
    if (r.missing || r.extra || !r.ok1 || r.diffs?.length)
      console.log(
        r.missing ? 'MISSING' : r.extra ? 'EXTRA  ' : 'DIFF   ',
        r.kind,
        r.key,
        r.d
          ? `dx=${r.d.x.toFixed(1)} dy=${r.d.y.toFixed(1)} dw=${r.d.w.toFixed(1)} dh=${r.d.h.toFixed(1)}`
          : '',
        (r.diffs || []).join('; '),
      );
const jo = argv.indexOf('--json');
if (jo >= 0) writeFileSync(argv[jo + 1], JSON.stringify({ sum, rows }));
