// Tailwind -> Bloom table coverage over Mention's remaining TSX (static class strings only)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const T = JSON.parse(
  readFileSync(
    '/Users/nate/Developer/OxyHQ/Bloom/.worktrees/convert-pilot/packages/bloom-language/codemod/classnames.generated.json',
    'utf8',
  ),
).utilities;
const root = '/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/app';
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    if (n === 'node_modules' || n.startsWith('.') || /__tests__|\.test\./.test(n)) continue;
    const p = join(d, n);
    statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(p) && files.push(p);
  }
};
walk(root);
const rows = { all: { total: 0, st: {}, miss: {} }, three: { total: 0, st: {}, miss: {} } };
const three = /TrendItemRow|Feed\/PostItem|useMentionSidebar/;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/g)) {
    const str = (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' ');
    for (const raw of str.split(/\s+/).filter(Boolean)) {
      const base = raw.replace(/^(?:[a-z0-9-]+:)+/, '').replace(/^!/, '');
      const variant = raw !== base;
      const e = T[base] ?? T[raw];
      const st = e ? e.status : 'not-in-table';
      for (const k of three.test(f) ? ['all', 'three'] : ['all']) {
        const r = rows[k];
        r.total++;
        r.st[st] = (r.st[st] ?? 0) + 1;
        if (!e || !['mapped', 'structure', 'drop'].includes(st))
          r.miss[base] = (r.miss[base] ?? 0) + 1;
      }
    }
  }
}
for (const k of Object.keys(rows)) {
  const r = rows[k];
  console.log(
    k,
    r.total,
    Object.entries(r.st)
      .sort((a, b) => b[1] - a[1])
      .map(([s, n]) => `${s} ${n} (${((100 * n) / r.total).toFixed(1)}%)`)
      .join(', '),
  );
  console.log(
    '  top unmapped:',
    Object.entries(r.miss)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([c, n]) => `${c}x${n}`)
      .join(' '),
  );
}
const ex = [
  'p-4',
  'px-3',
  'gap-2',
  'mb-0.5',
  'text-muted-foreground',
  'bg-primary/10',
  'text-[13px]',
  'text-sm',
  'font-semibold',
  'rounded-full',
  'shadow-md',
  'flex-row',
  'items-center',
  'justify-between',
  'flex-1',
  'border-border',
  'opacity-70',
  'w-[50px]',
  'web:cursor-pointer',
  'h-4.5',
];
for (const c of ex)
  console.log(c.padEnd(24), T[c] ? `${T[c].status.padEnd(9)} ${T[c].language}` : 'not in table');
