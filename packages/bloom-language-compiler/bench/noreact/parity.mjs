#!/usr/bin/env node
// Parity of one screen's two web builds (ADR 0004): the React path (Bloom's components through
// react-native-web) and the DOM renderer, drawn from the same `.bloom` source, compared in Chrome
// in light and in dark.
//
// The two trees differ in shape (react-native-web wraps what the DOM renderer draws directly), so
// they are not walked in step: what the person sees is matched instead.
//
// - Each text run is matched by its text: its box (x, y, width, height), colour, font size,
//   weight, line height and letter spacing, and the paint it sits on, as pixels (3px before it).
// - Each control is matched by its role and accessible name (`switch`, `button`, `progressbar`):
//   its box, its state (`aria-checked`, `disabled`), and its paint at its start and its end.
// - Each skeleton shape (`data-bloom-skeleton-motion`), in document order: its box, its fill and
//   its corner, read from its style (its shimmer's opacity moves, so its pixels are not compared).
//
// Paint is compared in pixels, not computed styles: Bloom's material is baked on the React path
// where its backdrop is flat and live here, which are the same pixels.
//
// `--open <name>` presses the control named `name` first (real input) and compares what is on
// screen then: a dialog or a menu it presents, over the page behind it.
//
// A difference past the tolerance (`--px`, default 1) is printed; `--gate` exits 1 on any.
//
//   node parity.mjs --react <dir> --dom <dir> [--width 412] [--height 915] [--px 1] [--open name]
//     [--gate] [--json out.json]
import { readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const builds = { react: resolve(arg('react')), dom: resolve(arg('dom')) };
const WIDTH = Number(arg('width', 412));
const HEIGHT = Number(arg('height', 915));
const PX = Number(arg('px', 1));
const OPEN = arg('open');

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

const server = await serve(builds);
const port = server.address().port;

/** What the person sees, read in the page. */
function seen() {
  const round = (n) => Math.round(n * 10) / 10;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { x: round(r.x), y: round(r.y + scrollY), w: round(r.width), h: round(r.height) };
  };
  const paint = (el) => {
    // A Bloom Surface paints its material on its `::before`: that is its paint too.
    const painted = (c) => c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent';
    for (let at = el; at && at !== document.documentElement; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (painted(s.backgroundColor))
        return { bg: s.backgroundColor, radius: s.borderTopLeftRadius };
      const before = getComputedStyle(at, '::before');
      if (before.content !== 'none' && painted(before.backgroundColor))
        return { bg: before.backgroundColor, radius: before.borderTopLeftRadius };
    }
    return { bg: 'none', radius: '0px' };
  };
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.data.trim();
    if (!text) continue;
    const el = n.parentElement;
    // Hidden from assistive technology on purpose (a decorative copy), unless it is the page
    // behind a modal: inert, still on screen under the backdrop.
    if (!el || el.closest('[aria-hidden=true]:not([inert])')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width === 0) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden') continue;
    texts.push({
      key: text,
      box: { x: round(r.x), y: round(r.y + scrollY), w: round(r.width), h: round(r.height) },
      color: s.color,
      fontSize: s.fontSize,
      fontWeight: s.fontWeight,
      lineHeight: s.lineHeight,
      letterSpacing: s.letterSpacing,
      textTransform: s.textTransform,
    });
  }
  const controls = [];
  for (const el of document.querySelectorAll(
    '[role=switch], [role=button], button, [role=progressbar], [role=checkbox]',
  )) {
    const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
    const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
    const s = getComputedStyle(el);
    // Not on screen: a hidden variant (a morph's other state), or one with no box.
    const r = el.getBoundingClientRect();
    if (s.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
    controls.push({
      key: `${role === 'button' ? 'button' : role} ${name}`,
      box: box(el),
      checked: el.getAttribute('aria-checked'),
      disabled: el.getAttribute('aria-disabled') === 'true' || el.disabled === true,
    });
  }
  // Skeleton shapes: their fill and corner as styles (their opacity is mid-shimmer).
  const shapes = [...document.querySelectorAll('[data-bloom-skeleton-motion]')].map((el, i) => {
    const s = getComputedStyle(el);
    return {
      key: `shape ${i + 1}`,
      box: box(el),
      fill: s.backgroundColor,
      corner: s.borderTopLeftRadius,
    };
  });
  return { texts, controls, shapes };
}

