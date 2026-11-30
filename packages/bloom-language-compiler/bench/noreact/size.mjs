#!/usr/bin/env node
// What a page loads before it draws: the entry chunk and every chunk it imports statically
// (a dynamic `import()` is left out), minified, gzip and brotli; and the packages in it.
//
//   node size.mjs <out dir> [--top N]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const dir = process.argv[2];
const top = Number(process.argv[process.argv.indexOf('--top') + 1]) || 0;
// esbuild's metafile when the build wrote one (the React path); else the chunks read back from
// the entry's static imports (the DOM build, bundled by bun).
const metaPath = join(dir, 'meta.json');
const outputs = existsSync(metaPath)
  ? JSON.parse(readFileSync(metaPath, 'utf8')).outputs
  : chunksOf(dir);
function chunksOf(root) {
  const out = {};
  for (const f of readdirSync(root).filter((n) => n.endsWith('.js') || n.endsWith('.css'))) {
    const text = readFileSync(join(root, f), 'utf8');
    const imports = [...text.matchAll(/(?:import|from)\s*["']\.\/([\w.-]+\.js)["']/g)].map((m) => ({
      path: m[1],
      kind: 'import-statement',
    }));
    out[f] = {
      entryPoint: f === 'entry.js' ? 'entry.js' : undefined,
      imports,
      inputs: { [`(dom) ${f}`]: { bytesInOutput: text.length } },
    };
  }
  return out;
}
const entryOut = Object.keys(outputs).find((o) =>
  /entry\.[jt]sx?$/.test(outputs[o].entryPoint ?? ''),
);
const initial = new Set();
const walk = (o) => {
  if (initial.has(o)) return;
  initial.add(o);
  for (const i of outputs[o].imports ?? [])
    if (i.kind === 'import-statement' && outputs[i.path]) walk(i.path);
};
walk(entryOut);
const lazy = Object.keys(outputs).filter((o) => o.endsWith('.js') && !initial.has(o));
const sum = (files) => {
  let min = 0;
  let gz = 0;
  let br = 0;
  for (const f of files) {
    const bytes = readFileSync(join(dir, basename(f)));
    min += bytes.length;
    gz += gzipSync(bytes, { level: 9 }).length;
    br += brotliCompressSync(bytes).length;
  }
  return { min, gz, br };
};
const root = (p) => {
  const parts = p.split('node_modules/');
  if (parts.length === 1) return `(app) ${p.split('/').slice(-2).join('/')}`;
  const seg = parts.at(-1).split('/');
  return seg[0].startsWith('@') ? `${seg[0]}/${seg[1]}` : seg[0];
};
const byPackage = new Map();
for (const o of initial)
  for (const [k, v] of Object.entries(outputs[o].inputs))
    byPackage.set(root(k), (byPackage.get(root(k)) ?? 0) + v.bytesInOutput);
const kib = (n) => `${(n / 1024).toFixed(1)} KiB`;
const s = sum([...initial]);
const l = sum(lazy);
const css = Object.keys(outputs).filter((o) => o.endsWith('.css'));
const c = sum(css);
const report = {
  initial: { chunks: initial.size, ...s },
  lazy: { chunks: lazy.length, ...l },
  css: c,
  packages: [...byPackage].sort((a, b) => b[1] - a[1]).slice(0, top || 25),
};
console.log(
  `initial JS (${initial.size} chunks): ${kib(s.min)} min, ${kib(s.gz)} gzip, ${kib(s.br)} brotli; ` +
    `lazy (${lazy.length}): ${kib(l.min)} min; CSS: ${kib(c.min)} (${kib(c.gz)} gzip)`,
);
for (const [k, v] of report.packages) console.log(`  ${kib(v).padStart(11)}  ${k}`);
if (process.argv.includes('--json')) console.log(JSON.stringify(report));
