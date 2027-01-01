// node explore-parts.mjs <dist> <prefix> : BloomUI's CategoryBar and a screen action shown only while its panel is alone, in a real browser.
// The strip is a tablist named after its label whose one keyboard stop is the chosen tab; the chosen tab's bar is 2 tall and its label's
// width, the others have none; a press chooses a tab, the arrows choose the one they reach and the focus follows; choosing none makes
// the first tab the stop. A narrow window scrolls the strip and the Filters button after it does not move. The Map action, shown only
// while its panel is alone, is drawn at the panel's foot below lg and not from lg.
// a saved search's header and buttons are named after it.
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
const [dist] = process.argv.slice(2);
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
const port = server.address().port;
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : `  ${d}`}`);
  if (!ok) bad++;
};

const near = (a, b, by = 1) => Math.abs(a - b) <= by;

const visible = (page, selector) =>
  page.evaluate((selector) => {
    for (const n of document.querySelectorAll(selector)) {
      const r = n.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden') return true;
    }
    return false;
  }, selector);

const open = async (width) => {
  const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  await p.goto(`http://localhost:${port}/`);
  await p.waitForTimeout(1500);
  return { p, logs };
};

// ---- wide: the strip, the tabs, the keys, and no Map action ----
{
  const { p, logs } = await open(1280);
  const tabs = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('[role="tab"]')].map((t) => ({
        name: t.getAttribute('aria-label'),
        selected: t.getAttribute('aria-selected'),
        tabindex: t.getAttribute('tabindex'),
      })),
    );
  const kind = () =>
    p.evaluate(() => document.querySelector('[data-testid="kind"]')?.textContent ?? '');
  const list = await p.evaluate(() => {
    const l = document.querySelector('[role="tablist"]');
    return l ? l.getAttribute('aria-label') : null;
  });
  check('the strip is a tablist named after its label', list === 'Property type', String(list));
  let t = await tabs();
  check(
    'ten tabs, named after their labels',
    t.length === 10 && t[0].name === 'All' && t[9].name === 'Villa',
    JSON.stringify(t.map((x) => x.name)),
  );
  check(
    'the chosen tab is selected, the others are not',
    t
      .filter((x) => x.selected === 'true')
      .map((x) => x.name)
      .join() === 'All',
    JSON.stringify(t),
  );
  check(
    'the chosen tab is the one keyboard stop',
    t
      .filter((x) => x.tabindex === '0')
      .map((x) => x.name)
      .join() === 'All',
    JSON.stringify(t),
  );

  const bars = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('[role="tab"]')].map((tab) => {
        const name = tab.getAttribute('aria-label');
        let label = null;
        let bar = null;
        for (const n of tab.querySelectorAll('*')) {
          const r = n.getBoundingClientRect();
          if (!label && n.children.length === 0 && n.textContent === name) label = r.width;
          const fill = getComputedStyle(n).backgroundColor;
          if (Math.round(r.height) === 2 && fill !== 'rgba(0, 0, 0, 0)' && fill !== 'transparent')
            bar = r.width;
        }
        return { name, label, bar };
      }),
    );
  let b1 = await bars();
  const all = b1.find((x) => x.name === 'All');
  check(
    "the chosen tab has a 2 tall bar its label's width",
    all && all.bar != null && near(all.bar, Math.max(all.label, 24)),
    JSON.stringify(all),
  );
  check('no other tab has a bar', b1.filter((x) => x.bar != null).length === 1, JSON.stringify(b1));

  await p.click('[role="tab"][aria-label="House"]');
  await p.waitForTimeout(200);
  check('a press chooses its tab', (await kind()) === 'kind: house', await kind());
  t = await tabs();
  check(
    'the pressed tab is selected and the stop',
    t.find((x) => x.name === 'House')?.selected === 'true' &&
      t
        .filter((x) => x.tabindex === '0')
        .map((x) => x.name)
        .join() === 'House',
    JSON.stringify(t),
  );

  await p.focus('[role="tab"][aria-label="House"]');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  check('the right arrow chooses the next tab', (await kind()) === 'kind: room', await kind());
  const focused = () => p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  check('the focus follows the arrow', (await focused()) === 'Room', await focused());
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(200);
  check(
    'the left arrow chooses the one before',
    (await kind()) === 'kind: apartment',
    await kind(),
  );
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(200);
  check('the arrows hold at the first tab', (await kind()) === 'kind: all', await kind());

  await p.click('text=Choose none');
  await p.waitForTimeout(200);
  t = await tabs();
  check(
    'choosing none selects no tab',
    t.every((x) => x.selected !== 'true'),
    JSON.stringify(t),
  );
  check(
    'with none chosen the first tab is the stop',
    t
      .filter((x) => x.tabindex === '0')
      .map((x) => x.name)
      .join() === 'All',
    JSON.stringify(t),
  );
  b1 = await bars();
  check(
    'with none chosen no tab has a bar',
    b1.every((x) => x.bar == null),
    JSON.stringify(b1),
  );

  check(
    'from lg a Map action shown only while alone is not drawn',
    !(await visible(p, '[aria-label="Map"]')),
  );
  const centers = await p.evaluate(() =>
    [...document.querySelectorAll('[data-testid="favorite-controls"] .bl-button-decoration')].map(
      (layer) => {
        const button = layer.parentElement.getBoundingClientRect();
        const body = layer.getBoundingClientRect();
        return [
          button.left + button.width / 2 - (body.left + body.width / 2),
          button.top + button.height / 2 - (body.top + body.height / 2),
        ];
      },
    ),
  );
  check(
    'both a regular and a compact heart keep their fill under the outline',
    centers.length === 2 && centers.every(([x, y]) => near(x, 0) && near(y, 0)),
    JSON.stringify(centers),
  );

  const modeIcon = await p.locator('[data-testid="mode-icon"]').boundingBox();
  const modeLabel = await p.getByText('Long-term', { exact: true }).boundingBox();
  check(
    'an 18-point mode glyph leaves room before its words',
    modeIcon &&
      modeLabel &&
      near(modeIcon.width, 18) &&
      modeIcon.x + modeIcon.width + 5 <= modeLabel.x,
    JSON.stringify({ modeIcon, modeLabel }),
  );

  const splitState = () => p.locator('[data-testid="split-state"]').textContent();
  const pane = (name) => p.locator(`[data-testid="${name}"]`).boundingBox();
  const row = await pane('catalog-panels');
  const listPane = await pane('list-area');
  const detail = await pane('detail-area');
  check(
    'the catalog respects its own width after the sidebar, with room for its detail',
    (await splitState()) === 'together' &&
      row &&
      listPane &&
      detail &&
      detail.width >= 249 &&
      near(listPane.width, row.width - 258),
    JSON.stringify({ row, listPane, detail }),
  );
  await p.getByText('Resize catalog', { exact: true }).click();
  await p.waitForTimeout(300);
  const small = await pane('catalog-panels');
  const alone = await pane('list-area');
  check(
    'a narrower catalog gives the selected pane all the room',
    (await splitState()) === 'one' &&
      small &&
      alone &&
      near(alone.width, small.width) &&
      !(await pane('detail-area')),
    JSON.stringify({ small, alone }),
  );
  await p.getByText('Resize catalog', { exact: true }).click();
  await p.waitForTimeout(300);
  const restored = await pane('list-area');
  check(
    'the two panes return at the same width when the shell expands',
    (await splitState()) === 'together' &&
      listPane &&
      restored &&
      near(restored.width, listPane.width),
    JSON.stringify(restored),
  );
  await p.getByText('Frame results', { exact: true }).click();
  await p.waitForTimeout(500);
  const docked = await p.evaluate(() => {
    const row = document.querySelector('[data-bl-id="app-shell-row"]');
    const main = row?.querySelector('[data-bl-id="app-shell-main"]');
    const nav = row?.querySelector('[data-bl-id="app-shell-column"]');
    if (!row || !main || !nav) return null;
    return {
      width: row.clientWidth,
      main: main.getBoundingClientRect().width,
      nav: nav.getBoundingClientRect().width,
      right: main.getBoundingClientRect().right,
    };
  });
  check(
    'the bounded framed workspace fits beside its docked sidebar',
    docked &&
      docked.nav > 0 &&
      docked.main > 600 &&
      docked.main + docked.nav <= docked.width + 1 &&
      docked.right <= docked.width + 1,
    JSON.stringify(docked),
  );
  check('no page errors (wide)', logs.length === 0, logs.join(' | '));
}

