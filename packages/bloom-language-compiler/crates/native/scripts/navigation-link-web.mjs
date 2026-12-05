#!/usr/bin/env node
// `NavigationLink(route) { content }` on the web (`tests/navigation-link` built with `bloom build web --renderer dom`, served by `bloom run web`'s server, in Chromium by
// Playwright): an `<a href>` with the route's address (`/@pepe`, its `@` as written), a plain click goes there with pushState and no reload, ⌘/Ctrl-click, Shift-click and a
// middle click are the browser's (a new tab, no navigation here), the keyboard reaches it (Tab, Enter), it takes the focus ring and the press scale of a button's states, and
// the library module's `Logo` (it knows no `Route`) links to `/`.
//
//   node crates/native/scripts/navigation-link-web.mjs [<path to the built dir: .bloom/dist/web>]  (it builds one when none is given)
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
  work = mkdtempSync(join(tmpdir(), 'navigation-link-web-'));
  cpSync(join(here, '../tests/navigation-link'), work, { recursive: true });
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
const context = await browser.newContext();
const page = await context.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
const at = async (path) => {
  await page.goto(base + path);
  await page.waitForTimeout(600);
};
const path = () => new URL(page.url()).pathname;
await page.goto(`${base}/`);
await page.waitForTimeout(600);
const hrefs = () =>
  page.$$eval('a.bl-nav-link', (as) =>
    as.map((a) => [a.textContent?.trim(), a.getAttribute('href')]),
  );
check(
  "the links are <a> with the routes' addresses, the @ as written",
  JSON.stringify(await hrefs()) ===
    JSON.stringify([
      ['Gemies', '/'],
      ['Open chat 42', '/c/42'],
      ['Open Pepe', '/@pepe'],
    ]),
  JSON.stringify(await hrefs()),
);
check(
  'a link is a link to assistive technology: the anchor role, no extra attributes',
  await page.$$eval('a.bl-nav-link', (as) =>
    as.every((a) => a.matches('a[href]') && !a.hasAttribute('role')),
  ),
);
// A plain click: pushState, no reload.
await page.evaluate(() => {
  window.__marker = 'same document';
});
const length = await page.evaluate(() => history.length);
await page.getByText('Open chat 42').click();
await page.waitForTimeout(500);
check(
  'a plain click goes to the route (/c/42)',
  path() === '/c/42' && (await text(page)).includes('chat 42'),
  page.url(),
);
check(
  'with no reload (the document is the same) and one more history entry',
  (await page.evaluate(() => window.__marker)) === 'same document' &&
    (await page.evaluate(() => history.length)) === length + 1,
);
// The library module's logo links to /.
await page.getByText('Gemies').first().click();
await page.waitForTimeout(500);
check(
  'the library logo (it knows no Route) links to /',
  path() === '/' && (await text(page)).includes('home'),
  page.url(),
);
await page.getByText('Open Pepe').click();
await page.waitForTimeout(500);
check(
  'a link to a case with its own address writes /@pepe',
  path() === '/@pepe' && (await text(page)).includes('gemie pepe'),
  page.url(),
);
await page.goBack();
await page.waitForTimeout(500);
check('Back returns', path() === '/' && (await text(page)).includes('home'), page.url());
// What the browser handles: a modifier click, a middle click.
const taken = (init) =>
  page.evaluate((init) => {
    const a = document.querySelector('a.bl-nav-link[href="/c/42"]');
    let prevented = null;
    const after = (e) => {
      prevented = e.defaultPrevented;
      e.preventDefault();
    };
    document.addEventListener('click', after);
    a.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }),
    );
    document.removeEventListener('click', after);
    return prevented;
  }, init);
check('⌘-click is not taken (the browser opens a tab)', (await taken({ metaKey: true })) === false);
check('Ctrl-click is not taken', (await taken({ ctrlKey: true })) === false);
check('Shift-click is not taken', (await taken({ shiftKey: true })) === false);
check('a middle click is not taken', (await taken({ button: 1 })) === false);
check('and the page did not move', path() === '/', page.url());
check('a plain click is taken', (await taken({})) === true);
await page.waitForTimeout(300);
await page.goBack();
await page.waitForTimeout(400);
// A real ⌘-click opens a new tab and leaves this one where it is.
const opened = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
await page.getByText('Open chat 42').click({ modifiers: ['Meta'] });
const tab = await opened;
if (tab) await tab.waitForLoadState('domcontentloaded').catch(() => {});
await page.waitForTimeout(400);
if (tab && tab.url().endsWith('/c/42'))
  check('a real ⌘-click opens the address in a new tab', true);
else
  console.log(
    `note  a real ⌘-click opened ${tab ? `a tab with no address yet (${JSON.stringify(tab.url())})` : 'no tab'}: this headless browser does not navigate it; the click is the browser's, see the unprevented clicks above`,
  );
check('and this tab stays where it was', path() === '/', page.url());
// The keyboard: Tab reaches the first link, then the second; Enter follows (from a fresh load: the browser starts from where it was last clicked).
await page.goto(`${base}/`);
await page.waitForTimeout(600);
await page.evaluate(
  () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
);
await page.keyboard.press('Tab');
const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
check('Tab reaches a link', focused === 'Gemies', String(focused));
const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
check('the keyboard focus shows a ring', ring === 'solid', ring);
await page.keyboard.press('Tab');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
check('Enter follows the focused link (/c/42)', path() === '/c/42', page.url());
// Press: the scale and fade while the pointer is down.
await page.goBack();
await page.waitForTimeout(500);
const box = await page.getByText('Open Pepe').boundingBox();
await page.mouse.move(box.x + 5, box.y + 5);
await page.mouse.down();
await page.waitForTimeout(300);
const pressed = await page.evaluate(() => {
  const a = document.querySelector('a.bl-nav-link[href="/@pepe"]');
  const css = getComputedStyle(a);
  return [css.scale, css.opacity];
});
await page.mouse.up({});
check(
  "a press scales and fades it as a button's press does",
  pressed[0] === '0.98' && pressed[1] === '0.85',
  pressed.join(' '),
);
await browser.close();
server.kill();
if (work) rmSync(work, { recursive: true, force: true });
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
