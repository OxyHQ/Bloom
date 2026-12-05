#!/usr/bin/env node
// A route with an address of its own, on the web (`tests/route-override` built with `bloom build web --renderer dom`, served by `bloom run web`'s server): a deep
// load of `/@pepe` (and `%40pepe`, and a handle with a dot) draws the case and keeps the address as written, a reload draws it again, a push writes `/@mira` (not
// `%40`), Back and Forward follow, a static route wins over a value, and an address no case takes says so. Chromium by Playwright (a browser from the Gemies checkout).
//
//   node crates/native/scripts/route-override-web.mjs [<path to the built dir: .bloom/dist/web>]  (it builds one when none is given)
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(
  process.env.PLAYWRIGHT_FROM ?? '/Users/nate/Developer/OxyHQ/Gemies/package.json',
);
const { chromium } = require('playwright-core');
const executable = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];

let dist = process.argv[2];
let work;
if (!dist) {
  work = mkdtempSync(join(tmpdir(), 'route-override-web-'));
  cpSync(join(here, '../tests/route-override'), work, { recursive: true });
  execFileSync(process.env.BLOOM ?? 'bloom', ['build', 'web', '--renderer', 'dom'], {
    cwd: work,
    stdio: 'inherit',
  });
  dist = join(work, '.bloom/dist/web');
}
const port = 20000 + Math.floor(Math.random() * 20000);
const serve = readFileSync(join(here, '../../bloomc/src/dom/serve.js'), 'utf8');
const server = spawn('bun', ['-e', serve], {
  cwd: dist,
  env: { ...process.env, PORT: String(port) },
});
await new Promise((ready) =>
  server.stdout.on('data', (d) => String(d).includes('running') && ready()),
);
const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch(executable ? { executablePath: executable } : {});
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${detail}`}`);
  if (!ok) failures.push(name);
};
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
const at = async (path) => {
  await page.goto(base + path);
  await page.waitForTimeout(600);
};
const path = () => new URL(page.url()).pathname;
for (const [where, want] of [
  ['/@pepe', 'gemie pepe'],
  ['/@pepe/details', 'details pepe'],
  ['/@john.doe', 'gemie john.doe'],
  ['/agents/new', 'agent new'],
  ['/agents/7', 'agent 7'],
  ['/plans/pro', 'plan pro'],
  ['/c/42', 'c 42'],
  ['/settings', 'settings'],
  ['/whatever', 'slug whatever'],
  ['/', 'home'],
]) {
  await at(where);
  check(
    `a load at ${where} draws "${want}" and keeps the address`,
    (await text(page)).startsWith(want) && path() === where,
    `${await text(page)} @ ${page.url()}`,
  );
  await page.reload();
  await page.waitForTimeout(500);
  check(
    `a reload at ${where} draws it again`,
    (await text(page)).startsWith(want) && path() === where,
    await text(page),
  );
}
await at('/%40pepe');
check(
  'a link written %40pepe finds the same page',
  (await text(page)).startsWith('gemie pepe'),
  await text(page),
);
await at('/plans/gold');
check(
  'a value that does not read (`/plans/gold`) is not found, not the bare value`s page',
  /not found/i.test(await text(page)) || (await text(page)).startsWith('slug'),
  await text(page),
);
await at('/@pepe/nope');
check('an address with no screen says so', /not found/i.test(await text(page)), await text(page));
await at('/');
const next = () =>
  page
    .locator('button', { hasText: 'next' })
    .click()
    .then(() => page.waitForTimeout(500));
await next();
check(
  'a push to a gemie writes /@mira (not %40)',
  path() === '/@mira' && (await text(page)).startsWith('gemie mira'),
  page.url(),
);
await next();
check(
  'and on to its page writes /@mira/details',
  path() === '/@mira/details' && (await text(page)).startsWith('details mira'),
  page.url(),
);
await page.goBack();
await page.waitForTimeout(500);
check(
  'back returns to /@mira',
  path() === '/@mira' && (await text(page)).startsWith('gemie mira'),
  page.url(),
);
await page.goForward();
await page.waitForTimeout(500);
check('forward returns to /@mira/details', path() === '/@mira/details', page.url());
const href = await page.evaluate(() =>
  document.body.innerText
    .match(/href (\S+) (\S+) (\S+)/)
    ?.slice(1, 4)
    .join(' '),
);
check(
  'href writes the addresses with their @',
  href === '/@mira /agents/7 /plans/pro',
  String(href),
);
await browser.close();
server.kill();
if (work) rmSync(work, { recursive: true, force: true });
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
console.log('route override on the web: all good');
