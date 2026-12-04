#!/usr/bin/env node
// A screen's text inputs in Chrome (ADR 0004), on its two builds: the React path and the DOM
// renderer, built from the same `.bloom` source. Each step is a real press, a key or typing; after
// each, both builds must agree on every input (its value, type, name, placeholder, states and the
// keyboard attributes react-native-web writes), every button's name, which element holds focus,
// and the screen's texts. Each `--expect n:id=text` must hold on both.
//
// A step is `press:<target>` (a test ID, or `label:<name>` for the element so named), `key:<Key>`
// (`key:Shift+Enter` holds Shift), `type:<text>`, or `tab`. `ime:<text>` and `commit:<text>`
// drive the browser’s composition. `select:start,end` marks the range in the focused editor and
// `invoke:<id>` delivers an app event without changing keyboard focus.
//
//   node verify-inputs.mjs --react <dir> --dom <dir> --steps 'press:name;type:Ada;key:Enter' \
//     [--expect '3:out=name=Ada']          (exit 1 on any failure)
//
// Steps are separated by `;` and numbered from 1 (0 is the screen as loaded).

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
const steps = (arg('steps') ?? '').split(';').filter(Boolean);
/** `n:id=text`: after step `n` (0: as loaded), the element `id` shows `text`. */
const expects = all('expect').map((e) => {
  const [where, text] = [e.slice(0, e.indexOf('=')), e.slice(e.indexOf('=') + 1)];
  const [step, id] = where.split(':');
  return { step: Number(step), id, text };
});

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

/** What the screen's inputs and buttons say, what holds focus, and its texts. */
const read = (page) =>
  page.evaluate(() => {
    const ATTRS = [
      'type',
      'placeholder',
      'aria-label',
      'aria-invalid',
      'aria-disabled',
      'role',
      'autocomplete',
      'autocapitalize',
      'autocorrect',
      'spellcheck',
      'enterkeyhint',
      'inputmode',
      'maxlength',
      'readonly',
      'disabled',
      'data-testid',
    ];
    const name = (el) =>
      !el || el === document.body
        ? 'body'
        : `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') ?? el.textContent.trim()}`;
    const inputs = [...document.querySelectorAll('input, textarea')].map(
      (i) => `${i.value} [${ATTRS.map((a) => `${a}=${i.getAttribute(a) ?? '-'}`).join(' ')}]`,
    );
    const buttons = [...document.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length)
      .map((b) => `${b.getAttribute('aria-label') ?? ''}${b.disabled ? ' (disabled)' : ''}`);
    const byId = {};
    for (const el of document.querySelectorAll('[data-testid]'))
      byId[el.getAttribute('data-testid')] = el.textContent.trim();
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.data.trim();
      // A textarea child holds its default value. Browsers paint its current value,
      // which is already captured in inputs for both controlled and native DOM fields.
      const parent = n.parentElement;
      if (text && parent?.getClientRects().length && parent.tagName !== 'TEXTAREA')
        texts.push(text);
    }
    const active = document.activeElement;
    const selection =
      typeof active?.selectionStart === 'number'
        ? [active.selectionStart, active.selectionEnd, active.selectionDirection]
        : [];
    return { inputs, buttons, focus: name(active), selection, byId, texts };
  });

const center = (page, target) =>
  page.evaluate((target) => {
    const el = target.startsWith('label:')
      ? document.querySelector(`[aria-label="${target.slice(6)}"]`)
      : document.querySelector(`[data-testid="${target}"]`);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, target);

async function run(page, client, step) {
  const [verb, ...rest] = step.split(':');
  const what = rest.join(':');
  if (verb === 'press') {
    const r = await center(page, what);
    if (!r) throw new Error(`no ${what}`);
    await page.mouse.click(r.x, r.y);
  } else if (verb === 'key') {
    const keys = what.split('+');
    for (const k of keys.slice(0, -1)) await page.keyboard.down(k);
    await page.keyboard.press(keys.at(-1));
    for (const k of keys.slice(0, -1).reverse()) await page.keyboard.up(k);
  } else if (verb === 'type') {
    await page.keyboard.type(what);
  } else if (verb === 'ime') {
    await client.send('Input.imeSetComposition', {
      text: what,
      selectionStart: what.length,
      selectionEnd: what.length,
    });
  } else if (verb === 'commit') {
    await client.send('Input.insertText', { text: what });
  } else if (verb === 'select') {
    await page.evaluate(
      ([start, end]) => document.activeElement.setSelectionRange(start, end, 'backward'),
      what.split(',').map(Number),
    );
  } else if (verb === 'invoke') {
    await page.$eval(`[data-testid="${what}"]`, (el) => el.click());
  } else if (verb === 'tab') {
    await page.keyboard.press('Tab');
  } else {
    throw new Error(`unknown step ${step}`);
  }
  await settle();
}

const seen = {};
for (const which of ['react', 'dom']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915 });
  await page.goto(`http://127.0.0.1:${port}/${which}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await settle(800);
  const client = await page.createCDPSession();
  seen[which] = [];
  for (const [n, step] of ['(loaded)', ...steps].entries()) {
    if (n > 0) await run(page, client, step);
    const now = await read(page);
    seen[which][n] = now;
    for (const e of expects.filter((e) => e.step === n))
      check(
        `${which} ${n} ${step}: ${e.id}`,
        now.byId[e.id] === e.text,
        JSON.stringify(now.byId[e.id]),
      );
  }
  await page.close();
}
for (const [n, step] of ['(loaded)', ...steps].entries()) {
  for (const part of ['inputs', 'buttons', 'focus', 'selection', 'texts']) {
    const a = [seen.react[n][part]].flat().join('\n    ');
    const b = [seen.dom[n][part]].flat().join('\n    ');
    check(`${n} ${step}: the same ${part}`, a === b, a === b ? '' : `\n  react ${a}\n  dom   ${b}`);
  }
}
await browser.close();
server.close();
console.log(`${failures.length === 0 ? 'ok' : 'FAIL'}: ${failures.length} failure(s)`);
if (failures.length > 0) process.exit(1);
