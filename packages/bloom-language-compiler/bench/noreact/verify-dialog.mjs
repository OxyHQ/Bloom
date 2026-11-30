#!/usr/bin/env node
// The DOM renderer's Dialog in Chrome (ADR 0004), on the AddPanel bench screen built with
// `bloom build web --renderer dom --view Settings/AddPanel`: what jsdom cannot show.
//
// - Dismissal with real input: a mouse press on the backdrop (hit tested, `page.mouse.click`,
//   never `element.click()`), Escape from the keyboard, and the close button.
// - Escape during an IME composition (CDP `Input.imeSetComposition`) does not close it.
// - Focus: into the panel on open, Tab and Shift+Tab kept inside, back to the opener on close.
// - The page under it: inert (a press where its button is lands on the backdrop) and still (the
//   wheel and the scrolling keys do not move it), and its scroll offset is where it was after the dialog closes.
// - In a React app: inside Bloom's portal root, ranked in Bloom's overlay registry above a surface
//   opened before it, and what a press hits.
//
//   node verify-dialog.mjs --dom <dir>    (exit 1 on any failure)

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
const dir = resolve(arg('dom'));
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

const server = await serve({ '': dir });
const url = `http://127.0.0.1:${server.address().port}/`;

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
const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));

const page = await browser.newPage();
await page.setViewport({ width: 412, height: 915 });
await page.goto(url, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await settle(600);

const isOpen = () => page.evaluate(() => !!document.querySelector('[role=dialog]'));
const focusInPanel = () =>
  page.evaluate(() => !!document.querySelector('[role=dialog]')?.contains(document.activeElement));
const center = (selector) =>
  page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);

// Presented from the start (the bench screen's state).
check('presented on load', await isOpen());
check('focus is in the panel', await focusInPanel());
check(
  'the page is inert and hidden from assistive technology',
  await page.evaluate(() => {
    const app = document.getElementById('root');
    return app.hasAttribute('inert') && app.getAttribute('aria-hidden') === 'true';
  }),
);

// A press where the page's own button is lands on the backdrop: it closes the dialog.
const opener = await page.evaluate(() => {
  const b = [...document.querySelectorAll('#root button')].find(
    (e) => e.textContent === 'Add panel',
  );
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
check(
  'what is under a press on the page is the backdrop',
  await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('bl-dialog-backdrop'),
    opener,
  ),
);
await page.mouse.click(opener.x, opener.y);
await settle();
check('a press on the backdrop closes it', !(await isOpen()));
check(
  'the page is live again',
  await page.evaluate(() => !document.getElementById('root').hasAttribute('inert')),
);

// Opened by its button: focus goes in, Tab stays in, Escape closes, focus comes back.
await page.mouse.click(opener.x, opener.y);
await settle();
check('the page button opens it', await isOpen());
check('focus moves into the panel', await focusInPanel());
let stayed = true;
for (let i = 0; i < 6; i++) {
  await page.keyboard.press('Tab');
  stayed &&= await focusInPanel();
}
for (let i = 0; i < 6; i++) {
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  stayed &&= await focusInPanel();
}
check('Tab and Shift+Tab stay in the panel', stayed);
// A press inside the panel is not a dismissal.
const panelPoint = await center('[role=dialog] .bl-dialog-title');
await page.mouse.click(panelPoint.x, panelPoint.y);
await settle(200);
check('a press inside the panel keeps it open', await isOpen());

// An IME composition's Escape is the IME's.
await page.evaluate(() => {
  const field = document.createElement('div');
  field.contentEditable = 'true';
  field.id = 'ime';
  field.style.minHeight = '20px';
  document.querySelector('[role=dialog] .bl-dialog-content').appendChild(field);
  field.focus();
  // What the page saw: the Escape's own composing flag (the check's control).
  window.__escapes = [];
  window.addEventListener(
    'keydown',
    (e) => e.key === 'Escape' && window.__escapes.push(e.isComposing),
    true,
  );
});
const cdp = await page.createCDPSession();
await cdp.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 });
await page.keyboard.press('Escape');
await settle(200);
check(
  'the Escape arrived inside a composition',
  (await page.evaluate(() => window.__escapes.join())) === 'true',
  await page.evaluate(() => window.__escapes.join()),
);
check('Escape during an IME composition keeps it open', await isOpen());
await cdp.send('Input.insertText', { text: 'に' });
await page.evaluate(() => document.getElementById('ime').remove());
await page.focus('[role=dialog] .bl-dialog-close');

await page.keyboard.press('Escape');
await settle();
check('Escape closes it', !(await isOpen()));
check(
  'focus is back on the opener',
  await page.evaluate(() => document.activeElement?.textContent === 'Add panel'),
);