const puppeteer = loadPuppeteer();
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  args: ['--no-sandbox'],
});

const { PNG } = require(join(homedir(), 'Oxy/Bloom/node_modules/pngjs'));

/**
 * What is painted, as pixels: a material's body, a baked or a live one, an edge light, a
 * background painted by a sibling are all the same thing on screen. Each text is read 3px
 * before it (what it sits on); each control at its start and end, inside its box.
 */
function sample(png, x, y) {
  const px = Math.round(Math.min(Math.max(x, 0), png.width - 1));
  const py = Math.round(Math.min(Math.max(y, 0), png.height - 1));
  const i = (py * png.width + px) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2]];
}

async function read(which, scheme) {
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  await page.goto(`http://127.0.0.1:${port}/${which}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 1200));
  if (OPEN) {
    const at = await page.evaluate((name) => {
      const control = [...document.querySelectorAll('button,[role=button]')].find(
        (e) => e.getAttribute('aria-label') === name || e.textContent.trim() === name,
      );
      if (!control) return null;
      const r = control.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }, OPEN);
    if (!at) throw new Error(`${which}: no control named "${OPEN}" to open`);
    await page.mouse.click(at[0], at[1]);
    await page.mouse.move(0, 0);
    await new Promise((r) => setTimeout(r, 900));
  }
  const out = await page.evaluate(seen);
  const png = PNG.sync.read(await page.screenshot({ fullPage: true }));
  for (const t of out.texts) t.under = sample(png, t.box.x - 3, t.box.y + t.box.h / 2);
  for (const c of out.controls) {
    c.start = sample(png, c.box.x + 3, c.box.y + c.box.h / 2);
    c.end = sample(png, c.box.x + c.box.w - 3, c.box.y + c.box.h / 2);
  }
  await page.close();
  return out;
}

/** Two pixels are the same paint within `--rgb` per channel (default 6: antialiasing, dithering). */
const RGB = Number(arg('rgb', 6));
const samePixel = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= RGB);

/** Entries by key; a key seen twice is numbered in document order (`Likes`, `Likes#2`). */
function byKey(list) {
  const out = new Map();
  for (const item of list) {
    let key = item.key;
    for (let i = 2; out.has(key); i += 1) key = `${item.key}#${i}`;
    out.set(key, item);
  }
  return out;
}

const differences = [];
for (const scheme of ['light', 'dark']) {
  const react = await read('react', scheme);
  const dom = await read('dom', scheme);
  for (const kind of ['texts', 'controls', 'shapes']) {
    const a = byKey(react[kind]);
    const b = byKey(dom[kind]);
    for (const [key, r] of a) {
      const d = b.get(key);
      if (!d) {
        differences.push({ scheme, kind, key, what: 'missing in the DOM build' });
        continue;
      }
      for (const [prop, rv] of Object.entries(r)) {
        if (prop === 'key') continue;
        const dv = d[prop];
        if (prop === 'box') {
          for (const side of ['x', 'y', 'w', 'h'])
            if (Math.abs(rv[side] - dv[side]) > PX)
              differences.push({
                scheme,
                kind,
                key,
                what: `${side}`,
                react: rv[side],
                dom: dv[side],
              });
        } else if (['under', 'start', 'end'].includes(prop)) {
          if (!samePixel(rv, dv))
            differences.push({ scheme, kind, key, what: `paint ${prop}`, react: rv, dom: dv });
        } else if (JSON.stringify(rv) !== JSON.stringify(dv)) {
          differences.push({ scheme, kind, key, what: prop, react: rv, dom: dv });
        }
      }
    }
    for (const key of b.keys())
      if (!a.has(key)) differences.push({ scheme, kind, key, what: 'only in the DOM build' });
  }
}
await browser.close();
server.close();

for (const d of differences)
  console.log(
    `${d.scheme} ${d.kind} "${d.key}": ${d.what}${'react' in d ? ` react=${JSON.stringify(d.react)} dom=${JSON.stringify(d.dom)}` : ''}`,
  );
console.log(`${differences.length} difference(s) at ±${PX}px`);
const json = arg('json');
if (json) writeFileSync(json, JSON.stringify(differences, null, 1));
if (process.argv.includes('--gate') && differences.length > 0) process.exit(1);
