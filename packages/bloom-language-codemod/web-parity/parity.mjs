#!/usr/bin/env node
// The parity gate: renders the ORIGINAL app and the CONVERTED app in the same states, extracts every
// element, and fails if any element moves more than 1 px or changes computed style.
//
//   node web-parity/parity.mjs serve <dist dir> <port>            serve a web build (single-page fallback)
//   node web-parity/parity.mjs record --original <url> [--only id,id]
//                                                                  record the network of each route from the original
//   node web-parity/parity.mjs run --original <url> --candidate <url> [--only id,id] [--out dir] [--manifest conversion.json]
//                                                                  render both, compare, write the report; exit 1 on any deviation
//   node web-parity/parity.mjs check <dir>                        compare stored extractions (o-<case>.json / c-<case>.json): no browser
//
// Cases (routes, widths, themes, hover, components) are in cases.json; the recorded network in har/.
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare } from './compare.mjs';
import { extractPage, launch } from './extract.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const CASES = JSON.parse(readFileSync(opt('--cases', join(HERE, 'cases.json')), 'utf8'));
const only = opt('--only', '') ? opt('--only').split(',') : null;

export function allCases(spec = CASES) {
  const out = [];
  for (const route of Object.keys(spec.routes))
    for (const width of spec.widths)
      for (const theme of spec.themes) out.push({ id: `${route}-${width}-${theme}`, route, width, theme });
  for (const h of spec.hover) out.push(h);
  return out.filter((c) => !only || only.includes(c.id));
}

function serve(dir, port) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
  createServer((req, res) => {
    let file = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) file = join(dir, 'index.html');
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  }).listen(Number(port), () => console.log(`serving ${dir} on http://localhost:${port}`));
}

const stateOf = (c, base, harMode) => {
  const r = CASES.routes[c.route];
  return {
    url: new URL(r.path, base).href, width: c.width, height: CASES.height, theme: c.theme, hover: c.hover, wait: r.wait,
    harFile: join(HERE, r.har), harMode,
  };
};

const pct = (n, d) => (d === 0 ? 'n/a' : `${((100 * n) / d).toFixed(d === n ? 0 : 2)}%`);

/** Original | candidate with a red frame on every element that deviates, as one image. */
async function sideBySide(browser, shotO, shotC, diffs, cands, file) {
  const frames = diffs.filter((d) => d.c !== undefined).map((d) => cands[d.c]).filter(Boolean)
    .map((e) => `<div style="position:absolute;left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px;outline:2px solid red"></div>`).join('');
  // A page set from a string cannot read file:// images: the screenshots go in as data URLs.
  const img = (src, extra = '') => `<div style="position:relative;display:inline-block;vertical-align:top;margin:0 6px"><img src="data:image/png;base64,${readFileSync(src).toString('base64')}">${extra}</div>`;
  const page = await browser.newPage({ viewport: { width: 2600, height: 1000 } });
  await page.setContent(`<body style="margin:6px;background:#888;white-space:nowrap">${img(shotO)}${img(shotC, frames)}</body>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
}

function report(results, out, manifest) {
  const lines = [];
  const tot = results.reduce((t, r) => ({ n: t.n + r.cmp.elements, w: t.w + r.cmp.within1px, e: t.e + r.cmp.exact, m: t.m + r.cmp.missing, x: t.x + r.cmp.extra, s: t.s + r.cmp.styleDiffs, k: t.k + r.cmp.markupChanged }), { n: 0, w: 0, e: 0, m: 0, x: 0, s: 0, k: 0 });
  lines.push('# Parity report', '', '| State | Elements | ±1 px | ±1 px + style | Missing | Extra | Style diffs | Max delta (px) | Markup changed |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const { id, cmp: c } of results)
    lines.push(`| ${id} | ${c.elements} | ${pct(c.within1px, c.elements)} | ${pct(c.exact, c.elements)} | ${c.missing} | ${c.extra} | ${c.styleDiffs} | ${c.maxDelta} | ${c.markupChanged} |`);
  lines.push(`| **Total** | ${tot.n} | ${pct(tot.w, tot.n)} | ${pct(tot.e, tot.n)} | ${tot.m} | ${tot.x} | ${tot.s} | | ${tot.k} |`, '');
  const names = Object.keys(results[0]?.cmp.components ?? {});
  if (names.length) {
    lines.push('## Per component (elements rendered by it, exact / total)', '', `| Component | ${results.map((r) => r.id).join(' | ')} |`, `| --- | ${results.map(() => '---:').join(' | ')} |`);
    for (const n of names) lines.push(`| ${n} | ${results.map((r) => { const c = r.cmp.components[n]; return c.elements ? `${c.exact}/${c.elements}` : '-'; }).join(' | ')} |`);
    lines.push('');
  }
  if (manifest) {
    lines.push('## Per file', '', '| File | Method | Rendered (elements) | Deviating | Parity |', '| --- | --- | ---: | ---: | --- |');
    for (const f of manifest.files) {
      let seen = 0, bad = 0;
      for (const { cmp } of results) {
        const own = cmp.byFile?.[f.file];
        if (own) { seen += own.elements; bad += own.deviating; }
      }
      f.parity = seen === 0 ? 'not rendered in any state' : bad === 0 ? '100%' : `${bad} deviating of ${seen}`;
      lines.push(`| ${f.file} | ${f.method} | ${seen} | ${bad} | ${f.parity} |`);
    }
    lines.push('');
  }
  const deviating = results.filter((r) => r.cmp.diffs.length);
  if (deviating.length) {
    lines.push('## Deviations (first 25 per state)', '');
    for (const { id, cmp } of deviating) {
      lines.push(`### ${id}`);
      for (const d of cmp.diffs.slice(0, 25)) lines.push(`- ${d.kind}${d.prop ? ` ${d.prop}` : ''} <${d.tag}> ${JSON.stringify((d.text ?? '').slice(0, 40))} ${d.delta ? JSON.stringify(d.delta) : d.was !== undefined ? `${d.was} -> ${d.got}` : ''} ${d.owners ? `[${d.owners.slice(0, 3).join('>')}]` : ''}`);
      lines.push('');
    }
  }
  writeFileSync(join(out, 'report.md'), lines.join('\n'));
  return tot;
}

