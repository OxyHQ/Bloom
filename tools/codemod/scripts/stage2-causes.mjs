#!/usr/bin/env node
// Why `bloom migrate` (stage 2: TSX to .bloom) refuses files, by the lines they hold.
//
//   cd <app>; bloom migrate --report . > report.txt
//   node scripts/stage2-causes.mjs report.txt <app dir> [--top 25]
//
// Each refused file is put under the first reason `bloom migrate` gives for it (the one that stops it);
// the table is that reason's files, lines (of the .tsx) and share of all refused lines.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const report = readFileSync(argv[0], 'utf8');
const app = resolve(argv[1] ?? '.');
const top = Number(argv[argv.indexOf('--top') + 1] || 25);
const lines = (file) =>
  existsSync(join(app, file)) ? readFileSync(join(app, file), 'utf8').split('\n').length : 0;

const files = report.slice(report.indexOf('\nfiles:\n')).split('\n').slice(2).filter(Boolean);
const rows = [];
for (const row of files) {
  const m = /^\s+(migrated|needs review|refused)\s+(\S.*?\.tsx?)(?:\s+(.*))?$/.exec(row);
  if (!m) continue;
  const [, status, file, rest = ''] = m;
  // "(9 review marker(s)):96  statement:throw: …" or "(2 review marker(s))  bloomc:B0205: …"
  const reason =
    /(?:\)|:\d+)\s+((?:hand-port:)?[\w-]+:[\w-]*)/.exec(rest)?.[1] ??
    (rest.trim().split(':').slice(0, 2).join(':') || '(none)');
  rows.push({ status, file: file.replace(/^\.\//, ''), reason });
}
const all = rows.reduce((n, r) => n + lines(r.file), 0);
const by = (status) => rows.filter((r) => r.status === status);
const share = (list) =>
  `${list.length} files, ${list.reduce((n, r) => n + lines(r.file), 0)} lines (${((100 * list.reduce((n, r) => n + lines(r.file), 0)) / all).toFixed(1)}%)`;
console.log(
  `migrated: ${share(by('migrated'))}\nneeds review: ${share(by('needs review'))}\nrefused: ${share(by('refused'))}\n`,
);
const groups = new Map();
for (const r of by('refused')) {
  const g = groups.get(r.reason) ?? { files: 0, lines: 0, example: r.file };
  g.files++;
  g.lines += lines(r.file);
  groups.set(r.reason, g);
}
const refusedLines = by('refused').reduce((n, r) => n + lines(r.file), 0);
console.log(
  '| First reason | Files | Lines | Share of refused lines | Example |\n| --- | ---: | ---: | ---: | --- |',
);
for (const [reason, g] of [...groups].sort((a, b) => b[1].lines - a[1].lines).slice(0, top))
  console.log(
    `| \`${reason}\` | ${g.files} | ${g.lines} | ${((100 * g.lines) / refusedLines).toFixed(1)}% | ${g.example} |`,
  );