// The close button.
await page.mouse.click(opener.x, opener.y);
await settle();
const close = await center('[role=dialog] .bl-dialog-close');
await page.mouse.click(close.x, close.y);
await settle();
check('the close button closes it', !(await isOpen()));

// Scroll: the page keeps its offset across the dialog, and the wheel does not move it meanwhile.
await page.evaluate(() => {
  const spacer = document.createElement('div');
  spacer.style.height = '3000px';
  // Before the screen, so its button is far down the page.
  const root = document.getElementById('root');
  root.style.height = 'auto';
  root.insertBefore(spacer, root.firstChild);
  window.scrollTo(0, 0);
});
const top = await page.evaluate(() => {
  const b = [...document.querySelectorAll('#root button')].find(
    (e) => e.textContent === 'Add panel',
  );
  return b.getBoundingClientRect().top + scrollY;
});
// The control: with no dialog, the same wheel does scroll the page.
await page.evaluate(() => window.scrollTo(0, 1000));
await page.mouse.move(10, 10);
await page.mouse.wheel({ deltaY: 600 });
await settle(600);
const wheeled = await page.evaluate(() => scrollY);
check('control: the wheel scrolls the page with no dialog', wheeled > 1000, `1000 → ${wheeled}`);
await page.evaluate((y) => window.scrollTo(0, y - 300), top);
await settle(200);
const before = await page.evaluate(() => scrollY);
check('the page is scrolled before it opens', before > 2000, String(before));
const at = await page.evaluate(() => {
  const r = [...document.querySelectorAll('#root button')]
    .find((e) => e.textContent === 'Add panel')
    .getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await page.mouse.click(at.x, at.y);
await settle();
check('opened from a scrolled page', await isOpen());
await page.mouse.move(10, 10);
await page.mouse.wheel({ deltaY: 600 });
await page.keyboard.press('PageDown');
await page.keyboard.press('End');
await settle(600);
const during = await page.evaluate(() => scrollY);
check(
  'the wheel and the keys (PageDown, End) do not scroll the page under it',
  during === before,
  `${before} → ${during}`,
);
await page.keyboard.press('Escape');
await settle();
const after = await page.evaluate(() => scrollY);
check('the page is where it was after it closes', after === before, `${before} → ${after}`);
check(
  'the body has its overflow back',
  await page.evaluate(
    () => document.body.style.overflow === '' && document.body.style.paddingRight === '',
  ),
);

// In a React app: Bloom's portal root (z 999999, no pointer input of its own) holding a React
// surface opened before the dialog, full-screen, at rank 1 in Bloom's overlay registry. The
// dialog opened after it goes into the portal root at the next rank and is what a press hits.
await page.evaluate(() => {
  const portal = document.createElement('div');
  portal.id = 'bloom-portal-root';
  Object.assign(portal.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '999999',
  });
  const surface = document.createElement('div');
  surface.id = 'react-surface';
  Object.assign(surface.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '1010',
    pointerEvents: 'auto',
    background: 'rgba(0,0,0,.2)',
  });
  portal.appendChild(surface);
  document.body.appendChild(portal);
  globalThis.__oxy_so_bloom_overlay_stack__ = { sequence: 1, live: new Set([1]) };
  [...document.querySelectorAll('#root button')].find((e) => e.textContent === 'Add panel').click();
});
await settle();
const stacked = await page.evaluate(() => {
  const panel = document.querySelector('[role=dialog]');
  const root = panel?.closest('.bl-dialog-root');
  const r = panel?.getBoundingClientRect();
  const hit = r && document.elementFromPoint(r.x + r.width / 2, r.y + 8);
  return {
    inPortal: root?.parentElement?.id === 'bloom-portal-root',
    z: root?.style.zIndex,
    hit: !!hit && panel.contains(hit),
    surfaceInert: document.getElementById('react-surface').hasAttribute('inert'),
    live: [...globalThis.__oxy_so_bloom_overlay_stack__.live],
  };
});
check(
  "in a React app: in Bloom's portal root, above the surface opened before it, and what a press hits",
  stacked.inPortal && stacked.z === '1020' && stacked.hit && stacked.surfaceInert,
  JSON.stringify(stacked),
);
await page.keyboard.press('Escape');
await settle();
check(
  'in a React app: closed, its rank given back',
  await page.evaluate(
    () =>
      !document.querySelector('[role=dialog]') &&
      [...globalThis.__oxy_so_bloom_overlay_stack__.live].join() === '1',
  ),
);

await browser.close();
server.close();
console.log(failures.length ? `${failures.length} failure(s)` : 'all passed');
process.exit(failures.length ? 1 : 0);
