// Per-file outcome of `bloom migrate --print` over the stage-1 output: status, TS imports left, lines (of the original .tsx).
import { readFileSync, existsSync } from 'node:fs';
const txt = readFileSync(
  '/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/out-migrate-print.txt',
  'utf8',
);
const parts = txt.split(/^\/\/ ===== /m).slice(1);
const rows = [];
for (const p of parts) {
  const head = p.split('\n', 1)[0];
  const m = /^(.*?) \((.*)\)$/.exec(head);
  const file = m[1],
    status = m[2];
  const body = p.slice(head.length);
  const tsImports = (body.match(/^(?:import|\}) .*from "[^"]*"$/gm) || []).filter(
    (l) => !/\.bloom"$/.test(l),
  ).length;
  const orig = '/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/app/' + file;
  const lines = existsSync(orig) ? readFileSync(orig, 'utf8').split('\n').length : 0;
  const usesClass = /className:/.test(body);
  rows.push({ file, status, tsImports, lines, usesClass });
}
const agg = (f) => {
  const r = rows.filter(f);
  return { files: r.length, lines: r.reduce((n, x) => n + x.lines, 0) };
};
const tot = agg(() => true);
const out = {
  total: tot,
  migrated: agg((r) => r.status === 'migrated'),
  needsReview: agg((r) => r.status === 'needs review'),
  refused: agg((r) => r.status === 'refused'),
  migratedNoTsImport: agg((r) => r.status === 'migrated' && r.tsImports === 0),
  migratedNoTsNoClass: agg((r) => r.status === 'migrated' && r.tsImports === 0 && !r.usesClass),
  migratedWithClassName: agg((r) => r.status !== 'refused' && r.usesClass),
};
console.log(JSON.stringify(out, null, 1));
const pct = (a) =>
  ((100 * a.lines) / tot.lines).toFixed(1) +
  '% lines, ' +
  ((100 * a.files) / tot.files).toFixed(1) +
  '% files';
for (const k of Object.keys(out)) if (k !== 'total') console.log(k.padEnd(24), pct(out[k]));
console.log(
  JSON.stringify(rows.filter((r) => /TrendItemRow|Feed\/PostItem|useMentionSidebar/.test(r.file))),
);
