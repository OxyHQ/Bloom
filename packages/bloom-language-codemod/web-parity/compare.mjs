// Strict comparison of two extractions of the same page (original vs converted).
//
// Every visible element of the original is paired with one of the candidate's (by the tree: the
// children of a pair are aligned by tag and own text) and must, within ±1 px, have the same box
// and text box and, exactly, the same computed style (colours to one channel step). An element the
// candidate lacks is `missing`; one it adds is `extra` and fails only if it paints, draws text or
// is media (an invisible wrapper changes nothing a person sees).
import { STYLE_PROPS } from './extract.mjs';

export const BOX_TOLERANCE = 1;
const PX = new Set([
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'gap',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
]);
const COLOR = new Set([
  'color',
  'backgroundColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
]);

const nums = (c) => (String(c).match(/-?[\d.]+/g) || []).map(Number);
const colorEq = (a, b) => {
  const x = nums(a),
    y = nums(b);
  if (x.length < 3 || y.length < 3) return a === b;
  for (let i = 0; i < 3; i++) if (Math.abs(x[i] - y[i]) > 1) return false;
  return Math.abs((x[3] ?? 1) - (y[3] ?? 1)) < 0.02;
};
const alpha = (c) => {
  const n = nums(c);
  return n.length > 3 ? n[3] : /transparent/.test(c) ? 0 : 1;
};
const family = (f) => String(f).split(',')[0].replace(/["']/g, '').trim().toLowerCase();

/** What differs in one computed property, if anything. */
function styleDiff(k, a, b) {
  if (a === b) return null;
  if (COLOR.has(k)) return colorEq(a, b) ? null : [a, b];
  if (PX.has(k)) return Math.abs(parseFloat(a) - parseFloat(b)) <= 0.01 ? null : [a, b];
  if (k === 'opacity') return Math.abs(parseFloat(a) - parseFloat(b)) <= 0.005 ? null : [a, b];
  if (k === 'fontFamily') return family(a) === family(b) ? null : [a, b];
  // A shadow, filter or transform is a list of numbers and colours.
  if (k === 'boxShadow' || k === 'transform' || k === 'filter' || k === 'backdropFilter') {
    const x = nums(a),
      y = nums(b);
    return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 0.5) ? null : [a, b];
  }
  return [a, b];
}

const paints = (e) => {
  const s = e.s;
  if (['img', 'svg', 'canvas', 'video'].includes(e.tag)) return true;
  if (e.text) return true;
  if (alpha(s.backgroundColor) > 0 || (s.backgroundImage && s.backgroundImage !== 'none'))
    return true;
  if (s.boxShadow && s.boxShadow !== 'none') return true;
  return ['Top', 'Right', 'Bottom', 'Left'].some(
    (k) =>
      parseFloat(s[`border${k}Width`]) > 0 &&
      alpha(s[`border${k}Color`]) > 0 &&
      s[`border${k}Style`] !== 'none',
  );
};

function childrenOf(els) {
  const kids = els.map(() => []);
  const roots = [];
  for (const e of els) (e.p >= 0 ? kids[e.p] : roots).push(e.i);
  return { kids, roots };
}

/** Pairs [originalIndex, candidateIndex] by walking both trees. */
export function align(O, C) {
  const ko = childrenOf(O),
    kc = childrenOf(C);
  const pairs = [];
  const sim = (a, b) =>
    O[a].tag === C[b].tag ? (O[a].text === C[b].text ? 2 : O[a].text && C[b].text ? 0 : 1) : 0;
  const walk = (as, bs) => {
    const n = as.length,
      m = bs.length;
    // Longest common subsequence by tag, own text breaking ties.
    const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) {
        const s = sim(as[i], bs[j]);
        dp[i][j] = Math.max(
          dp[i + 1][j],
          dp[i][j + 1],
          s > 0 ? dp[i + 1][j + 1] + 1 + (s === 2 ? 0.01 : 0) : 0,
        );
      }
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      const s = sim(as[i], bs[j]);
      if (s > 0 && dp[i][j] === dp[i + 1][j + 1] + 1 + (s === 2 ? 0.01 : 0)) {
        pairs.push([as[i], bs[j]]);
        walk(ko.kids[as[i]], kc.kids[bs[j]]);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
      else j++;
    }
  };
  walk(ko.roots, kc.roots);
  return pairs;
}

const box = (a, b, tol) => ['x', 'y', 'w', 'h'].filter((k) => Math.abs(a[k] - b[k]) > tol);

/**
 * compare(original, candidate, { components }) →
 *   { elements, exact, within1px, missing, extra, styleDiffs, maxDelta, diffs: [{ o, c, kind, ... }],
 *     markupChanged, pairs, components: { name: { elements, exact } } }
 * `components`: { name: ownerFunctionName | [names] } — an element belongs to one when the candidate's
 * React owners include one of them (a build that keeps function names).
 */
