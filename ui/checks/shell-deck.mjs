// node shell-deck.mjs <dist> : BloomUI's `Deck` (ADR 0009) inside `AppShell(deck:)`, built from DeckShell-App.bloom, one check for each behaviour of the inventory
// (docs/deck-inventory.md). Real pointer and key events in Chromium; every state is read back from the page, and from a reload for the saved ones.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
// BLOOM_CHECK_REQUIRE: a package.json beside a `playwright-core` (the CI job installs one); BLOOM_CHECK_CHROME: a browser executable (none: Playwright's own).
const require = createRequire(
  process.env.BLOOM_CHECK_REQUIRE ?? '/Users/nate/Developer/OxyHQ/Gemies/package.json',
);
const { chromium } = require('playwright-core');
const exe =
  process.env.BLOOM_CHECK_CHROME ??
  globSync(
    '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  )[0];
const [dist, shots = '.'] = process.argv.slice(2);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};
const server = http
  .createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(dist, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  })
  .listen(0);
const url = `http://localhost:${server.address().port}/`;
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};

// A panel's card is the scroller of its screen (the document-scroll design, `nodes.css`: a bounded host's pane): its screen's lists are in the card's flow and
// do not scroll by themselves. What is read of a screen is the screen in front: the ones its stack keeps under it are covered (`data-bl-covered`, out of sight).
const panels = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')].map((c) => {
      const r = c.getBoundingClientRect();
      const s = getComputedStyle(c);
      const inSight = (e) => !e.closest('[data-bl-covered]') && e.getBoundingClientRect().width > 0;
      const part = c.querySelector(':scope > .bl-deck-part:not(.bl-deck-ghost)');
      const sc = part && part.scrollHeight > part.clientHeight ? part : null;
      const bar = part && [...part.querySelectorAll('.bl-top-toolbar')].find(inSight);
      return {
        id: c.dataset.deckId,
        left: Math.round(r.left),
        top: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
        radius: getComputedStyle(c.querySelector('.bl-deck-part') ?? c).borderTopLeftRadius,
        title:
          part &&
          [...part.querySelectorAll('.bl-top-toolbar-title-name')].find(inSight)?.textContent,
        backs: [...c.querySelectorAll('.bl-top-toolbar-back')].filter(inSight).length,
        scrollTop: sc ? Math.round(sc.scrollTop) : null,
        inner: sc ? [sc.scrollHeight, sc.clientHeight] : null,
        overflow: part ? getComputedStyle(part).overflowY : null,
        barTop: bar ? Math.round(bar.getBoundingClientRect().top) : null,
        edge: bar ? getComputedStyle(bar, '::before').backgroundImage : 'none',
      };
    }),
  );
/** The saved columns: every panel but the first, which is the shell's main screen (the page's stack). */
const cols = async (p) => (await panels(p)).slice(1);
const fresh = async (w, h) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url);
  await p.waitForSelector('.bl-deck-panel', { state: 'attached' });
  await p.waitForTimeout(500);
  return { p, ctx, errors };
};
const ids = async (p) => (await cols(p)).map((x) => x.id);

// ---- the frame: geometry, heights, scroll, sizes (F1)
for (const [w, h] of [
  [1280, 800],
  [1920, 1000],
  [2560, 1200],
]) {
  const { p, ctx, errors } = await fresh(w, h);
  const tag = `${w}x${h}`;
  const cs = await panels(p);
  check(
    `${tag}: the main panel and three columns, 8 from the window's top and bottom, each as tall as the window less the gaps`,
    cs.length === 4 && cs[0].id === 'main' && cs.every((c) => c.top === 8 && c.h === h - 16),
    JSON.stringify(cs),
  );
  check(
    `${tag}: 28 round, 8 between them`,
    cs.every((c) => c.radius === '28px') &&
      Math.abs(cs[1].left - (cs[0].left + cs[0].w) - 8) <= 1 &&
      Math.abs(cs[2].left - (cs[1].left + cs[1].w) - 8) <= 1 &&
      Math.abs(cs[3].left - (cs[2].left + cs[2].w) - 8) <= 1,
    JSON.stringify(cs.map((c) => [c.left, c.w, c.radius])),
  );
  check(
    `${tag}: the first starts at the sidebar's edge (260)`,
    cs[0].left === 260,
    String(cs[0].left),
  );
  // Vertically nothing scrolls but the panels; sideways the PAGE scrolls across when the panels do not fit (the original's page deck), the sidebar held at the start edge.
  // 260 (sidebar) + 4 panels of 390 + 3 gaps of 8 + the end gap of 8 = 1852 at 1280, where they do not fit; wider, they share the room and fit.
  const across = await p.evaluate(() => document.documentElement.scrollWidth);
  check(
    `${tag}: the document has no vertical bar, and scrolls across only when the panels do not fit (${across} of ${w})`,
    (await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight)) &&
      (w === 1280 ? across === 1852 : across <= w),
    String(across),
  );
  check(
    `${tag}: no element inside the page scrolls sideways (the row, the panels' lists): only the page does`,
    (await p.evaluate(
      () =>
        [...document.querySelectorAll('*')].filter(
          (e) =>
            e.clientWidth > 0 &&
            e.scrollWidth > e.clientWidth + 1 &&
            /auto|scroll/.test(getComputedStyle(e).overflowX) &&
            e !== document.scrollingElement,
        ).length,
    )) === 0,
  );
  check(
    `${tag}: each panel's card is the scroller of its screen, and has more to scroll`,
    cs.every(
      (c) => c.overflow === 'auto' && c.inner && c.inner[0] > c.inner[1] && c.inner[1] === c.h,
    ),
    JSON.stringify(cs.map((c) => [c.overflow, c.inner, c.h])),
  );
  check(
    `${tag}: each panel's toolbar draws its soft edge (the bar's own fade over what scrolls under it), at the card's top`,
    cs.every((c) => /gradient/.test(c.edge) && c.barTop === c.top),
    JSON.stringify(cs.map((c) => [c.barTop, c.top, c.edge.slice(0, 24)])),
  );
  const widths = cs.map((c) => c.w);
  if (w === 1280) {
    check(
      `${tag}: the main panel is 390 at every width, and panels do not shrink below their width (390) and the deck scrolls across`,
      widths.every((x) => x === 390) &&
        (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)),
      JSON.stringify(widths),
    );
  } else if (w === 1920) {
    check(
      `${tag}: the main panel stays 390 and the columns share the room that is left, equally, between 390 and 620`,
      widths[0] === 390 &&
        widths.slice(1).every((x) => x === widths[1]) &&
        widths[1] > 390 &&
        widths[1] <= 620,
      JSON.stringify(widths),
    );
  } else {
    check(
      `${tag}: the columns stop growing at the widest (620), the main panel stays 390`,
      widths[0] === 390 && widths.slice(1).every((x) => x === 620),
      JSON.stringify(widths),
    );
  }
  // The wheel over a panel scrolls that panel alone.
  await p.mouse.move(cs[1].left + 100, 500);
  await p.mouse.wheel(0, 500);
  await p.waitForTimeout(400);
  const after = await panels(p);
  check(
    `${tag}: the wheel over a panel scrolls that panel alone, the card does not move`,
    after[1].scrollTop > 100 &&
      after[0].scrollTop === 0 &&
      after[2].scrollTop === 0 &&
      after.every((c, i) => c.top === 8 && c.h === cs[i].h) &&
      (await p.evaluate(() => scrollY)) === 0,
    JSON.stringify(after.map((c) => [c.scrollTop, c.top])),
  );
  check(
    `${tag}: the scrolled panel's toolbar stays at its card's top while its screen passes under it (${after[1].barTop})`,
    after[1].barTop === after[1].top,
    JSON.stringify(after[1]),
  );
  check(`${tag}: no page error`, errors.length === 0, errors.join('|'));
  await p.screenshot({ path: `${shots}/deck-${w}.png` });
  await ctx.close();
}

