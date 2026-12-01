#!/usr/bin/env node
// A page drawn as a screen (ADR 0004), on both web paths in Chrome: the React path (the language's
// screen host: Bloom's `Screen` and its floating `PageHeader`) and the DOM renderer, built from the
// same `.bloom` file. What parity's texts and controls do not show:
//
// - Pixels: each page whole, at rest, and its first viewport scrolled (the header's scroll edge
//   faded in, the document scrollbar shown), at each width, light and dark. A pixel differs when a
//   channel differs by more than `--rgb` (default 6, as parity's paints).
// - The header sticks: scrolled, its title and Back stay where they were at rest.
// - The scroll edge: hidden at rest, shown once the document has scrolled past its 20px.
// - Keys and presses: the first Tab reaches Back on both, Enter on it and a press on it run its
//   action (`--after-back <text>`: a text both pages draw after one Back), focus stays on it.
// - The page's height: the document is as tall on both (the content starts below the header).
//
//   node verify-screen.mjs --react <dir> --dom <dir> [--widths 412,1280] [--rgb 6] [--after-back "<text>"]
//   (exit 1 on any failure)

import { readdirSync } from 'node:fs';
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
const WIDTHS = String(arg('widths', '412,1280')).split(',').map(Number);
const RGB = Number(arg('rgb', 6));
const AFTER_BACK = arg('after-back');
const SCROLL = 300;

const load = (name) => {
  for (const c of [name, join(homedir(), 'Oxy/Bloom/node_modules', name)]) {
    try {
      return require(c);
    } catch {}
  }
  throw new Error(`${name} not found`);
};
const puppeteer = load('puppeteer-core');
const { PNG } = load('pngjs');
const chromeRoot = join(homedir(), '.cache/puppeteer/chrome');
const chrome =
  process.env.CHROME_PATH ??
  join(chromeRoot, readdirSync(chromeRoot).sort().at(-1), 'chrome-linux64/chrome');

const server = await serve(builds);
const port = server.address().port;
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox'],
});
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures.push(name);
};
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(which, width, scheme) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width, height: 915, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  await page.goto(`http://127.0.0.1:${port}/${which}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await settle(1000);
  await page.mouse.move(0, 0);
  return { page, errors };
}

/** The header's title and Back, as the person sees them. */
const header = () => {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  };
  const shown = (el) => (el?.checkVisibility() ? el : null);
  const title = shown(document.querySelector('h1'));
  const back = shown(document.querySelector('button[aria-label]'));
  const scrim = document.querySelector('[data-bloom-page-header] > div');
  return {
    title: title?.textContent ?? null,
    titleBox: box(title),
    back: back?.getAttribute('aria-label') ?? null,
    backBox: box(back),
    scrim: scrim ? Number(getComputedStyle(scrim).opacity) : null,
    height: document.documentElement.scrollHeight,
  };
};

const shot = async (page, full) => PNG.sync.read(await page.screenshot({ fullPage: full }));
function differing(a, b) {
  if (a.width !== b.width || a.height !== b.height) return Number.POSITIVE_INFINITY;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      Math.abs(a.data[i] - b.data[i]) > RGB ||
      Math.abs(a.data[i + 1] - b.data[i + 1]) > RGB ||
      Math.abs(a.data[i + 2] - b.data[i + 2]) > RGB
    )
      n += 1;
  }
  return n;
}

for (const width of WIDTHS) {
  for (const scheme of ['light', 'dark']) {
    const at = `${width} ${scheme}`;
    const seen = {};
    for (const which of ['react', 'dom']) {
      const { page, errors } = await open(which, width, scheme);
      const rest = await page.evaluate(header);
      const full = await shot(page, true);
      await page.evaluate((y) => window.scrollTo(0, y), SCROLL);
      await settle(400);
      const scrolled = await page.evaluate(header);
      const view = await shot(page, false);
      seen[which] = { rest, scrolled, full, view, errors };
      await page.close();
    }
    const { react, dom } = seen;
    check(
      `${at}: no page error`,
      react.errors.length + dom.errors.length === 0,
      [...react.errors, ...dom.errors].join(' | '),
    );
    check(
      `${at}: the same header at rest`,
      JSON.stringify(react.rest) === JSON.stringify(dom.rest),
      `react ${JSON.stringify(react.rest)} dom ${JSON.stringify(dom.rest)}`,
    );
    check(
      `${at}: scrolled, the header stays put`,
      JSON.stringify(dom.scrolled.titleBox) === JSON.stringify(dom.rest.titleBox) &&
        JSON.stringify(dom.scrolled.backBox) === JSON.stringify(dom.rest.backBox) &&
        JSON.stringify(react.scrolled.titleBox) === JSON.stringify(dom.scrolled.titleBox),
    );
    check(
      `${at}: the scroll edge is hidden at rest and shown scrolled`,
      dom.rest.scrim === 0 &&
        dom.scrolled.scrim === 1 &&
        react.rest.scrim === 0 &&
        react.scrolled.scrim === 1,
      `react ${react.rest.scrim}→${react.scrolled.scrim} dom ${dom.rest.scrim}→${dom.scrolled.scrim}`,
    );
    const whole = differing(react.full, dom.full);
    check(`${at}: the whole page at rest, pixels`, whole === 0, `${whole} differ past ±${RGB}`);
    const first = differing(react.view, dom.view);
    check(`${at}: scrolled ${SCROLL}px, pixels`, first === 0, `${first} differ past ±${RGB}`);
  }
}

// Keys and presses, at the phone's width.
if (AFTER_BACK) {
  const result = {};
  for (const which of ['react', 'dom']) {
    const { page } = await open(which, 412, 'light');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await page.keyboard.press('Enter');
    await settle(200);
    const afterEnter = await page.evaluate((t) => document.body.innerText.includes(t), AFTER_BACK);
    const still = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    const back = await page.$('button[aria-label]');
    const box = await back.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await settle(200);
    const texts = await page.evaluate(() => document.body.innerText);
    result[which] = { focused, afterEnter, still, texts };
    await page.close();
  }
  for (const which of ['react', 'dom']) {
    const r = result[which];
    check(`${which}: the first Tab reaches Back`, r.focused === 'Back', String(r.focused));
    check(`${which}: Enter on Back runs its action`, r.afterEnter, AFTER_BACK);
    check(`${which}: focus stays on Back`, r.still === 'Back', String(r.still));
  }
  check(
    'a press on Back: both pages draw the same',
    result.react.texts.replace(/\s+/g, ' ') === result.dom.texts.replace(/\s+/g, ' '),
  );
}

await browser.close();
server.close();
console.log(
  failures.length === 0
    ? 'verify-screen: all passed'
    : `verify-screen: ${failures.length} failure(s)`,
);
process.exitCode = failures.length === 0 ? 0 : 1;
