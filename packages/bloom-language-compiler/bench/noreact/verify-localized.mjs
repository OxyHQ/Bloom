#!/usr/bin/env node
// Translated text in Chrome (ADR 0004), on the Localized bench screen built both ways: the
// React path (`useLocalization()`, a re-render) and the DOM renderer (the locale observed under
// `$observe`, each lookup a getter).
//
// - Loaded: each localized text in English, the plural's `one` form, a `defaultValue` filled.
// - "Add one" (a real mouse press): the plural moves to `other`, a view function's text follows.
// - "Spanish" (`Locale.prefer`): every localized text, a button's label too, is drawn in Spanish,
//   the plural in its Spanish form; a text that is not localized is left as it was.
// - The DOM renderer updates in place: the title's element is the one drawn at load.
// - After each step, the two builds show the same texts.
//
//   node verify-localized.mjs --react <dir> --dom <dir>    (exit 1 on any failure)

import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const builds = { react: resolve(arg('react')), dom: resolve(arg('dom')) };
const puppeteer = (() => {
  for (const c of ['puppeteer-core', join(homedir(), 'Oxy/Bloom/node_modules/puppeteer-core')]) {
    try {
      return require(c);
    } catch {}
  }
  throw new Error('puppeteer-core not found');
})();
const chromeRoot = join(homedir(), '.cache/puppeteer/chrome');
const chrome =
  process.env.CHROME_PATH ??
  join(chromeRoot, readdirSync(chromeRoot).sort().at(-1), 'chrome-linux64/chrome');

const server = await serve(builds);
const port = server.address().port;
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox', '--lang=en-US'],
});
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures.push(name);
};
const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));

const STEPS = {
  load: {
    title: 'Translated text',
    greeting: 'Hello, Ada',
    count: '1 item',
    status: 'Just one',
    add: 'Add one',
  },
  add: { count: '2 items', status: 'More than one' },
  spanish: {
    title: 'Texto traducido',
    greeting: 'Hola, Ada',
    count: '2 elementos',
    status: 'Más de uno',
    add: 'Añadir uno',
  },
};

/** Each tested node's text, and every visible text in document order. */
const read = (page) =>
  page.evaluate(() => {
    const byId = {};
    for (const el of document.querySelectorAll('[data-testid]'))
      byId[el.getAttribute('data-testid')] = el.textContent.trim();
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.data.trim();
      if (text && n.parentElement?.getClientRects().length) texts.push(text);
    }
    return { byId, texts };
  });

const press = async (page, id) => {
  const r = await page.evaluate((id) => {
    const b = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, id);
  await page.mouse.click(r.x, r.y);
  await settle();
};

const seen = {};
for (const which of ['react', 'dom']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915 });
  await page.goto(`http://127.0.0.1:${port}/${which}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await settle(800);
  // The title's element, marked: the DOM renderer keeps it across the switch.
  await page.evaluate(() => {
    document.querySelector('[data-testid="title"]').$marked = true;
  });
  seen[which] = {};
  for (const step of ['load', 'add', 'spanish']) {
    if (step === 'add') await press(page, 'add');
    if (step === 'spanish') await press(page, 'spanish');
    const now = await read(page);
    seen[which][step] = now;
    for (const [id, want] of Object.entries(STEPS[step]))
      check(`${which} ${step}: ${id}`, now.byId[id] === want, `${JSON.stringify(now.byId[id])}`);
  }
  check(
    `${which}: a text that is not localized stays`,
    seen[which].spanish.texts.includes('Spanish'),
  );
  if (which === 'dom')
    check(
      'dom: the title is updated in place',
      await page.evaluate(() => document.querySelector('[data-testid="title"]').$marked === true),
    );
  await page.close();
}
for (const step of ['load', 'add', 'spanish']) {
  const a = seen.react[step].texts.join(' | ');
  const b = seen.dom[step].texts.join(' | ');
  check(
    `${step}: both builds show the same texts`,
    a === b,
    a === b ? '' : `\n  react ${a}\n  dom   ${b}`,
  );
}
await browser.close();
server.close();
console.log(`${failures.length === 0 ? 'ok' : 'FAIL'}: ${failures.length} failure(s)`);
if (failures.length > 0) process.exit(1);
