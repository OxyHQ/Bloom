#!/usr/bin/env node
// `toast(…)` on the DOM build, in a real browser: the region and its roles, the stack (the ones behind are the front one's height,
// 8px higher each, a little narrower), the timer and its pause, replacement by `id`, the action, dismissal, the place above the
// composer, above a modal, reduced motion, and the stylesheet only on a page that calls `toast`. Builds
// `crates/native/tests/toast` for the DOM, serves it and drives it with playwright-core.
//
//   BLOOM=path/to/bloom CHROME_PATH=path/to/chrome PLAYWRIGHT_CORE=path/to/playwright-core \
//     node crates/bloomc/scripts/toast-chrome.mjs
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

const root = mkdtempSync(join(tmpdir(), 'toast-web-'));
cpSync(join(here, '../../native/tests/toast'), root, { recursive: true });
const build = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) throw new Error('bloom build web failed');
const dist = join(root, '.bloom/dist/web');
// A page that never calls `toast` carries none of it: the deck fixture has no toast, so its stylesheet has no toast rule.
const deckRoot = mkdtempSync(join(tmpdir(), 'toast-none-'));
cpSync(join(here, '../../native/tests/suggestion-deck'), deckRoot, { recursive: true });
const deckBuild = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], {
  cwd: deckRoot,
  stdio: 'inherit',
});
if (deckBuild.status !== 0) throw new Error('bloom build web failed (no toast)');
check(
  !readFileSync(join(deckRoot, '.bloom/dist/web/bloom.css'), 'utf8').includes('.bl-toast') &&
    !readFileSync(join(deckRoot, '.bloom/dist/web/entry.js'), 'utf8').includes('bl-toast-title'),
  'a page that never calls toast has neither its rules nor its code',
);
check(
  readFileSync(join(dist, 'bloom.css'), 'utf8').includes('.bl-toast-region'),
  'a page that calls toast carries its rules',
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
    const path = resolve(
      base,
      `.${request.url === '/' ? '/index.html' : request.url.split('?')[0]}`,
    );
    if (!path.startsWith(base + sep) || !existsSync(path) || !statSync(path).isFile())
      return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  });
  s.listen(0, () => done(s));
});
const url = `http://localhost:${server.address().port}/`;
const browser = await playwright.chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox'],
});
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('button');
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const toasts = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.bl-toast:not([data-leaving])')]
        .filter((t) => !t.hidden)
        .map((t) => {
          const box = t.getBoundingClientRect();
          return {
            title: t.querySelector('.bl-toast-title')?.textContent,
            description: t.querySelector('.bl-toast-description')?.textContent ?? null,
            role: t.getAttribute('role'),
            type: t.dataset.type,
            behind: t.dataset.behind,
            hiddenFromAT: t.getAttribute('aria-hidden'),
            top: Math.round(box.top * 10) / 10,
            bottom: Math.round(box.bottom * 10) / 10,
            width: Math.round(box.width * 10) / 10,
            height: Math.round(box.height * 10) / 10,
          };
        }),
    );
  const settle = () => page.waitForTimeout(450);

  check(
    (await page.locator('.bl-toast-region').count()) === 0,
    'no region in the document before the first toast',
  );
  await press('Save');
  await settle();
  const region = await page.evaluate(() => {
    const r = document.querySelector('.bl-toast-region');
    return (
      r && {
        tag: r.tagName,
        live: r.getAttribute('aria-live'),
        label: r.getAttribute('aria-label'),
        parent: r.parentElement?.tagName,
        position: getComputedStyle(r).position,
        z: getComputedStyle(r).zIndex,
      }
    );
  });
  check(
    region?.tag === 'SECTION' &&
      region.live === 'polite' &&
      region.label === 'Notifications' &&
      region.parent === 'BODY',
    `one labelled live region at the end of the body (${JSON.stringify(region)})`,
  );
  let list = await toasts();
  check(
    list.length === 1 && list[0].title === 'Saved' && list[0].role === 'status',
    `a plain toast is role=status (${JSON.stringify(list)})`,
  );

  // Place: the bottom edge, above the composer (anchor positioning) with a gap, inside the viewport, over the page.
  const place = await page.evaluate(() => {
    const t = document.querySelector('.bl-toast').getBoundingClientRect();
    const composer = document
      .querySelector('.bl-composer, .bl-focus-composer-surface')
      ?.getBoundingClientRect();
    return {
      toastBottom: t.bottom,
      toastRight: t.right,
      composerTop: composer?.top,
      vw: innerWidth,
      vh: innerHeight,
      anchored: CSS.supports('anchor-name', '--x'),
    };
  });
  check(
    place.toastBottom <= place.vh && place.toastRight <= place.vw,
    `inside the viewport (${JSON.stringify(place)})`,
  );
  if (place.anchored)
    check(
      place.composerTop !== undefined &&
        place.toastBottom <= place.composerTop - 7 &&
        place.toastBottom >= place.composerTop - 9,
      `8px above the composer (${place.toastBottom} vs ${place.composerTop})`,
    );

  // Auto-close: 3 s by default; a toast that is hovered keeps its time.
  await page.waitForTimeout(3300);
  check((await toasts()).length === 0, 'it closes by itself after 3 seconds');
  check(
    (await page.locator('.bl-toast').count()) === 0,
    'and leaves the document once its motion ends',
  );

  await press('Fail');
  await settle();
  list = await toasts();
  check(
    list.length === 1 &&
      list[0].role === 'alert' &&
      list[0].type === 'error' &&
      list[0].description === 'Try again later',
    `an error is role=alert with its description (${JSON.stringify(list)})`,
  );
  // Close button.
  await page.locator('.bl-toast-close').click();
  await page.waitForTimeout(400);
  check(
    (await toasts()).length === 0 && (await page.locator('.bl-toast').count()) === 0,
    'the close button takes it away',
  );

  // Replacement by id: the same card, its title and its place.
  await press('Plain id');
  await press('Plain replaced');
  await settle();
  list = await toasts();
  check(
    list.length === 1 && list[0].title === 'Second',
    `a toast with the id of one on screen replaces it (${JSON.stringify(list)})`,
  );
  await press('Dismiss all');
  await page.waitForTimeout(400);

  // loading is kept (no time), replaced by success, which then closes.
  await press('Upload');
  await page.waitForTimeout(3400);
  list = await toasts();
  check(
    list.length === 1 &&
      list[0].type === 'loading' &&
      (await page.locator('.bl-toast-spinner').count()) === 1,
    'a loading toast stays, with a spinner',
  );
  await press('Uploaded');
  await settle();
  list = await toasts();
  check(
    list.length === 1 &&
      list[0].type === 'success' &&
      (await page.locator('.bl-toast-spinner').count()) === 0,
    'success replaces loading in place',
  );
  await press('Dismiss all');
  await page.waitForTimeout(400);

  // The stack: five toasts, three drawn, the newest in front, the ones behind its height, 8px higher each, narrower, content hidden.
  await press('Many');
  await settle();
  list = await toasts();
  check(
    list.length === 3 && list.map((t) => t.behind).join() === '2,1,0',
    `three drawn, the newest in front (${JSON.stringify(list.map((t) => [t.title, t.behind]))})`,
  );
  const front = list.find((t) => t.behind === '0');
  const one = list.find((t) => t.behind === '1');
  const two = list.find((t) => t.behind === '2');
  check(
    front.title === 'Five' && front.height > 40,
    `the front toast is the last one (${front.title}, ${front.height}px tall)`,
  );
  check(
    Math.abs(one.height - front.height) < 0.6 && Math.abs(two.height - front.height) < 0.6,
    "the ones behind are the front toast's height",
  );
  check(
    Math.abs(front.bottom - one.bottom - 8) < 0.6 && Math.abs(one.bottom - two.bottom - 8) < 0.6,
    '8px higher each',
  );
  check(one.width < front.width && two.width < one.width, 'a little narrower each');
  check(
    one.hiddenFromAT === 'true' && two.hiddenFromAT === 'true' && front.hiddenFromAT === 'false',
    'only the front toast is read out',
  );
  check(
    await page
      .locator('.bl-toast[data-behind="1"] > *:not([hidden])')
      .evaluateAll((n) => n.every((e) => getComputedStyle(e).display === 'none')),
    'a toast behind shows no content',
  );
  // The older two wait, hidden, with no timer: after 3 s the front goes and the next one comes forward.
  await page.waitForTimeout(3500);
  list = await toasts();
  check(list.length <= 3, `the stack goes down as the time runs out (${list.length} left)`);
  await press('Dismiss all');
  await page.waitForTimeout(400);
  check((await page.locator('.bl-toast').count()) === 0, 'toast.dismiss() takes every toast away');

  // Hover pauses the timer; leaving starts the rest of the time.
  await press('Quick');
  await page.waitForSelector('.bl-toast');
  const at = await page.evaluate(() => {
    const b = document.querySelector('.bl-toast').getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  });
  await page.mouse.move(at[0], at[1]);
  await page.waitForTimeout(2200);
  check((await toasts()).length === 1, 'the pointer in the stack keeps the toast past its 1500ms');
  await page.mouse.move(5, 5);
  await page.waitForTimeout(2000);
  check((await toasts()).length === 0, 'and it goes after the pointer leaves');

  // dismissible: false has no close button.
  await press('Sticky');
  await page.waitForSelector('.bl-toast');
  check(
    (await page.locator('.bl-toast-close').count()) === 0,
    'dismissible: false draws no close button',
  );
  await page.waitForTimeout(1300);

  // Action: runs and takes the toast away.
  await press('Delete');
  await settle();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.waitForTimeout(400);
  check(
    (await page.getByText('Undone 1').count()) === 1 && (await toasts()).length === 0,
    'the action runs and the toast goes',
  );

  // Over a modal: the page is inert, the toast is not, and Escape in the toast closes it, not the dialog.
  await press('Open dialog');
  await page.waitForSelector('.bl-dialog-root');
  await page.getByRole('button', { name: 'Toast over the dialog', exact: true }).click();
  await settle();
  const over = await page.evaluate(() => {
    const t = document.querySelector('.bl-toast');
    const box = t.getBoundingClientRect();
    const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return {
      inert: t.closest('[inert]') !== null,
      region: document.querySelector('.bl-toast-region').hasAttribute('inert'),
      hit: at?.closest('.bl-toast') !== null,
      toastZ: Number(getComputedStyle(document.querySelector('.bl-toast-region')).zIndex),
      dialogZ: Number(getComputedStyle(document.querySelector('.bl-dialog-root')).zIndex),
    };
  });
  check(
    !over.inert && !over.region && over.hit && over.toastZ > over.dialogZ,
    `a toast over a modal stays live and on top (${JSON.stringify(over)})`,
  );
  await page.locator('.bl-toast-close').focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check(
    (await page.locator('.bl-toast').count()) === 0 &&
      (await page.locator('.bl-dialog-root').count()) === 1,
    'Escape in a toast closes the toast, not the dialog',
  );
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();

  // Reduced motion: no animation, and removed at once.
  const calm = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const still = await calm.newPage();
  await still.goto(url);
  await still.getByRole('button', { name: 'Save', exact: true }).click();
  await still.waitForSelector('.bl-toast');
  const motion = await still.evaluate(() => {
    const t = document.querySelector('.bl-toast');
    return {
      animation: getComputedStyle(t).animationName,
      transition: getComputedStyle(t).transitionDuration,
      running: t.getAnimations().length,
    };
  });
  check(
    motion.animation === 'none' && motion.running === 0,
    `with reduced motion there is no animation (${JSON.stringify(motion)})`,
  );
  await still.locator('.bl-toast-close').click();
  await still.waitForTimeout(60);
  check((await still.locator('.bl-toast').count()) === 0, 'and it is gone at once');
  await calm.close();

  // Dark scheme: the card and the text read from the theme.
  const dark = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
  });
  const night = await dark.newPage();
  await night.goto(url);
  await night.getByRole('button', { name: 'Fail', exact: true }).click();
  await night.waitForSelector('.bl-toast');
  await night.waitForTimeout(450);
  await night.screenshot({ path: join(tmpdir(), 'toast-dark.png') });
  const colours = await night.evaluate(() => {
    const t = document.querySelector('.bl-toast');
    const s = getComputedStyle(t);
    return {
      background: s.backgroundColor,
      color: s.color,
      page: getComputedStyle(document.body).backgroundColor,
    };
  });
  check(
    colours.background !== colours.page && colours.color !== colours.background,
    `the card reads from the theme in dark (${JSON.stringify(colours)})`,
  );
  await dark.close();

  check(errors.length === 0, `no page errors (${errors.join('; ')})`);
} finally {
  await browser.close();
  server.close();
}
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