/** Attribute each element to the files whose components render it. */
function byFile(cmp, cands, names, manifest) {
  cmp.byFile = {};
  for (const f of manifest.files) {
    const owners = new Set(f.owners);
    const mine = (c) => (c.o ?? []).some((i) => owners.has(names[i]));
    const cs = cands.filter(mine);
    const idx = new Set(cs.map((c) => c.i));
    cmp.byFile[f.file] = { elements: cs.length, deviating: new Set(cmp.diffs.filter((d) => d.c !== undefined && idx.has(d.c)).map((d) => d.c)).size };
  }
}

async function main() {
  if (cmd === 'serve') return serve(resolve(argv[1]), argv[2]);
  if (cmd === 'check') {
    const dir = resolve(argv[1]);
    const ids = readdirSync(dir).filter((f) => f.startsWith('o-') && f.endsWith('.json')).map((f) => f.slice(2, -5)).filter((id) => !only || only.includes(id));
    const results = ids.map((id) => ({ id, cmp: compare(JSON.parse(readFileSync(join(dir, `o-${id}.json`))), JSON.parse(readFileSync(join(dir, `c-${id}.json`))), { components: CASES.components }) }));
    const out = resolve(opt('--out', dir));
    const t = report(results, out, null);
    console.log(readFileSync(join(out, 'report.md'), 'utf8').split('\n').slice(0, results.length + 6).join('\n'));
    process.exit(t.e === t.n && t.m === 0 && t.x === 0 ? 0 : 1);
  }
  const original = opt('--original');
  if (!original) throw new Error('--original <url> is required');
  const browser = await launch();
  if (cmd === 'record') {
    mkdirSync(join(HERE, 'har'), { recursive: true });
    const done = new Set();
    for (const c of allCases()) {
      if (done.has(c.route)) continue;
      done.add(c.route);
      await extractPage(browser, stateOf(c, original, 'record'));
      console.log(`recorded ${CASES.routes[c.route].har}`);
    }
    await browser.close();
    return;
  }
  if (cmd !== 'run') throw new Error(`unknown command ${cmd}\n${readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 12).join('\n')}`);
  const candidate = opt('--candidate');
  if (!candidate) throw new Error('--candidate <url> is required');
  const out = resolve(opt('--out', join(HERE, 'out')));
  mkdirSync(join(out, 'sbs'), { recursive: true });
  const manifestFile = opt('--manifest');
  const manifest = manifestFile ? JSON.parse(readFileSync(manifestFile, 'utf8')) : null;
  const components = { ...CASES.components };
  const results = [];
  for (const c of allCases()) {
    const shotO = join(out, `o-${c.id}.png`), shotC = join(out, `c-${c.id}.png`);
    const o = await extractPage(browser, { ...stateOf(c, original, 'replay'), shot: shotO });
    const k = await extractPage(browser, { ...stateOf(c, candidate, 'replay'), shot: shotC });
    writeFileSync(join(out, `o-${c.id}.json`), JSON.stringify(o));
    writeFileSync(join(out, `c-${c.id}.json`), JSON.stringify(k));
    const cmp = compare(o, k, { components });
    if (manifest) byFile(cmp, k.els, k.names, manifest);
    if (cmp.diffs.length) await sideBySide(browser, shotO, shotC, cmp.diffs, k.els, join(out, 'sbs', `${c.id}.png`));
    results.push({ id: c.id, cmp });
    console.log(`${c.id.padEnd(22)} elements ${cmp.elements}  ±1px ${pct(cmp.within1px, cmp.elements)}  exact ${pct(cmp.exact, cmp.elements)}  missing ${cmp.missing} extra ${cmp.extra} styleDiffs ${cmp.styleDiffs}`);
  }
  await browser.close();
  const t = report(results, out, manifest);
  writeFileSync(join(out, 'report.json'), JSON.stringify(results.map(({ id, cmp }) => ({ id, ...cmp, diffs: cmp.diffs.slice(0, 200) })), null, 1));
  if (manifest) writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
  console.log(`TOTAL ${t.n} elements, ±1px ${pct(t.w, t.n)}, exact ${pct(t.e, t.n)}, missing ${t.m}, extra ${t.x}, style diffs ${t.s}, markup changed ${t.k}`);
  process.exit(t.e === t.n && t.m === 0 && t.x === 0 ? 0 : 1);
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) await main();