// ---- below lg: the Map action at the panel's foot ----
{
  const { p, logs } = await open(900);
  check(
    "below lg the Map action is drawn at the panel's foot",
    await visible(p, '[aria-label="Map"]'),
  );
  check('no page errors (md)', logs.length === 0, logs.join(' | '));
}

// ---- narrow: the strip scrolls, the Filters button does not ----
{
  const { p, logs } = await open(390);
  const strip = () =>
    p.evaluate(() => {
      const l = document.querySelector('[role="tablist"]');
      const f = [...document.querySelectorAll('button, [role="button"]')].find(
        (n) => n.textContent?.trim() === 'Filters',
      );
      return l && f
        ? {
            scroll: l.scrollWidth,
            client: l.clientWidth,
            filters: f.getBoundingClientRect().left,
            right: f.getBoundingClientRect().right,
          }
        : null;
    });
  const before = await strip();
  check(
    'a narrow strip overflows and scrolls',
    before && before.scroll > before.client,
    JSON.stringify(before),
  );
  check(
    'the Filters button is inside the window',
    before && before.right <= 390,
    JSON.stringify(before),
  );
  await p.evaluate(() => {
    const l = document.querySelector('[role="tablist"]');
    l.scrollLeft = 200;
  });
  await p.waitForTimeout(200);
  const after = await strip();
  check(
    'the Filters button stays put as the strip scrolls',
    before && after && near(before.filters, after.filters),
    JSON.stringify({ before, after }),
  );
  check('the Map action is drawn in a compact window', await visible(p, '[aria-label="Map"]'));
  check('no page errors (narrow)', logs.length === 0, logs.join(' | '));
}

await b.close();
server.close();
process.exit(bad ? 1 : 0);
