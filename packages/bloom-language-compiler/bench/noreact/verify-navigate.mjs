#!/usr/bin/env node
// `navigate(…)` on the DOM renderer, in Chrome (ADR 0004): a press is a same-tab document
// navigation to the route the React router would push (`[segment]`s from the params, the rest the
// query), read when it is pressed. The bench's Navigate screen: each press, by `testID`, must load
// exactly its URL in this tab, and open no other.
//
//   node verify-navigate.mjs --dom <dir>          (exit 1 on any failure)

import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const dom = resolve(args[args.indexOf('--dom') + 1]);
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

const server = await serve({ dom });
const origin = `http://127.0.0.1:${server.address().port}`;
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

/** Loads the screen, presses `before` (if any) then `id`, and returns the URL the tab went to. */
async function press(id, before) {
  const page = await browser.newPage();
  let opened = 0;
  browser.once('targetcreated', () => opened++);
  await page.goto(`${origin}/dom/`, { waitUntil: 'load' });
  if (before) {
    await page.click(`[data-testid="${before}"]`);
    await new Promise((r) => setTimeout(r, 200));
  }
  // The document request the press makes (the bench serves no route, so the page it loads is
  // an error page: the request is what the tab went to).
  const requested = new Promise((done) =>
    page.on(
      'request',
      (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && done(r.url()),
    ),
  );
  await page.click(`[data-testid="${id}"]`);
  const target = await Promise.race([
    requested,
    new Promise((r) => setTimeout(() => r(null), 3000)),
  ]);
  const url = new URL(target ?? page.url());
  await page.close();
  return { path: `${url.pathname}${url.search}`, navigated: target !== null, opened };
}

const plain = await press('plain');
check(
  'a route: this tab goes to it',
  plain.navigated && plain.path === '/t/eurovision',
  JSON.stringify(plain),
);
check('a route: no other tab', plain.opened === 0);
const param = await press('param');
check(
  'a [segment] from its params, the rest the query',
  param.path === '/t/eurovision?from=bench',
  JSON.stringify(param),
);
const changed = await press('param', 'change');
check(
  'the place is read when it is pressed',
  changed.path === '/t/melodifestivalen?from=bench',
  JSON.stringify(changed),
);

await browser.close();
server.close();
console.log(failures.length === 0 ? 'navigate: all pass' : `navigate: ${failures.length} failed`);
process.exit(failures.length === 0 ? 0 : 1);
