#!/usr/bin/env node
// Measures the two web builds of one screen in Chrome (ADR 0004): today's React path and the
// DOM backend. Interleaved runs, each in a fresh browser context, with a mid-range phone's
// conditions (412×915, CPU throttled 4×). Per run:
//
// - load: first contentful paint, and the screen ready (its `.task` printing `BENCH
//   settings-ready`, after its preferences are applied);
// - memory after load: the JS heap after a forced GC, the DOM's element count;
// - interaction: `--taps` taps on the "Likes" switch, `--gap` ms apart, by real input events
//   (CDP). Per tap: input to next paint (pointerdown's timestamp to the frame after the click's
//   work, rAF then a task), the Event Timing API's duration (what INP reports, 8 ms granular,
//   ≥16 ms only), and the screen's own `BENCH toggle` span (the switch's handler to the
//   committed `.onChange`, the same `.bloom` source on both);
// - rendering cost over the taps: script, style and layout time (CDP Performance metrics);
// - memory after the taps.
//
//   node measure.mjs --react <dir> --dom <dir> [--runs 10] [--taps 20] [--gap 600] [--throttle 4] [--json out.json] [--gate]
//
// `--gate` (ADR 0004's per-screen gate): exits 1 unless the DOM build is no worse than the React
// path on every row (each is lower-is-better), and neither build threw.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const builds = { react: resolve(arg('react')), dom: resolve(arg('dom')) };
const RUNS = Number(arg('runs', 10));
const TAPS = Number(arg('taps', 20));
const GAP = Number(arg('gap', 600));
const THROTTLE = Number(arg('throttle', 4));

function loadPuppeteer() {
  for (const c of ['puppeteer-core', join(homedir(), 'Oxy/Bloom/node_modules/puppeteer-core')]) {
    try {
      return require(c);
    } catch {}
  }
  throw new Error('puppeteer-core not found');
}
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(homedir(), '.cache/puppeteer/chrome');
  return join(root, readdirSync(root).sort().at(-1), 'chrome-linux64/chrome');
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};
const server = createServer((req, res) => {
  const [, which, ...rest] = req.url.split('?')[0].split('/');
  const root = builds[which];
  if (!root) return res.writeHead(404).end();
  try {
    const file = join(root, rest.join('/') || 'index.html');
    const body = readFileSync(file);
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

// Installed before the page's own scripts.
const PROBE = `(() => {
  const b = (window.__bench = { marks: {}, toggles: [], inp: [], events: [] });
  // The standard library's print (\`[print] …\` through console.info), on both paths.
  for (const level of ['log', 'info']) {
    const log = console[level].bind(console);
    console[level] = (...a) => {
      const s = a.map(String).join(' ');
      const at = s.indexOf('BENCH ');
      if (at !== -1) {
        const line = s.slice(at);
        if (line.startsWith('BENCH settings-ready')) b.marks.ready = performance.now();
        else if (line.startsWith('BENCH toggle ')) b.toggles.push(Number(line.slice(13)));
      }
      log(...a);
    };
  }
  let down = 0;
  addEventListener('pointerdown', (e) => { down = e.timeStamp; }, true);
  addEventListener('click', () => {
    const t0 = down;
    requestAnimationFrame(() => setTimeout(() => b.inp.push(performance.now() - t0), 0));
  }, true);
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.interactionId) b.events.push({ id: e.interactionId, name: e.name, d: e.duration });
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
})();`;

const puppeteer = loadPuppeteer();
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  args: ['--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'],
});

async function metrics(cdp) {
  const { metrics: m } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(m.map((x) => [x.name, x.value]));
}

async function heap(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return usedSize;
}

async function run(which) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({
    width: 412,
    height: 915,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: false,
  });
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await page.evaluateOnNewDocument(PROBE);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/${which}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__bench.marks.ready, { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 500));
  const load = await page.evaluate(() => ({
    ready: window.__bench.marks.ready,
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    elements: document.getElementsByTagName('*').length,
    transfer: performance
      .getEntriesByType('resource')
      .reduce((n, r) => n + (r.decodedBodySize || 0), 0),
  }));
  const heapLoad = await heap(cdp);
  const before = await metrics(cdp);
  // The "Likes" switch: by its accessible name, on both paths.
  const box = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[role=switch]')].find(
      (e) => (e.getAttribute('aria-label') ?? '') === 'Likes',
    );
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (!box) throw new Error(`${which}: no Likes switch`);
  for (let i = 0; i < TAPS; i++) {
    await page.mouse.click(box.x, box.y);
    await new Promise((r) => setTimeout(r, GAP));
  }
  const after = await metrics(cdp);
  const heapTaps = await heap(cdp);
  const bench = await page.evaluate(() => window.__bench);
  const checked = await page.evaluate(() =>
    [...document.querySelectorAll('[role=switch]')]
      .find((e) => e.getAttribute('aria-label') === 'Likes')
      ?.getAttribute('aria-checked'),
  );
  if (which === 'react' && process.argv.includes('--shot'))
    await page.screenshot({ path: arg('shot-react') });
  if (which === 'dom' && process.argv.includes('--shot'))
    await page.screenshot({ path: arg('shot-dom') });
  await context.close();
  const byInteraction = new Map();
  for (const e of bench.events)
    byInteraction.set(e.id, Math.max(byInteraction.get(e.id) ?? 0, e.d));
  return {
    which,
    errors,
    fcp: load.fcp,
    ready: load.ready,
    elements: load.elements,
    heapLoad,
    heapTaps,
    taps: bench.inp.length,
    checked,
    nextPaint: bench.inp,
    toggle: bench.toggles,
    eventTiming: [...byInteraction.values()],
    script: (after.ScriptDuration - before.ScriptDuration) * 1000,
    style: (after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000,
    layout: (after.LayoutDuration - before.LayoutDuration) * 1000,
    task: (after.TaskDuration - before.TaskDuration) * 1000,
  };
}

