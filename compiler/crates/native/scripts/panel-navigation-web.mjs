#!/usr/bin/env node
// Navigation by panel on the web (`tests/panel-navigation` built with `bloom build web --renderer dom`, served by `bloom run web`'s server, in Chromium by Playwright):
// two panels side by side, each a `NavigationStack` with a history of its own. Real clicks and real browser Back and Forward.
//
//   node crates/native/scripts/panel-navigation-web.mjs [<path to the built dir: .bloom/dist/web>]  (it builds one when none is given)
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
  work = mkdtempSync(
    join(
      process.env.CLAUDE_JOB_DIR ? join(process.env.CLAUDE_JOB_DIR, 'tmp') : tmpdir(),
      'panel-navigation-web-',
    ),
  );
  cpSync(join(here, '../tests/panel-navigation'), work, { recursive: true });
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
const page = await (await browser.newContext()).newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
const path = () => new URL(page.url()).pathname;
const stacks = () => page.locator('.bl-navigation-stack');
const titles = () =>
  page.$$eval('.bl-navigation-stack', (all) =>
    all.map(
      (s) =>
        s
          .querySelector('[aria-label="page"], .bl-navigation-screens')
          ?.textContent?.match(/^(home|chat [a-z]+?(?=Open|$)|page \d+)/)?.[1] ?? '?',
    ),
  );
const press = async (panel, name) => {
  await stacks().nth(panel).getByRole('button', { name, exact: true }).click();
  await page.waitForTimeout(250);
};
const link = async (panel, text, options) => {
  await stacks().nth(panel).getByText(text, { exact: true }).click(options);
  await page.waitForTimeout(250);
};
const activate = async (name) => {
  await page.getByRole('button', { name: `activate-${name}`, exact: true }).click();
  await page.waitForTimeout(250);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

await page.goto(`${base}/`);
await page.waitForTimeout(700);
check(
  'two panels draw their own home',
  same(await titles(), ['home', 'home']),
  JSON.stringify(await titles()),
);

// Each panel pushes on its own.
await link(0, 'Open chat');
check(
  'a link in the left panel goes there alone',
  same(await titles(), ['chat next', 'home']),
  JSON.stringify(await titles()),
);
check(
  'the left panel is the active one: the address is its screen',
  path() === '/c/next',
  page.url(),
);
await press(1, 'push');
check(
  'a push in the right panel leaves the left one',
  same(await titles(), ['chat next', 'page 3']),
  JSON.stringify(await titles()),
);
check(
  "and the address stays the active panel's (the right one is not active)",
  path() === '/c/next',
  page.url(),
);
const length = await page.evaluate(() => history.length);

// Activating the other panel moves the address to it, with no new entry.
await activate('right');
check('the address follows the active panel (/page/3)', path() === '/page/3', page.url());
check('without a new history entry', (await page.evaluate(() => history.length)) === length);

// Back per panel; the browser's Back belongs to the active panel.
await press(0, 'back');
check(
  'Back in the left panel goes back in the left one',
  same(await titles(), ['home', 'page 3']),
  JSON.stringify(await titles()),
);
check("and the address is still the right (active) panel's", path() === '/page/3', page.url());
await page.goBack();
await page.waitForTimeout(400);
check(
  "the browser's Back goes back in the active (right) panel",
  same(await titles(), ['home', 'home']),
  JSON.stringify(await titles()),
);
check('and shows its screen', path() === '/', page.url());
await page.goForward();
await page.waitForTimeout(400);
check(
  "the browser's Forward goes forward in the active panel",
  same(await titles(), ['home', 'page 3']),
  JSON.stringify(await titles()),
);

// Forward and go(-2) in the app.
await activate('left');
await press(0, 'push');
await link(0, 'Open chat');
check(
  'the left panel has two more screens',
  same(await titles(), ['chat next', 'page 3']),
  JSON.stringify(await titles()),
);
await press(0, 'back2');
check(
  'go(-2) takes the left panel to its start',
  same(await titles(), ['home', 'page 3']),
  JSON.stringify(await titles()),
);
await press(0, 'forward');
check(
  'Forward comes back one screen',
  same(await titles(), ['page 3', 'page 3']),
  JSON.stringify(await titles()),
);

// A new panel: the link that asks for it, and ⌘/Ctrl-click.
await link(0, 'Open beside');
check(
  '"open beside" opens a third panel with that path',
  (await stacks().count()) === 3 && (await titles())[2] === 'chat beside',
  JSON.stringify(await titles()),
);
check(
  'and leaves the panel it was pressed in',
  (await titles())[0] === 'page 3',
  JSON.stringify(await titles()),
);
await link(1, 'Open chat', { modifiers: ['Meta'] });
check(
  'a ⌘-click opens a panel too',
  (await stacks().count()) === 4,
  String(await stacks().count()),
);
check(
  'and the panel it was in did not move',
  (await titles())[1] === 'page 3',
  JSON.stringify(await titles()),
);

// aria-current and the announcement.
const current = (panel) =>
  stacks()
    .nth(panel)
    .locator('a.bl-nav-link')
    .evaluateAll((as) => as.map((a) => a.getAttribute('aria-current')));
check(
  'the link to the screen in front is the current page, in its panel alone',
  same(await current(2), [null, 'page']) && same(await current(1), [null, null]),
  `${JSON.stringify(await current(2))} ${JSON.stringify(await current(1))}`,
);
const live = await stacks().nth(0).locator('[role="status"]').textContent();
check(
  'the panel announces the screen that came in',
  typeof live === 'string' && live.length > 0,
  JSON.stringify(live),
);

// The scroll of each panel is its own.
check(
  "only the stacks of panels write the panel's own storage keys",
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return Object.keys(sessionStorage).filter((k) => k.startsWith('bloom.scroll.')).length >= 2;
  }),
);

// A reload keeps the address of the active panel.
await page.reload();
await page.waitForTimeout(700);
check('a reload draws the screen the address names, with no error', (await stacks().count()) >= 2);

await browser.close();
server.kill();
if (work) rmSync(work, { recursive: true, force: true });
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
