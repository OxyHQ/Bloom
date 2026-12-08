// node matrixcmp.mjs <candTag> [baseTag=o]: whole-page comparison over the matrix of routes x widths x themes (+ hover)
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
const M = '/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/measure/out';
const cand = process.argv[2],
  base = process.argv[3] ?? 'o';
const names = readdirSync(M)
  .filter((f) => f.startsWith(base + '-') && f.endsWith('.json'))
  .map((f) => f.slice(base.length + 1, -5));
let tot = { n: 0, ok: 0, exact: 0, miss: 0, extra: 0 };
for (const n of names) {
  const a = `${M}/${base}-${n}.json`,
    b = `${M}/${cand}-${n}.json`;
  try {
    const out = execFileSync(
      'node',
      [
        '/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/measure/compare.mjs',
        a,
        b,
        '0,0,3000,6000',
      ],
      { encoding: 'utf8' },
    );
    const s = JSON.parse(out.trim().split('\n').pop());
    tot.n += s.origElements;
    tot.ok += s.within1px;
    tot.exact += s.within1pxAndStyle;
    tot.miss += s.missing;
    tot.extra += s.extra;
    console.log(
      n.padEnd(34),
      `elements ${String(s.origElements).padStart(4)}  ±1px ${String(s.pctGeometry).padStart(5)}%  +style ${String(s.pctExact).padStart(5)}%  missing ${s.missing} extra ${s.extra} styleDiffs ${s.styleDiffs} max ${s.maxAbsDelta}`,
    );
  } catch (e) {
    console.log(n.padEnd(34), 'compare failed', String(e.message).split('\n')[0]);
  }
}
console.log(
  `TOTAL ${cand} vs ${base}: ${tot.n} elements, ±1px ${((100 * tot.ok) / tot.n).toFixed(2)}%, ±1px+style ${((100 * tot.exact) / tot.n).toFixed(2)}%, missing ${tot.miss}, extra ${tot.extra}`,
);