const results = { react: [], dom: [] };
for (let i = 0; i < RUNS; i++) {
  for (const which of i % 2 ? ['dom', 'react'] : ['react', 'dom']) {
    const r = await run(which);
    results[which].push(r);
    if (r.errors.length) console.error(which, r.errors);
  }
  process.stderr.write(`run ${i + 1}/${RUNS}\n`);
}
await browser.close();
server.close();

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length
    ? s.length % 2
      ? s[(s.length - 1) / 2]
      : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
    : NaN;
};
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : NaN;
};
const f = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '—');
const summary = {};
for (const which of ['react', 'dom']) {
  const rs = results[which];
  const all = (k) => rs.flatMap((r) => r[k]);
  summary[which] = {
    fcp: median(rs.map((r) => r.fcp)),
    ready: median(rs.map((r) => r.ready)),
    readyP95: pct(
      rs.map((r) => r.ready),
      95,
    ),
    elements: median(rs.map((r) => r.elements)),
    heapLoadMB: median(rs.map((r) => r.heapLoad)) / 1e6,
    heapTapsMB: median(rs.map((r) => r.heapTaps)) / 1e6,
    nextPaint: median(all('nextPaint')),
    nextPaintP95: pct(all('nextPaint'), 95),
    nextPaintMax: Math.max(...all('nextPaint')),
    toggle: median(all('toggle')),
    toggleP95: pct(all('toggle'), 95),
    eventTimingCount: all('eventTiming').length,
    eventTimingMax: all('eventTiming').length ? Math.max(...all('eventTiming')) : 0,
    scriptPerTap: median(rs.map((r) => r.script / TAPS)),
    stylePerTap: median(rs.map((r) => r.style / TAPS)),
    layoutPerTap: median(rs.map((r) => r.layout / TAPS)),
    taps: median(rs.map((r) => r.taps)),
  };
}
const rows = [
  ['First contentful paint (ms)', 'fcp'],
  ['Screen ready: `.task` applied (ms)', 'ready'],
  ['Screen ready p95 (ms)', 'readyP95'],
  ['DOM elements', 'elements', 0],
  ['JS heap after load, after GC (MB)', 'heapLoadMB', 2],
  ['JS heap after the taps (MB)', 'heapTapsMB', 2],
  ['Tap: input to next paint, median (ms)', 'nextPaint'],
  ['Tap: input to next paint, p95 (ms)', 'nextPaintP95'],
  ['Tap: input to next paint, max (ms)', 'nextPaintMax'],
  ['Tap: handler to committed .onChange, median (ms)', 'toggle', 2],
  ['Tap: handler to committed .onChange, p95 (ms)', 'toggleP95', 2],
  ['Event Timing entries ≥16 ms (INP candidates)', 'eventTimingCount', 0],
  ['Event Timing max (ms)', 'eventTimingMax', 0],
  ['Script per tap (ms)', 'scriptPerTap', 2],
  ['Style recalc per tap (ms)', 'stylePerTap', 2],
  ['Layout per tap (ms)', 'layoutPerTap', 2],
];
console.log(`\n${RUNS} runs × ${TAPS} taps, CPU ×${THROTTLE}, 412×915\n`);
console.log('| | React path | DOM backend |\n|---|---|---|');
for (const [label, k, d] of rows)
  console.log(`| ${label} | ${f(summary.react[k], d ?? 1)} | ${f(summary.dom[k], d ?? 1)} |`);
const out = arg('json');
if (out) writeFileSync(out, JSON.stringify({ summary, results }, null, 1));
if (process.argv.includes('--gate')) {
  const worse = rows.filter(([, k]) => !(summary.dom[k] <= summary.react[k]));
  const threw = ['react', 'dom'].filter((w) => results[w].some((r) => r.errors.length > 0));
  for (const [label, k] of worse)
    console.error(
      `gate: the DOM build is worse on "${label}": ${summary.dom[k]} > ${summary.react[k]}`,
    );
  for (const w of threw) console.error(`gate: the ${w} build threw`);
  if (worse.length > 0 || threw.length > 0) process.exit(1);
  console.error('gate: the DOM build is no worse than the React path on every row');
}
