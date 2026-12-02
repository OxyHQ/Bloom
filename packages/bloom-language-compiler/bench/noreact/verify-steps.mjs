#!/usr/bin/env node
// A screen's interactions in Chrome (ADR 0004), on its two builds: the React path and the DOM
// renderer, built from the same `.bloom` source. Each step presses a control by its `testID`
// (a real mouse press, hit tested), then the two builds must show the same texts, in the same
// order, the same named groups (`role=group`, its name and `aria-busy`: a skeleton's region), and each `--expect id=text` must hold on both. `--kept id` marks that element at load
// and checks, on the DOM build, that it is the same element after every step where it is still
// drawn (updated in place, not built again).
//
// Steps are numbered from 1 (0 is the screen as loaded), and an expectation names its step by
// number, so a control pressed twice is two steps.
//
//   node verify-steps.mjs --react <dir> --dom <dir> --steps load,add,clear \
//     [--expect '2:count=3 names'] [--kept count]          (exit 1 on any failure)

import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const builds = { react: resolve(arg('react')), dom: resolve(arg('dom')) };
const steps = (arg('steps') ?? '').split(',').filter(Boolean);
/** `n:id=text`: after step `n` (0: as loaded), the element `id` shows `text`. */
const expects = all('expect').map((e) => {
  const [where, text] = [e.slice(0, e.indexOf('=')), e.slice(e.indexOf('=') + 1)];
  const [step, id] = where.split(':');
  return { step: Number(step), id, text };
});
const kept = all('kept');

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

/** Each `testID`'s text, and every visible text in document order. */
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
    const groups = [...document.querySelectorAll('[role=group]')].map(
      (g) =>
        `${g.getAttribute('aria-label')}${g.getAttribute('aria-busy') === 'true' ? ' (busy)' : ''}`,
    );
    return { byId, texts, groups };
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
  seen[which] = {};
  for (const [n, step] of ['(loaded)', ...steps].entries()) {
    if (n > 0) await press(page, step);
    const now = await read(page);
    seen[which][n] = now;
    for (const e of expects.filter((e) => e.step === n))
      check(
        `${which} ${n} ${step}: ${e.id}`,
        now.byId[e.id] === e.text,
        JSON.stringify(now.byId[e.id]),
      );
    if (which !== 'dom') continue;
    // Each kept element: marked when it first appears, the same one while it stays drawn.
    for (const id of kept) {
      const state = await page.evaluate((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) return 'absent';
        if (el.$kept) return 'kept';
        el.$kept = true;
        return 'new';
      }, id);
      if (state === 'new' && seen.dom.$present?.[id])
        check(`dom ${n} ${step}: ${id} is updated in place`, false, 'built again');
      seen.dom.$present = { ...seen.dom.$present, [id]: state !== 'absent' };
    }
  }
  await page.close();
}
for (const [n, step] of ['(loaded)', ...steps].entries()) {
  const a = [...seen.react[n].texts, ...seen.react[n].groups.map((g) => `[${g}]`)].join(' | ');
  const b = [...seen.dom[n].texts, ...seen.dom[n].groups.map((g) => `[${g}]`)].join(' | ');
  check(
    `${n} ${step}: both builds show the same texts and groups`,
    a === b,
    a === b ? '' : `\n  react ${a}\n  dom   ${b}`,
  );
}
await browser.close();
server.close();
console.log(`${failures.length === 0 ? 'ok' : 'FAIL'}: ${failures.length} failure(s)`);
if (failures.length > 0) process.exit(1);
