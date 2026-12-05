#!/usr/bin/env node
// `.restorationKey(…)` on the DOM build, in a real browser: a keyed scroller (a `ScrollView`, a `VirtualList`, the welcome deck) goes
// back where it was when the page goes to another screen and Back, comes forward again, survives a reload, and is not written as
// it scrolls; a page that never calls the modifier carries none of the code. Builds `crates/native/tests/scroll-restoration` for the
// DOM, serves it (an address with no file extension is the app's page) and drives it with playwright-core.
//
//   BLOOM=path/to/bloom CHROME_PATH=path/to/chrome PLAYWRIGHT_CORE=path/to/playwright-core \
//     node crates/bloomc/scripts/scroll-restoration-chrome.mjs
//
// Not part of `cargo test`: it needs Chrome.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cpSync, createReadStream, existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const chrome =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bloom = process.env.BLOOM ?? 'bloom';
const playwright = [
  process.env.PLAYWRIGHT_CORE,
  join(homedir(), 'Developer/OxyHQ/Gemies/node_modules/playwright-core'),
]
  .filter(Boolean)
  .map((path) => {
    try {
      return createRequire(import.meta.url)(path);
    } catch {}
  })
  .find(Boolean);
if (!playwright)
  throw new Error('playwright-core not found (set PLAYWRIGHT_CORE to its directory)');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const build = (fixture, prefix) => {
  const root = mkdtempSync(join(tmpdir(), prefix));
  cpSync(join(here, '../../native/tests', fixture), root, { recursive: true });
  const result = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error(`bloom build web failed for ${fixture}`);
  return join(root, '.bloom/dist/web');
};
const dist = build('scroll-restoration', 'scroll-restoration-web-');
const plain = build('toast', 'scroll-restoration-none-');
check(
  readFileSync(join(dist, 'entry.js'), 'utf8').includes('bloomScroll'),
  'a page that calls restorationKey carries the code',
);
check(
  !readFileSync(join(plain, 'entry.js'), 'utf8').includes('bloomScroll'),
  'a page that never calls it carries none of it',
);

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};
const server = await new Promise((done) => {
  const s = createServer((request, response) => {
    const base = resolve(dist);
    const name = request.url.split('?')[0];
    const path = resolve(base, `.${name === '/' || !extname(name) ? '/index.html' : name}`);
    if (!path.startsWith(base + sep) || !existsSync(path) || !statSync(path).isFile())
      return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  });
  s.listen(0, () => done(s));
});
const origin = `http://localhost:${server.address().port}`;
const browser = await playwright.chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox'],
});
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const writes = 0;
  await page.addInitScript(() => {
    // Counts what the page writes into the history (it must not write on every scroll).
    const replace = history.replaceState.bind(history);
    window.__writes = 0;
    history.replaceState = (...args) => {
      window.__writes += 1;
      return replace(...args);
    };
  });
  const offset = (selector) =>
    page.evaluate((s) => document.querySelector(s)?.scrollTop ?? null, selector);
  const settle = async (selector, want, ms = 1500) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const at = await offset(selector);
      if (at !== null && Math.abs(at - want) <= 1) return at;
      await page.waitForTimeout(30);
    }
    return offset(selector);
  };
  const scrollTo = (selector, top) =>
    page.evaluate(
      ([s, y]) => {
        const e = document.querySelector(s);
        e.style.scrollSnapType = 'none';
        e.scrollTop = y;
        e.style.scrollSnapType = '';
      },
      [selector, top],
    );
  // A press from the page itself: Playwright's own click scrolls the button into view, which moves the very scroller under test.
  const press = (name) =>
    page.evaluate((label) => {
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label)?.click();
    }, name);
  const pathname = () => page.evaluate(() => location.pathname);

  // --- The feed: a ScrollArea keyed "feed". Scroll to 300, go to a profile, Back.
  await page.goto(`${origin}/`);
  await page.waitForSelector('.bl-scroll');
  await page.waitForTimeout(300);
  await scrollTo('.bl-scroll', 300);
  check((await offset('.bl-scroll')) === 300, 'the feed scrolls to 300');
  const before = await page.evaluate(() => window.__writes);
  for (let i = 0; i < 5; i += 1) {
    await scrollTo('.bl-scroll', 300 + i * 10);
    await page.waitForTimeout(20);
  }
  await scrollTo('.bl-scroll', 300);
  check(
    (await page.evaluate(() => window.__writes)) === before,
    'scrolling writes nothing into the history',
  );
  await press('Open pepe');
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  check((await page.locator('.bl-scroll').count()) === 0, 'the profile screen replaced the feed');
  const afterPush = await page.evaluate(() => window.__writes);
  check(
    afterPush - before <= 3,
    `going to the profile writes the history a few times, not per frame (${afterPush - before})`,
  );
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/');
  check((await settle('.bl-scroll', 300)) === 300, 'Back puts the feed at 300 again');
  // Forward and Back again: the entry keeps it.
  await page.goForward();
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/');
  check(
    (await settle('.bl-scroll', 300)) === 300,
    'a second Forward and Back still puts it at 300',
  );

  // A scroller that moved before leaving is saved where it was left, not where it was first.
  await scrollTo('.bl-scroll', 640);
  await press('Open pepe');
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/');
  check((await settle('.bl-scroll', 640)) === 640, 'it comes back to the last place, 640');

  // The browser's own Back from a screen it never wrote (Back, then Forward to the profile, then Back: the profile has no scroller).
  // A reload on the profile, then Back: the feed's offset was written into its history entry when the profile was pushed.
  await page.goForward();
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  await page.reload();
  await page.waitForSelector('text=Profile pepe');
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/');
  check(
    (await settle('.bl-scroll', 640)) === 640,
    'after a reload on the next screen, Back still puts the feed at 640',
  );

  // A reload on the feed itself: the entry's offsets were written when the page went away.
  await scrollTo('.bl-scroll', 420);
  await page.reload();
  await page.waitForSelector('.bl-scroll');
  check((await settle('.bl-scroll', 420)) === 420, 'a reload on the feed puts it at 420');

  // --- The list: a VirtualList keyed "rows" (its rows come a tick after the list).
  await page.goto(`${origin}/`);
  await page.waitForSelector('.bl-scroll');
  await press('Open rows');
  await page.waitForFunction(() => location.pathname === '/rows');
  await page.waitForSelector('.bl-vlist .bl-vlist-row');
  await scrollTo('.bl-vlist', 900);
  const listAt = await offset('.bl-vlist');
  check(listAt > 800, `the list scrolls (${listAt})`);
  await page.evaluate(() => document.querySelector('.bl-vlist-header button').click());
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/rows');
  check(
    Math.abs((await settle('.bl-vlist', listAt)) - listAt) <= 1,
    `Back puts the list at ${listAt} once its rows are drawn`,
  );

  // --- The deck: the welcome deck keyed "deck", opened to its stop.
  await page.goto(`${origin}/`);
  await page.waitForSelector('.bl-scroll');
  await press('Open deck');
  await page.waitForFunction(() => location.pathname === '/deck');
  await page.waitForSelector('.bl-suggestion-deck .bl-suggestion-item');
  await page.waitForTimeout(300);
  const stop = await page.evaluate(() => {
    const d = document.querySelector('.bl-suggestion-deck');
    const s = document.querySelector('.bl-suggestion-stop');
    return Math.round(s.getBoundingClientRect().top - d.getBoundingClientRect().top + d.scrollTop);
  });
  await scrollTo('.bl-suggestion-deck', stop);
  await page.waitForTimeout(200);
  const deckAt = await offset('.bl-suggestion-deck');
  check(deckAt > 100, `the deck opens (${deckAt})`);
  await page.evaluate(() => document.querySelector('.bl-suggestion-button').click());
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/deck');
  check(
    Math.abs((await settle('.bl-suggestion-deck', deckAt)) - deckAt) <= 1,
    `Back puts the deck at ${deckAt}, open as it was left`,
  );

  // --- A person who scrolls while the restore waits is not fought: a scroller that is short at first and grows.
  await page.goto(`${origin}/`);
  await page.waitForSelector('.bl-scroll');
  await scrollTo('.bl-scroll', 200);
  await press('Open pepe');
  await page.waitForFunction(() => location.pathname === '/profile/pepe');
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/');
  await settle('.bl-scroll', 200);
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(250);
  check(
    (await offset('.bl-scroll')) > 200,
    "the page is the person's once restored: a wheel moves it on",
  );

  check(errors.length === 0, `no page errors (${errors.join('; ')})`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