// ---- no layout shift while the page loads: the panels the Deck is first drawn with are at their width from the first frame
{
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__seen = [];
    const sample = () => {
      const w = [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')].map((c) =>
        Math.round(c.getBoundingClientRect().width),
      );
      if (w.length) window.__seen.push(w.join(','));
      if (performance.now() < 1500) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await p.goto(url);
  await p.waitForSelector('.bl-deck-panel', { state: 'attached' });
  await p.waitForTimeout(1800);
  const seen = [...new Set(await p.evaluate(() => window.__seen))];
  check(
    'the panels are drawn at their width from the first frame (no growing from nothing at load)',
    seen.length === 1 && seen[0] === '390,390,390,390',
    JSON.stringify(seen),
  );
  await ctx.close();
}

// ---- every panel scrolls vertically on its own, the main panel's too (a screen that is a ZStack around its scroller, as a feed over its overlay is, must be as bounded as the scroller)
{
  const { p, ctx } = await fresh(1600, 900);
  const scrollTops = async () => (await panels(p)).map((c) => c.scrollTop);
  const bounded = (await panels(p)).map((c) =>
    c.inner ? [c.inner[1], c.inner[0] > c.inner[1]] : null,
  );
  check(
    "each panel's scroller (its card) is bounded by the window, not its rows, and has more to scroll",
    bounded.every((x) => x && x[1] && x[0] < 900),
    JSON.stringify(bounded),
  );
  const panelsNow = await panels(p);
  for (let i = 0; i < panelsNow.length; i++) {
    const before = await scrollTops();
    await p.mouse.move(panelsNow[i].left + 100, 450);
    await p.mouse.wheel(0, 400);
    await p.waitForTimeout(350);
    const after = await scrollTops();
    check(
      `the wheel over panel ${i} scrolls that panel alone (${before[i]} -> ${after[i]})`,
      after[i] > before[i] && after.every((t, j) => j === i || t === before[j]),
      JSON.stringify([before, after]),
    );
  }
  await ctx.close();
}

// ---- resize (F4)
{
  const { p, ctx } = await fresh(1280, 800);
  check(
    'the main panel has no handle: a divider after each column and none after it (3 of 4 panels)',
    (await p.locator('.bl-deck-separator').count()) === 3 &&
      (await p.evaluate(() =>
        document
          .querySelector('.bl-deck-row > .bl-deck-panel')
          .nextElementSibling?.classList.contains('bl-deck-separator'),
      )) === false,
    '',
  );
  const sep = p.locator('.bl-deck-separator').first();
  check(
    'the divider is a separator with its range and a label',
    (await sep.getAttribute('role')) === 'separator' &&
      (await sep.getAttribute('aria-orientation')) === 'vertical' &&
      (await sep.getAttribute('aria-label'))?.startsWith('Resize'),
    String(await sep.getAttribute('aria-label')),
  );
  const box = await p.locator('.bl-deck-separator').first().boundingBox();
  const before = (await cols(p))[0];
  await p.mouse.move(box.x + 4, 300);
  await p.mouse.down();
  await p.mouse.move(box.x + 4 + 80, 300, { steps: 6 });
  const during = (await cols(p))[0];
  check(
    `dragging the divider widens the panel live (${before.w} -> ${during.w})`,
    during.w === before.w + 80,
    JSON.stringify([before.w, during.w]),
  );
  check(
    'while it drags the row is marked and nothing else moved',
    await p.evaluate(() =>
      document.querySelector('.bl-deck-row').hasAttribute('data-deck-resizing'),
    ),
    '',
  );
  await p.mouse.up();
  await p.waitForTimeout(200);
  const done = (await cols(p))[0];
  check(
    `the width is kept when it ends (${done.w})`,
    done.w === before.w + 80 &&
      !(await p.evaluate(() =>
        document.querySelector('.bl-deck-row').hasAttribute('data-deck-resizing'),
      )),
    JSON.stringify(done),
  );
  await p.mouse.move(box.x + 4 + 80, 300);
  await p.mouse.down();
  await p.mouse.move(box.x + 700, 300, { steps: 6 });
  await p.mouse.up();
  await p.waitForTimeout(200);
  check(
    'it never goes past the widest (620)',
    (await cols(p))[0].w === 620,
    String((await cols(p))[0].w),
  );
  await sep.focus();
  const w0 = (await cols(p))[0].w;
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(150);
  check(
    `ArrowLeft narrows it by 16 (${w0} -> ${(await cols(p))[0].w}), the separator's value follows`,
    (await cols(p))[0].w === w0 - 16 &&
      (await sep.getAttribute('aria-valuenow')) === String(w0 - 16),
    `${(await cols(p))[0].w} ${await sep.getAttribute('aria-valuenow')}`,
  );
  await p.keyboard.press('Shift+ArrowLeft');
  await p.waitForTimeout(150);
  check(
    "Shift does not make it faster (measured on the original: the kit's ResizeHandle takes the two arrows alone, 16 each)",
    (await cols(p))[0].w === w0 - 32,
    String((await cols(p))[0].w),
  );
  await p.keyboard.press('Home');
  await p.keyboard.press('End');
  await p.waitForTimeout(150);
  check(
    'Home and End leave the width alone',
    (await cols(p))[0].w === w0 - 32,
    String((await cols(p))[0].w),
  );
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(150);
  await p.reload();
  await p.waitForSelector('.bl-deck-panel');
  await p.waitForTimeout(400);
  check(
    'the width is saved and comes back',
    (await cols(p))[0].w === w0 - 16,
    String((await cols(p))[0].w),
  );
  await ctx.close();
}

// ---- reorder (F3)
{
  const { p, ctx } = await fresh(1920, 1000);
  const start = await ids(p);
  check(
    'the main panel has no grip: three grips for the four panels, none moves the main panel',
    (await p.locator('.bl-deck-handle').count()) === 3 &&
      (await p.locator('.bl-deck-panel').first().locator('.bl-deck-handle').count()) === 0,
    '',
  );
  const handle = p.locator('.bl-deck-handle').first();
  check(
    'each panel has a grip named for it',
    (await handle.getAttribute('aria-label')) === `Reorder ${start[0]}`,
    String(await handle.getAttribute('aria-label')),
  );
  const hb = await handle.boundingBox();
  const [first0, second, third] = await cols(p);
  await p.evaluate(() => {
    window.__deckPanels = [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')];
  });
  await p.mouse.move(hb.x + 10, hb.y + 10);
  await p.mouse.down();
  await p.mouse.move(hb.x + 10 + (second.left - first0.left) * 0.75, hb.y + 10, { steps: 5 });
  const mid = await p.evaluate(() =>
    [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')]
      .slice(1)
      .map((c) => [c.dataset.deckId, c.style.transform, getComputedStyle(c).zIndex]),
  );
  check(
    'dragging a grip moves the panel with the pointer and the others make way',
    mid[0][1].startsWith('translateX(') &&
      mid[0][2] === '3' &&
      mid[1][1].startsWith('translateX(-'),
    JSON.stringify(mid),
  );
  await p.mouse.move(hb.x + 10 + (third.left - first0.left) + 10, hb.y + 10, { steps: 5 });
  await p.mouse.up();
  // Just after it lands: the panels were moved, never drawn again (the same elements, none taken out and put back) and none comes in from nothing (a moved
  // panel is not a new one: no width or fade from zero, which flickered on every drop).
  await p.waitForTimeout(220);
  const landed = await p.evaluate(() => {
    const panels = [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')];
    return {
      same: panels.every((c) => window.__deckPanels.includes(c)),
      ghosts: document.querySelectorAll('.bl-deck-ghost').length,
      narrow: panels.filter(
        (c) => c.getBoundingClientRect().width < 300 || Number(getComputedStyle(c).opacity) < 1,
      ).length,
    };
  });
  check(
    'letting go moves the panels in place: the same elements, none narrowed or faded as if it were new',
    landed.same && landed.ghosts === 0 && landed.narrow === 0,
    JSON.stringify(landed),
  );
  await p.waitForTimeout(280);
  const dragged = await ids(p);
  check(
    `letting go lands it in the slot nearest (${start.join(',')} -> ${dragged.join(',')})`,
    JSON.stringify(dragged) === JSON.stringify([start[1], start[2], start[0]]),
    JSON.stringify(dragged),
  );
  check(
    'no transform is left on the panels',
    await p.evaluate(() =>
      [...document.querySelectorAll('.bl-deck-panel')].every((c) => c.style.transform === ''),
    ),
  );
  await p.mouse.move(hb.x + 10, hb.y + 10);
  // Escape cancels a drag.
  const g = p.locator('.bl-deck-handle').nth(1);
  const gb = await g.boundingBox();
  await p.mouse.move(gb.x + 10, gb.y + 10);
  await p.mouse.down();
  await p.mouse.move(gb.x + 200, gb.y + 10, { steps: 4 });
  await p.keyboard.press('Escape');
  await p.mouse.up();
  await p.waitForTimeout(300);
  check(
    'Escape cancels a drag: the order is as it was',
    JSON.stringify(await ids(p)) === JSON.stringify(dragged),
    JSON.stringify(await ids(p)),
  );
  // The keyboard.
  const first = p.locator('.bl-deck-handle').first();
  await first.focus();
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(400);
  const keyed = await ids(p);
  check(
    'ArrowRight on a focused grip moves its panel one place',
    JSON.stringify(keyed) === JSON.stringify([dragged[1], dragged[0], dragged[2]]),
    JSON.stringify(keyed),
  );
  check(
    'the grip keeps the focus after the move',
    await p.evaluate(
      (id) => document.activeElement?.getAttribute('data-deck-handle') === id,
      dragged[0],
    ),
  );
  check(
    'the move is announced (aria-live)',
    ((await p.locator('.bl-deck-live').textContent()) ?? '').includes('position 2 of 3'),
    String(await p.locator('.bl-deck-live').textContent()),
  );
  await p.keyboard.press('End');
  await p.waitForTimeout(300);
  check(
    'End takes it to the last place',
    (await ids(p)).at(-1) === dragged[0],
    JSON.stringify(await ids(p)),
  );
  await p.keyboard.press('Home');
  await p.waitForTimeout(300);
  check(
    'Home takes it to the first',
    (await ids(p))[0] === dragged[0],
    JSON.stringify(await ids(p)),
  );
  const order = await ids(p);
  await p.reload();
  await p.waitForSelector('.bl-deck-panel');
  await p.waitForTimeout(400);
  check(
    'the order is saved and comes back',
    JSON.stringify(await ids(p)) === JSON.stringify(order),
    JSON.stringify(await ids(p)),
  );
  await ctx.close();
}

// ---- add, the settings of a panel, remove
{
  const { p, ctx } = await fresh(1280, 800);
  const gear = (n) =>
    p.locator('.bl-deck-panel:not(.bl-deck-ghost) button[aria-label="Panel settings"]').nth(n);
  // The add strip is where the row ends (the original's `trailing`): the page is scrolled to its end first.
  await p.mouse.move(700, 450);
  await p.mouse.wheel(900, 0);
  await p.waitForTimeout(500);
  await p.getByText('Add panel').click();
  await p.waitForTimeout(80);
  const growing = (await panels(p)).at(-1);
  await p.waitForTimeout(1300);
  const added = await panels(p);
  check(
    `a new panel comes in from nothing (${growing?.w}px at 80 ms, then ${added.at(-1)?.w})`,
    growing && growing.w < 300 && added.at(-1).w === 390,
    JSON.stringify(growing),
  );
  check(
    'Add panel adds one at the end (after the three columns, the main panel stays first)',
    added.length === 5 && added[0].id === 'main',
    JSON.stringify(added.map((c) => c.id)),
  );
  const row = await p.evaluate(() => {
    const c = [...document.querySelectorAll('.bl-deck-panel')].at(-1).getBoundingClientRect();
    return {
      scrollLeft: Math.round(scrollX),
      visible: c.left >= 260 - 1 && c.right <= innerWidth + 1,
    };
  });
  check(
    'the new panel is scrolled into view',
    row.scrollLeft > 0 && row.visible,
    JSON.stringify(row),
  );
  // The settings: a dialog.
  await gear(1).click();
  await p.waitForTimeout(400);
  const dialog = await p.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    return d
      ? {
          text: d.textContent,
          switches: d.querySelectorAll('[role="switch"], input[type="checkbox"]').length,
        }
      : null;
  });
  check(
    "the gear opens the panel's settings: Allow resizing, the appearance (Surface), Reset, Remove",
    dialog !== null &&
      ['Allow resizing', 'Surface', 'Reset panel settings', 'Remove panel'].every((w) =>
        dialog.text.includes(w),
      ),
    JSON.stringify(dialog),
  );
  const handles = async () => p.locator('.bl-deck-separator').count();
  const h0 = await handles();
  await p.getByRole('dialog').locator('[role="switch"], input[type="checkbox"]').first().click();
  await p.waitForTimeout(300);
  check(
    "Allow resizing off takes the panel's handle away",
    (await handles()) === h0 - 1,
    `${h0} -> ${await handles()}`,
  );
  await p.getByRole('dialog').getByText('Remove panel').click();
  await p.waitForTimeout(150);
  const going = await p.evaluate(() => {
    const c = document.querySelector('.bl-deck-ghost[data-closing]');
    return c ? Math.round(c.getBoundingClientRect().width) : null;
  });
  check(
    `a panel that goes narrows and is still there at 150 ms (${going}px)`,
    going !== null && going < 390,
    String(going),
  );
  await p.waitForTimeout(800);
  check(
    'the picture of the removed panel is gone and the panel with it',
    (await p.locator('.bl-deck-ghost').count()) === 0 && (await cols(p)).length === 3,
    JSON.stringify(await ids(p)),
  );
  for (let i = 0; i < 2; i++) {
    await p.waitForTimeout(500);
    await gear(0).click();
    await p.waitForTimeout(400);
    await p.getByRole('dialog').getByText('Remove panel').click();
    await p.waitForTimeout(900);
  }
  check(
    'the last column stays (its Remove is off); the main panel is not one of them',
    (await cols(p)).length === 1 && (await panels(p)).length === 2,
    JSON.stringify(await ids(p)),
  );
  await ctx.close();
}

// ---- an engagement panel: a screen opened under a panel's own, in a card of its own, with a gap and a handle between (measured on Mention's original)
{
  const { p, ctx } = await fresh(1920, 1000);
  const cards = (n) =>
    p.evaluate(
      (n) =>
        [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel:not(.bl-deck-ghost)')][
          n
        ].querySelectorAll(':scope > .bl-deck-part:not(.bl-deck-ghost)') &&
        [
          ...[...document.querySelectorAll('.bl-deck-row > .bl-deck-panel:not(.bl-deck-ghost)')][
            n
          ].querySelectorAll(':scope > .bl-deck-part:not(.bl-deck-ghost)'),
        ].map((c) => {
          const r = c.getBoundingClientRect();
          return {
            left: Math.round(r.left),
            top: Math.round(r.top),
            w: Math.round(r.width),
            h: Math.round(r.height),
            radius: getComputedStyle(c).borderTopLeftRadius,
            title: [...c.querySelectorAll('.bl-top-toolbar-title-name')].find(
              (e) => !e.closest('[data-bl-covered]') && e.getBoundingClientRect().width > 0,
            )?.textContent,
            close: !!c.querySelector('button[aria-label="Close"]'),
            grip: !!c.querySelector('.bl-deck-handle'),
          };
        }),
      n,
    );
  const before = await cards(1);
  check('a panel is one card', before.length === 1 && before[0].h === 984, JSON.stringify(before));
  await p.locator('.bl-deck-panel').nth(1).getByText('Open split').click();
  await p.waitForTimeout(1000);
  const two = await cards(1);
  check(
    "the screen opens under the panel's own: two cards, one over the other, the same width",
    two.length === 2 &&
      two[0].left === two[1].left &&
      two[0].w === two[1].w &&
      two[1].top > two[0].top,
    JSON.stringify(two),
  );
  check(
    '8 between them, each 28 round, heights equal (what is left shared)',
    two[1].top - (two[0].top + two[0].h) === 8 &&
      two.every((c) => c.radius === '28px') &&
      Math.abs(two[0].h - two[1].h) <= 1 &&
      two[0].h + 8 + two[1].h === 984,
    JSON.stringify(two),
  );
  check(
    "the panel's own toolbar keeps the grip and the settings; the engagement panel has a close and no grip",
    two[0].grip && !two[0].close && two[1].close && !two[1].grip,
    JSON.stringify(two),
  );
  const sep = p.locator('.bl-deck-part-separator').first();
  const sr = await sep.boundingBox();
  check(
    'the handle is a separator, horizontal, a strip 20 high across the gap, as wide as the panel',
    (await sep.getAttribute('role')) === 'separator' &&
      (await sep.getAttribute('aria-orientation')) === 'horizontal',
    String(await sep.getAttribute('aria-orientation')),
  );
  const strip = await p.evaluate(() => {
    const s = document
      .querySelector('.bl-deck-part-separator > .bl-grip-strip')
      .getBoundingClientRect();
    const g = document.querySelector('.bl-deck-part-separator .bl-grip');
    return {
      top: Math.round(s.top),
      h: Math.round(s.height),
      w: Math.round(s.width),
      grip:
        Math.round(g.getBoundingClientRect().width) +
        'x' +
        Math.round(g.getBoundingClientRect().height),
    };
  });
  check(
    `strip 20 high centred on the gap (${strip.top}, ${strip.h}), the grip 25 by 15`,
    strip.h === 20 &&
      strip.top === two[0].top + two[0].h - 6 &&
      strip.w === two[0].w &&
      strip.grip === '25x15',
    JSON.stringify(strip),
  );
  const opacity = async () =>
    p.evaluate(
      () => getComputedStyle(document.querySelector('.bl-deck-part-separator .bl-grip')).opacity,
    );
  check('the grip is hidden at rest', (await opacity()) === '0', await opacity());
  await p.mouse.move(two[0].left + 100, two[0].top + two[0].h + 4);
  await p.waitForTimeout(300);
  check('and shows while the pointer is on the strip', (await opacity()) === '1', await opacity());
  // drag
  await p.mouse.down();
  await p.mouse.move(two[0].left + 100, two[0].top + two[0].h + 4 - 120, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  let moved = await cards(1);
  check(
    `dragging the handle trades height between the cards (${two.map((c) => c.h).join('+')} -> ${moved.map((c) => c.h).join('+')})`,
    moved[0].h < two[0].h - 100 && moved[0].h + moved[1].h === two[0].h + two[1].h,
    JSON.stringify(moved),
  );
  await p.mouse.move(two[0].left + 100, moved[0].top + moved[0].h + 4);
  await p.mouse.down();
  await p.mouse.move(two[0].left + 100, 0, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  moved = await cards(1);
  check(
    `it stops at the least of the card (224): ${moved[0].h}`,
    moved[0].h === 224,
    JSON.stringify(moved),
  );
  await sep.focus();
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(150);
  check(
    'the arrow keys move it by 16',
    (await cards(1))[0].h === 240,
    String((await cards(1))[0].h),
  );
  // another one: the open one shows it instead
  await p
    .locator('.bl-deck-panel')
    .nth(1)
    .locator('.bl-deck-part')
    .first()
    .getByText('Open split')
    .click();
  await p.waitForTimeout(600);
  check(
    'opening another instead of closing shows it in the same card (never a third)',
    (await cards(1)).length === 2,
    JSON.stringify(await cards(1)),
  );
  // close: the card goes out and the other takes the room back
  await p.locator('.bl-deck-panel').nth(1).locator('button[aria-label="Close"]').click();
  await p.waitForTimeout(150);
  const ghost = await p.evaluate(() => {
    const g = document.querySelector('.bl-deck-part.bl-deck-ghost[data-closing]');
    return g ? Math.round(g.getBoundingClientRect().height) : null;
  });
  check(
    `closing: the card is still there narrowing at 150 ms (${ghost}px)`,
    ghost !== null,
    String(ghost),
  );
  await p.waitForTimeout(800);
  const back = await cards(1);
  check(
    "and the panel's own takes all its room back",
    back.length === 1 &&
      back[0].h === 984 &&
      (await p.locator('.bl-deck-part.bl-deck-ghost').count()) === 0,
    JSON.stringify(back),
  );
  // not saved
  await p.locator('.bl-deck-panel').nth(1).getByText('Open split').click();
  await p.waitForTimeout(800);
  await p.reload();
  await p.waitForSelector('.bl-deck-panel');
  await p.waitForTimeout(600);
  check(
    'an engagement panel is not saved with the Deck',
    (await cards(1)).length === 1,
    JSON.stringify(await cards(1)),
  );
  await ctx.close();
}

// ---- the main panel is the page's stack; each column has a history of its own (F2)
{
  const { p, ctx } = await fresh(1920, 1000);
  const titles = async () => (await panels(p)).map((c) => c.title);
  const navs = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.bl-navigation-stack')].map((s) => s.dataset.navigation),
    );
  const path = () =>
    p.evaluate(
      () =>
        [...document.querySelectorAll('.bl-text')].find((e) => e.textContent?.startsWith('path:'))
          ?.textContent,
    );
  const addr = () => p.evaluate(() => location.pathname);
  check(
    "one page stack (the main panel's) and one for each column: the app's stack is mounted once, none hidden beside it",
    JSON.stringify(await navs()) ===
      JSON.stringify(['page', 'panel:deck-1#0', 'panel:deck-2#0', 'panel:deck-3#0']),
    JSON.stringify(await navs()),
  );
  check(
    'the page stack is inside the first panel',
    await p.evaluate(
      () =>
        document
          .querySelector('.bl-deck-row > .bl-deck-panel')
          .querySelector('[data-navigation="page"]') !== null,
    ),
  );
  check(
    'each panel starts from its source (the main panel from the root)',
    JSON.stringify(await titles()) === JSON.stringify(['Home', 'List', 'List', 'List']),
    JSON.stringify(await titles()),
  );
  const hist0 = await p.evaluate(() => history.length);
  await p.locator('.bl-deck-panel').nth(1).getByText('Open detail').click();
  await p.waitForTimeout(400);
  check(
    'a press in a column goes to that column alone',
    JSON.stringify(await titles()) === JSON.stringify(['Home', 'Detail List', 'List', 'List']),
    JSON.stringify(await titles()),
  );
  check(
    "the address and the browser's history do not follow a column",
    (await addr()) === '/' && (await p.evaluate(() => history.length)) === hist0,
    `${await addr()} ${await p.evaluate(() => history.length)} / ${hist0}`,
  );
  await p.locator('.bl-deck-panel').nth(2).getByText('Open detail').click();
  await p.waitForTimeout(400);
  check(
    'another column navigates on its own',
    JSON.stringify(await titles()) ===
      JSON.stringify(['Home', 'Detail List', 'Detail List', 'List']),
    JSON.stringify(await titles()),
  );
  await p.locator('.bl-deck-panel').nth(1).locator('.bl-top-toolbar-back:visible').click();
  await p.waitForTimeout(400);
  check(
    'Back in a column goes back in that column alone',
    JSON.stringify(await titles()) === JSON.stringify(['Home', 'List', 'Detail List', 'List']) &&
      (await addr()) === '/',
    JSON.stringify(await titles()),
  );
  check(
    'the pathname is the main panel\'s screen ("/")',
    (await path()) === 'path:/',
    String(await path()),
  );
  // A press in the main panel goes to the main panel, and the address follows it.
  await p.locator('.bl-deck-panel').nth(0).getByText('Open detail').click();
  await p.waitForTimeout(400);
  check(
    'a press in the main panel moves the main panel and the address (/detail/Home)',
    (await path()) === 'path:/detail/Home' &&
      (await addr()) === '/detail/Home' &&
      JSON.stringify(await titles()) ===
        JSON.stringify(['Detail Home', 'List', 'Detail List', 'List']),
    `${await path()} ${await addr()} ${JSON.stringify(await titles())}`,
  );
  check(
    "a new entry of the browser's history",
    (await p.evaluate(() => history.length)) === hist0 + 1,
  );
  // The sidebar is outside every panel: its press goes to the main panel even right after a column was used.
  await p.locator('.bl-deck-panel').nth(3).getByText('Open detail').click();
  await p.waitForTimeout(400);
  await p.getByText('Sidebar list').click();
  await p.waitForTimeout(400);
  check(
    'a press on the sidebar goes to the main panel, not to the column last used',
    JSON.stringify(await titles()) ===
      JSON.stringify(['List', 'List', 'Detail List', 'Detail List']) && (await addr()) === '/list',
    `${JSON.stringify(await titles())} ${await addr()}`,
  );
  // The main panel's stack keeps Home and Detail Home under List (covered, out of sight): one Back in sight in each panel, never the covered screens' too.
  check(
    'each panel shows one Back, the one of the screen in front (the covered screens under it show none)',
    JSON.stringify((await panels(p)).map((c) => c.backs)) === JSON.stringify([1, 0, 1, 1]),
    JSON.stringify((await panels(p)).map((c) => [c.title, c.backs])),
  );
  // The browser's Back and Forward move the main panel.
  await p.goBack();
  await p.waitForTimeout(500);
  check(
    "the browser's Back moves the main panel alone",
    (await addr()) === '/detail/Home' &&
      JSON.stringify(await titles()) ===
        JSON.stringify(['Detail Home', 'List', 'Detail List', 'Detail List']),
    `${await addr()} ${JSON.stringify(await titles())}`,
  );
  await p.goForward();
  await p.waitForTimeout(500);
  check(
    'and Forward',
    (await addr()) === '/list' && (await titles())[0] === 'List',
    `${await addr()} ${JSON.stringify(await titles())}`,
  );
  await p.locator('.bl-deck-panel').nth(0).locator('.bl-top-toolbar-back:visible').click();
  await p.waitForTimeout(500);
  const before = (await panels(p)).length;
  await p.locator('.bl-deck-panel').nth(1).getByText('Open beside').click();
  await p.waitForTimeout(900);
  const after = await panels(p);
  check(
    'a link with newPanel opens its route in a new column at the end',
    after.length === before + 1 && after.at(-1).title === 'Detail beside',
    JSON.stringify(after.map((c) => c.title)),
  );
  await p.reload();
  await p.waitForSelector('.bl-deck-panel');
  await p.waitForTimeout(500);
  check(
    "each column's history is saved and comes back; the main panel is the address's",
    JSON.stringify((await titles()).slice(1)) ===
      JSON.stringify(['List', 'Detail List', 'Detail List', 'Detail beside']),
    JSON.stringify(await titles()),
  );
  await ctx.close();
}

// ---- the main panel's engagement panel: it opens under the main panel, in the same panel
{
  const { p, ctx } = await fresh(1920, 1000);
  await p.locator('.bl-deck-panel').nth(0).getByText('Open split').click();
  await p.waitForTimeout(900);
  const parts = await p.evaluate(() =>
    [
      ...document
        .querySelector('.bl-deck-row > .bl-deck-panel')
        .querySelectorAll(':scope > .bl-deck-part:not(.bl-deck-ghost)'),
    ].map((c) => ({
      h: Math.round(c.getBoundingClientRect().height),
      close: !!c.querySelector('button[aria-label="Close"]'),
      grip: !!c.querySelector('.bl-deck-handle'),
    })),
  );
  check(
    'the main panel splits: two cards, the second with a close and no grip, the first with neither',
    parts.length === 2 && parts[1].close && !parts[1].grip && !parts[0].close && !parts[0].grip,
    JSON.stringify(parts),
  );
  check('the main panel stays 390 wide', Math.round((await panels(p))[0].w) === 390);
  await p.locator('.bl-deck-panel').nth(0).locator('button[aria-label="Close"]').click();
  await p.waitForTimeout(900);
  check(
    'and closes the same way',
    (await p.evaluate(
      () =>
        document
          .querySelector('.bl-deck-row > .bl-deck-panel')
          .querySelectorAll(':scope > .bl-deck-part:not(.bl-deck-ghost)').length,
    )) === 1,
  );
  await ctx.close();
}

// ---- the footer is the first panel's bottom toolbar over its foot, whatever the layout (the original's panel `bottomBar`): the list fills the whole panel and scrolls under it, it stays
// at the panel's foot while the posts move beneath, and the last row ends above it
for (const [w, h] of [
  [1280, 800],
  [1920, 1000],
  [1280, 500],
]) {
  const { p, ctx, errors } = await fresh(w, h);
  const tag = `footer ${w}x${h}`;
  const read = () =>
    p.evaluate(() => {
      const main = document.querySelector('.bl-deck-panel');
      const panel = main.getBoundingClientRect();
      const tool = main.querySelector('.bl-screen-bottom-toolbar');
      const t = tool.getBoundingClientRect();
      // The card is the scroller of the screen and its list (the document-scroll design).
      const card = main.querySelector(':scope > .bl-deck-part');
      const list = card && card.scrollHeight > card.clientHeight ? card : null;
      const rows = [...main.querySelectorAll('.bl-text')].filter((e) =>
        /^Home row \d+$/.test(e.textContent),
      );
      const last = rows.at(-1)?.getBoundingClientRect();
      return {
        panel: [Math.round(panel.top), Math.round(panel.bottom)],
        tool: [Math.round(t.top), Math.round(t.bottom), Math.round(t.height)],
        position: getComputedStyle(tool).position,
        list: list ? [list.clientHeight, Math.round(list.scrollTop), list.scrollHeight] : null,
        lastBottom: last ? Math.round(last.bottom) : null,
        text: [...main.querySelectorAll('.bl-text')]
          .find((e) => e.textContent === 'Footer banner')
          ?.getBoundingClientRect().top,
      };
    });
  const a = await read();
  check(
    `${tag}: the footer ends at the panel's foot and floats over it (${a.tool} in ${a.panel}, ${a.position})`,
    a.tool[1] === a.panel[1] && a.tool[0] > a.panel[0] && a.tool[2] > 96,
    JSON.stringify(a),
  );
  check(
    `${tag}: the list fills the whole panel, under the footer (${a.list?.[0]} of ${a.panel[1] - a.panel[0]})`,
    a.list !== null && a.list[0] === a.panel[1] - a.panel[0],
    JSON.stringify(a),
  );
  await p.mouse.move(400, 200);
  await p.mouse.wheel(0, 500);
  await p.waitForTimeout(400);
  const b2 = await read();
  check(
    `${tag}: the posts move under it and the footer stays (${a.tool[0]} -> ${b2.tool[0]}, scroll ${b2.list?.[1]})`,
    b2.list[1] > 100 && b2.tool[0] === a.tool[0] && b2.tool[1] === a.tool[1],
    JSON.stringify(b2),
  );
  await p.mouse.wheel(0, 100000);
  await p.waitForTimeout(500);
  const c = await read();
  // The footer is a bar (`role: "bar"`): its box holds the room it reserves over its band (the fade and the page's 16 of clearance, `nodes.css`), so the content ends at
  // the box's top, and the last row ends clear of the banner by at least the original's 16.
  check(
    `${tag}: the last row can be scrolled clear of the footer: it ends where the footer's room starts, by the original's 16 or more above its banner (${c.lastBottom} <= ${c.tool[0]}, <= ${c.text} - 16)`,
    c.lastBottom !== null && c.lastBottom <= c.tool[0] && c.lastBottom <= c.text - 16,
    JSON.stringify(c),
  );
  check(`${tag}: no page error`, errors.length === 0, errors.join('|'));
  await ctx.close();
}

// ---- the shell as Mention holds it (`mentionlike`): inside views of the app's own that give it no height, a sidebar shorter than the window (and taller than a low one)
for (const [w, h] of [
  [1280, 800],
  [1920, 1000],
  [2560, 1300],
  [1280, 500],
]) {
  const { p, ctx } = await fresh(w, h);
  const tag = `mentionlike ${w}x${h}`;
  const cs = await panels(p);
  check(
    `${tag}: each panel is as tall as the window less the gaps (${cs.map((c) => c.h).join(',')})`,
    cs.length === 4 && cs.every((c) => c.top === 8 && c.h === h - 16),
    JSON.stringify(cs),
  );
  check(
    `${tag}: the document has no bar`,
    await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight),
  );
  const side = await p.evaluate(() => {
    const c = document.querySelector('[data-bl-id="app-shell-column"]');
    const room = c.querySelector('.bl-scroll');
    return {
      scroll: room ? room.scrollHeight : null,
      client: room ? room.clientHeight : null,
      overflow: getComputedStyle(c).overflowY,
      h: Math.round(c.getBoundingClientRect().height),
    };
  });
  check(
    `${tag}: the column is never a scroller; the sidebar ${h < 640 ? 'scrolls in its own room (taller than the window)' : 'fits'}, the column as tall as the window`,
    side.overflow === 'visible' &&
      side.h === h &&
      (h < 640 ? side.scroll > side.client : side.scroll <= side.client + 1),
    JSON.stringify(side),
  );
  await ctx.close();
}

// ---- reduced motion: a panel closes at once
{
  const ctx = await b.newContext({
    viewport: { width: 1920, height: 1000 },
    reducedMotion: 'reduce',
  });
  const p = await ctx.newPage();
  await p.goto(url);
  await p.waitForSelector('.bl-deck-panel');
  await p.waitForTimeout(500);
  const n = (await panels(p)).length;
  await p
    .locator('.bl-deck-panel:not(.bl-deck-ghost) button[aria-label="Panel settings"]')
    .first()
    .click();
  await p.waitForTimeout(400);
  await p.getByRole('dialog').getByText('Remove panel').click();
  await p.waitForTimeout(150);
  check(
    'under reduced motion a removed panel is gone at once',
    (await panels(p)).length === n - 1 && (await p.locator('.bl-deck-ghost').count()) === 0,
    String((await panels(p)).length),
  );
  await ctx.close();
}

// ---- sync: a snapshot from elsewhere
{
  // 1100 wide: a column's width is its basis, and it takes the room that is left up to 620, so 500 is only seen where there is no more room than that
  const { p, ctx } = await fresh(1100, 1000);
  await p.evaluate(() => {
    document.querySelectorAll('.bl-deck-panel').forEach((c) => {
      c.__kept = c.dataset.deckId;
    });
  });
  await p.mouse.move(700, 450);
  await p.mouse.wheel(900, 0);
  await p.waitForTimeout(500);
  await p.getByText('Apply remote').click();
  await p.waitForTimeout(900);
  const state = await p.evaluate(() =>
    [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel:not(.bl-deck-ghost)')].map(
      (c) => ({
        id: c.dataset.deckId,
        w: Math.round(c.getBoundingClientRect().width),
        kept: c.__kept ?? null,
      }),
    ),
  );
  check(
    'a snapshot from elsewhere replaces the columns with the ones it names, at its widths; the main panel stays',
    state.length === 2 &&
      state[0].id === 'main' &&
      state[0].w === 390 &&
      state[1].id === 'deck-1' &&
      state[1].w === 500,
    JSON.stringify(state),
  );
  check(
    'a column it names that was there is the same one on the screen (not drawn again), and so is the main panel',
    state[1]?.kept === 'deck-1' && state[0]?.kept === 'main',
    JSON.stringify(state),
  );
  await p.reload();
  await p.waitForSelector('.bl-deck-panel');
  await p.waitForTimeout(500);
  check(
    "and it is saved as the Deck's own",
    (await panels(p)).length === 2 && (await panels(p))[1].w === 500,
    JSON.stringify(await panels(p)),
  );
  await ctx.close();
}

// ---- one mount of the main stack at all times: toggling the Deck and crossing `lg` move the stack (the same DOM node, its state, its place), never build it again
{
  const { p, ctx } = await fresh(1600, 900);
  await p.evaluate(() => {
    window.__page = document.querySelector('[data-navigation="page"]');
  });
  const probe = () =>
    p.evaluate(() => ({
      same: document.querySelector('[data-navigation="page"]') === window.__page,
      mounted: document.querySelectorAll('[data-navigation="page"]').length,
      connected: window.__page.isConnected,
      panels: document.querySelectorAll('.bl-deck-row > .bl-deck-panel').length,
      tap: [...document.querySelectorAll('.bl-button')]
        .map((x) => x.textContent)
        .find((t) => t.startsWith('Tap')),
    }));
  // The page's scroll place: its host's where a host bounds it (a Deck panel's card, the compact pane), else the document's (the window scrolls the page
  // with the Deck off).
  const scrolls = () =>
    p.evaluate(() => {
      const host = document
        .querySelector('[data-navigation="page"]')
        .closest('.bl-deck-part, .bl-chat-pane');
      return host && host.scrollHeight > host.clientHeight
        ? [Math.round(host.scrollTop)]
        : [Math.round(window.scrollY)];
    });
  await p.getByText('Tap 0').first().click();
  await p.getByText('Tap 1').first().click();
  await p.mouse.move(400, 500);
  await p.mouse.wheel(0, 700);
  await p.waitForTimeout(500);
  const place = (await scrolls())[0];
  check(
    `the main screen holds a state (taps) and a scroll place (${place})`,
    (await probe()).tap === 'Tap 2' && place > 300,
  );
  for (const [name, act] of [
    ['the Deck off', () => p.getByText('Toggle Deck').click()],
    ['the Deck on', () => p.getByText('Toggle Deck').click()],
    ['the window at 800 (compact)', () => p.setViewportSize({ width: 800, height: 900 })],
    ['the window back at 1600', () => p.setViewportSize({ width: 1600, height: 900 })],
  ]) {
    await act();
    await p.waitForTimeout(900);
    const now = await probe();
    check(
      `${name}: the same DOM node, mounted once, its state kept (${now.tap}, ${now.panels} panels)`,
      now.same && now.mounted === 1 && now.connected && now.tap === 'Tap 2',
      JSON.stringify(now),
    );
  }
  check(
    `its scroll place is kept across the layouts (${place} -> ${(await scrolls())[0]})`,
    (await scrolls())[0] === place,
    JSON.stringify(await scrolls()),
  );
  await ctx.close();
}

// ---- the compact window's reveal drawer, drawn by the chat shell's base (one implementation): the sidebar waits under the page, which slides aside as Gemies' does: by the sidebar's width (260), as a card 12 from the window's top and bottom, 24 round
{
  const ctx = await b.newContext({ viewport: { width: 420, height: 860 } });
  const p = await ctx.newPage();
  await p.goto(url);
  await p.waitForSelector('.bl-navigation-stack', { state: 'attached' });
  await p.waitForTimeout(600);
  const geo = () =>
    p.evaluate(() => {
      const shell = document.querySelector('.bl-chat-shell');
      const r = (e) =>
        e &&
        (({ x, y, width, height }) => ({
          x: Math.round(x),
          y: Math.round(y),
          w: Math.round(width),
          h: Math.round(height),
        }))(e.getBoundingClientRect());
      const nav = shell.querySelector('.bl-chat-nav');
      return {
        open: shell.dataset.open,
        page: r(shell.querySelector('.bl-chat-pane')),
        nav: r(nav),
        navVisible: getComputedStyle(nav).visibility,
        shield: getComputedStyle(shell.querySelector('.bl-chat-shield')).display,
        radius: getComputedStyle(shell.querySelector('.bl-chat-pane')).borderTopLeftRadius,
        frameGap: getComputedStyle(shell.querySelector('.bl-chat-pane'))
          .getPropertyValue('--bl-panel-gap')
          .trim(),
        frameRadius: getComputedStyle(shell.querySelector('.bl-chat-pane'))
          .getPropertyValue('--bl-card-radius')
          .trim(),
      };
    });
  const closed = await geo();
  check(
    'compact: the page fills the window, flat; the sidebar is under it and out of sight',
    // The compact page is the document (the browser scrolls it): it is at least the window's height, as tall as what it holds.
    closed.page.x === 0 &&
      closed.page.w === 420 &&
      closed.page.h >= 860 &&
      closed.navVisible === 'hidden' &&
      closed.shield === 'none' &&
      closed.radius === '0px',
    JSON.stringify(closed),
  );
  // the page's frame (the card's `::before` and its veil) is the shell's state in a bounded window too: no gap and no curve, so no band of the window's colour over the toolbar and the tab bar
  check(
    "compact: the page's frame has no gap and no curve while the drawer is shut",
    closed.frameGap === '0px' && closed.frameRadius === '0px',
    JSON.stringify(closed),
  );
  await p.evaluate(() => {
    window.__page = document.querySelector('[data-navigation="page"]');
  });
  await p.getByText('Navigation menu').click();
  await p.waitForTimeout(500);
  const open = await geo();
  check(
    // The drawer is the sidebar's 260 and the 12 the page keeps from it (`--bl-chat-nav-width`, the kit's `revealOffset`): the page slides by 272.
    "open: the page slid by the sidebar's width and its gap (272) as a card (12 above and below, 24 round), the sidebar uncovered full height, a shield over what is left of the page",
    open.open === 'true' &&
      open.page.x === 272 &&
      open.page.y === 12 &&
      open.page.h >= 836 &&
      open.radius === '24px' &&
      open.nav.x === 0 &&
      open.nav.w === 272 &&
      open.nav.h === 860 &&
      open.navVisible === 'visible' &&
      open.shield === 'block',
    JSON.stringify(open),
  );
  check(
    "open: the frame is the card's (12 gap, 24 curve) while it slides, as Gemies'",
    open.frameGap === '12px' && open.frameRadius === '24px',
    JSON.stringify(open),
  );
  check(
    'the window does not scroll sideways while it is open',
    (await p.evaluate(() => scrollX)) === 0 &&
      (await p.evaluate(() => document.documentElement.scrollWidth)) <= 420,
  );
  check(
    'the same main stack, mounted once',
    await p.evaluate(
      () =>
        document.querySelector('[data-navigation="page"]') === window.__page &&
        document.querySelectorAll('[data-navigation="page"]').length === 1,
    ),
  );
  check(
    'focus goes into the sidebar while it is open',
    await p.evaluate(() => document.activeElement?.closest('.bl-chat-nav') !== null),
  );
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  const sliding = await geo();
  check(
    `Escape closes it, and the sidebar is still in sight while the page slides back over it (page at ${sliding.page.x})`,
    sliding.open === 'false' &&
      sliding.navVisible === 'visible' &&
      sliding.page.x < 272 &&
      sliding.page.x > 0,
    JSON.stringify(sliding),
  );
  // the page is over the sidebar while it slides: where the two overlap, what is hit (and drawn) is the page, its toolbar and its bars, never the sidebar
  const overlap = await p.evaluate(
    ([x, y]) =>
      document.elementFromPoint(x, y)?.closest('.bl-chat-pane, .bl-chat-nav')?.className ?? '',
    [sliding.page.x + 8, 400],
  );
  check(
    'while it slides, the page is over the sidebar where they overlap',
    overlap.includes('bl-chat-pane'),
    overlap,
  );
  // the frame's gap and curve ease with the slide (typed lengths the pane transitions): mid-way they are between the card's and none, not flipped at once
  check(
    `while it slides, the frame's gap and curve are on their way (gap ${sliding.frameGap}, curve ${sliding.frameRadius})`,
    parseFloat(sliding.frameGap) > 0 &&
      parseFloat(sliding.frameGap) < 12 &&
      parseFloat(sliding.frameRadius) > 0 &&
      parseFloat(sliding.frameRadius) < 24,
    JSON.stringify(sliding),
  );
  await p.waitForTimeout(400);
  const shut = await geo();
  check(
    'then the page is back at 0, the sidebar out of sight, and focus is back on the page',
    shut.page.x === 0 &&
      shut.navVisible === 'hidden' &&
      (await p.evaluate(() => document.activeElement?.closest('.bl-chat-nav') === null)),
    JSON.stringify(shut),
  );
  await p.getByText('Navigation menu').click();
  await p.waitForTimeout(500);
  await p.mouse.click(380, 300);
  await p.waitForTimeout(500);
  check('a press on the page that is left closes it', (await geo()).page.x === 0);
  await ctx.close();
}

// ---- 768 to lg: the sidebar docked as the rail (a column of its own width), the page centred with it, no compact bar
{
  const ctx = await b.newContext({ viewport: { width: 900, height: 800 } });
  const p = await ctx.newPage();
  await p.goto(url);
  await p.waitForSelector('.bl-chat-shell', { state: 'attached' });
  await p.waitForTimeout(600);
  const g = await p.evaluate(() => {
    const s = document.querySelector('.bl-chat-shell');
    const r = (e) => {
      const x = e.getBoundingClientRect();
      return [Math.round(x.x), Math.round(x.width)];
    };
    return { nav: r(s.querySelector('.bl-chat-nav')), page: r(s.querySelector('.bl-chat-pane')) };
  });
  check(
    '900: the sidebar is docked beside the page, no drawer',
    g.nav[1] > 0 && g.page[0] >= g.nav[0] + g.nav[1] - 1,
    JSON.stringify(g),
  );
  const frame = await p.evaluate(() => {
    const pane = document.querySelector('.bl-chat-pane');
    const css = getComputedStyle(pane);
    return {
      gap: css.getPropertyValue('--bl-panel-gap').trim(),
      radius: css.getPropertyValue('--bl-card-radius').trim(),
      corner: css.borderTopLeftRadius,
    };
  });
  check(
    "900: the page is the card beside the rail, its frame with the page's gap and curve",
    frame.gap !== '0px' &&
      frame.radius !== '0px' &&
      frame.radius !== '' &&
      frame.corner === frame.radius,
    JSON.stringify(frame),
  );
  await ctx.close();
}

// ---- compact: no Deck, and nothing of it drawn
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto(url);
  await p.waitForSelector('.bl-navigation-stack', { state: 'attached' });
  await p.waitForTimeout(500);
  const state = await p.evaluate(() => ({
    panels: document.querySelectorAll('.bl-deck-panel').length,
    navs: [...document.querySelectorAll('.bl-navigation-stack')].map((s) => s.dataset.navigation),
    titles: [...document.querySelectorAll('.bl-top-toolbar-title-name')]
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => e.textContent),
  }));
  check(
    "390: no Deck drawn at all (no panel, no column stack), the main screen alone, in its stack: the page's",
    state.panels === 0 &&
      JSON.stringify(state.navs) === '["page"]' &&
      JSON.stringify(state.titles) === '["Home"]',
    JSON.stringify(state),
  );
  // Crossing `lg` in either direction draws the Deck or takes it away, and the page's stack is one at each size.
  await p.setViewportSize({ width: 1400, height: 900 });
  await p.waitForTimeout(800);
  const wide = await p.evaluate(() => ({
    panels: document.querySelectorAll('.bl-deck-row > .bl-deck-panel').length,
    navs: [...document.querySelectorAll('.bl-navigation-stack')].map((s) => s.dataset.navigation),
  }));
  check(
    'resized to 1400: the Deck is drawn, the page stack once, in the first panel',
    wide.panels === 4 &&
      wide.navs.filter((n) => n === 'page').length === 1 &&
      wide.navs.length === 4,
    JSON.stringify(wide),
  );
  await p.setViewportSize({ width: 800, height: 900 });
  await p.waitForTimeout(800);
  const narrow = await p.evaluate(() => ({
    panels: document.querySelectorAll('.bl-deck-panel').length,
    navs: [...document.querySelectorAll('.bl-navigation-stack')].map((s) => s.dataset.navigation),
  }));
  check(
    'and back to 800: the Deck is gone, the page stack once',
    narrow.panels === 0 && JSON.stringify(narrow.navs) === '["page"]',
    JSON.stringify(narrow),
  );
  await ctx.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