export function compare(
  orig,
  cand,
  { components = {}, tol = BOX_TOLERANCE, unstable = new Set() } = {},
) {
  const O = orig.els,
    C = cand.els;
  const cnames = cand.names ?? [];
  const ownerNames = (c) => (c.o ?? []).map((i) => cnames[i]);
  const pairs = align(O, C);
  const pairOf = new Map(pairs);
  const usedC = new Set(pairs.map((p) => p[1]));
  const diffs = [];
  let maxDelta = 0,
    markupChanged = 0,
    exact = 0,
    within = 0,
    styleDiffs = 0;
  const comp = Object.fromEntries(
    Object.keys(components).map((n) => [n, { elements: 0, exact: 0 }]),
  );
  const mark = (e, ok) => {
    const c = C[pairOf.get(e.i)];
    const owners = ownerNames(c);
    for (const [name, list] of Object.entries(components)) {
      if (![].concat(list).some((o) => owners.includes(o))) continue;
      comp[name].elements++;
      if (ok) comp[name].exact++;
    }
  };
  for (const e of O) {
    if (unstable.has(e.i)) continue;
    const j = pairOf.get(e.i);
    if (j === undefined) {
      diffs.push({ o: e.i, kind: 'missing', tag: e.tag, text: e.text, x: e.x, y: e.y });
      continue;
    }
    const c = C[j];
    const mine = [];
    const bad = box(e, c, tol);
    if (bad.length)
      mine.push({
        o: e.i,
        c: j,
        kind: 'box',
        tag: e.tag,
        text: e.text,
        delta: Object.fromEntries(bad.map((k) => [k, +(c[k] - e[k]).toFixed(2)])),
      });
    for (const k of ['x', 'y', 'w', 'h']) maxDelta = Math.max(maxDelta, Math.abs(c[k] - e[k]));
    if (e.tr && c.tr) {
      const tb = box(e.tr, c.tr, tol);
      if (tb.length)
        mine.push({
          o: e.i,
          c: j,
          kind: 'text-box',
          tag: e.tag,
          text: e.text,
          delta: Object.fromEntries(tb.map((k) => [k, +(c.tr[k] - e.tr[k]).toFixed(2)])),
        });
    } else if (!!e.tr !== !!c.tr)
      mine.push({
        o: e.i,
        c: j,
        kind: 'text-box',
        tag: e.tag,
        text: e.text,
        delta: { text: 'one side has no text box' },
      });
    if (e.text !== c.text)
      mine.push({ o: e.i, c: j, kind: 'text', tag: e.tag, text: e.text, got: c.text });
    if ((e.src ?? '') !== (c.src ?? ''))
      mine.push({ o: e.i, c: j, kind: 'media', tag: e.tag, text: e.src, got: c.src });
    for (const k of STYLE_PROPS) {
      const d = styleDiff(k, e.s[k], c.s[k]);
      if (d) {
        mine.push({
          o: e.i,
          c: j,
          kind: 'style',
          prop: k,
          tag: e.tag,
          text: e.text,
          was: d[0],
          got: d[1],
        });
        styleDiffs++;
      }
    }
    if ((e.cls ?? '') !== (c.cls ?? '')) markupChanged++;
    if (!mine.some((m) => m.kind === 'box' || m.kind === 'text-box')) within++;
    if (mine.length === 0) exact++;
    mark(e, mine.length === 0);
    diffs.push(...mine);
  }
  let extra = 0;
  for (const c of C)
    if (!usedC.has(c.i) && paints(c)) {
      extra++;
      diffs.push({ c: c.i, kind: 'extra', tag: c.tag, text: c.text, x: c.x, y: c.y });
    }
  for (const d of diffs) if (d.c !== undefined && C[d.c].o) d.owners = ownerNames(C[d.c]);
  const missing = diffs.filter((d) => d.kind === 'missing').length;
  return {
    elements: O.length - unstable.size,
    unstable: unstable.size,
    pairs: pairs.length,
    within1px: within,
    exact,
    missing,
    extra,
    styleDiffs,
    maxDelta: +maxDelta.toFixed(2),
    markupChanged,
    pctWithin1px: +((100 * within) / Math.max(1, O.length - unstable.size)).toFixed(2),
    pctExact: +((100 * exact) / Math.max(1, O.length - unstable.size)).toFixed(2),
    diffs,
    components: comp,
  };
}

/**
 * The original elements that do not render the same twice (a list that measures itself a beat later,
 * a timer): those of `a` that differ from the same page rendered again, `b`. The gate leaves them out,
 * and says how many.
 */
export function unstableElements(a, b, options = {}) {
  const same = compare(a, b, options);
  return new Set(same.diffs.filter((d) => d.o !== undefined).map((d) => d.o));
}
