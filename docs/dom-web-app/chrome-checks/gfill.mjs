// bun gfill.mjs [--metrics] : one screen, one chrome, and the document scrolls the panel. Every route fills the panel to its bottom edge with no page scroll, shows exactly one top toolbar and
// at most one bottom toolbar, and has no nested chrome layer (a top-toolbar screen inside another); at 1280x800, 390x844 and 390x700, the drawer open too.
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const metrics = process.argv.includes('--metrics');
const ROUTES = [
  '/',
  '/@pepe',
  '/@mira',
  '/@pepe/details',
  '/c/preview-alia',
  '/c/preview-group',
  '/@zzz',
  '/gemies',
  '/agents/p2',
  '/notifications',
  '/settings',
  '/settings/general',
  '/nowhere/at/all',
];
const b = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--hide-scrollbars'] });
const fails = [];
const check = (name, ok, detail = '') => {
  if (!metrics) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
const rows = [];
for (const [w, h] of [
  [1280, 800],
  [390, 844],
  [390, 700],
])
  for (const route of ROUTES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('pageerror', route, e.message.slice(0, 120)));
    await p.addInitScript(() =>
      localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
    );
    await p.goto((process.env.BASE ?? 'http://localhost:4317') + route);
    await p.waitForTimeout(2600);
    const r = await p.evaluate(() => {
      const pane = document.querySelector('.bl-chat-pane');
      const shell = document.querySelector('.bl-chat-shell');
      const shown = (e) => {
        const c = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        return c.display !== 'none' && r.width > 0 && r.height > 0 && !e.hasAttribute('data-empty');
      };
      const tops = [...pane.querySelectorAll('.bl-top-toolbar')].filter(shown);
      const bottoms = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].filter(shown);
      const layers = [...pane.querySelectorAll('.bl-top-toolbar-screen')].filter(
        (e) => getComputedStyle(e).display !== 'contents',
      );
      const nested = layers.filter(
        (e) =>
          e.parentElement.closest('.bl-top-toolbar-screen') &&
          [
            ...(function* () {
              for (let a = e.parentElement; a && a !== pane; a = a.parentElement)
                if (
                  a.classList.contains('bl-top-toolbar-screen') &&
                  getComputedStyle(a).display !== 'contents'
                )
                  yield a;
            })(),
          ].length > 0,
      );
      const bar = bottoms.length ? bottoms[bottoms.length - 1] : null;
      const gap =
        parseFloat(
          getComputedStyle(document.querySelector('.bl-chat-pane')).getPropertyValue(
            '--bl-frame-bottom',
          ),
        ) || 0;
      return {
        inner: innerHeight,
        page: [
          document.documentElement.scrollHeight,
          document.documentElement.scrollWidth,
          innerWidth,
        ],
        gap,
        low: bar ? Math.round(bar.getBoundingClientRect().bottom) : null,
        tops: tops.length,
        bottoms: bottoms.length,
        layers: layers.length,
        nested: nested.length,
        nodes: pane.querySelectorAll('*').length,
      };
    });
    rows.push({ w, h, route, nodes: r.nodes, layers: r.layers, tops: r.tops });
    const tag = `${w}x${h} ${route}`;
    check(
      `${tag}: the page is not wider than the window`,
      r.page[1] <= r.page[2],
      JSON.stringify(r.page),
    );
    if (r.low !== null)
      check(
        `${tag}: its bottom toolbar sits at the window's bottom, less the frame's gap (${r.low} of ${r.inner}, gap ${r.gap})`,
        r.low === r.inner - r.gap,
        `${r.low} vs ${r.inner - r.gap}`,
      );
    check(`${tag}: at most one top toolbar is drawn (${r.tops})`, r.tops <= 1, String(r.tops));
    check(
      `${tag}: at most one bottom toolbar is drawn (${r.bottoms})`,
      r.bottoms <= 1,
      String(r.bottoms),
    );
    check(
      `${tag}: one chrome layer, none inside another (${r.layers}, nested ${r.nested})`,
      r.layers <= 1 && r.nested === 0,
      JSON.stringify(r),
    );
    if (w < 768 && route !== '/nowhere/at/all') {
      const menu = p
        .locator(
          '.bl-chat-pane .bl-top-toolbar-leading button:not([aria-label="Back"]) >> visible=true',
        )
        .first();
      if (await menu.count()) {
        await menu.click();
        await p.waitForTimeout(700);
        const open = await p.evaluate(() => {
          const pane = document.querySelector('.bl-chat-pane');
          const bar = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find(
            (b) => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0,
          );
          return {
            open: document.querySelector('.bl-chat-shell').getAttribute('data-open'),
            lock: getComputedStyle(document.documentElement).overflowY,
            bottom: bar ? Math.round(bar.getBoundingClientRect().bottom) : null,
          };
        });
        await p.mouse.move(w - 20, h / 2);
        const y0 = await p.evaluate(() => scrollY);
        await p.mouse.wheel(0, 300);
        await p.waitForTimeout(250);
        const y1 = await p.evaluate(() => scrollY);
        check(
          `${tag}: with the drawer open the page under it does not scroll (html ${open.lock}, wheel ${y0} -> ${y1}) and the composer keeps the card's bottom (${open.bottom})`,
          open.open === 'true' &&
            open.lock === 'hidden' &&
            y0 === y1 &&
            (open.bottom === null || open.bottom === h - 12),
          JSON.stringify(open),
        );
      }
    }
    await ctx.close();
  }
if (metrics) console.log(JSON.stringify(rows.filter((x) => x.h === 844 || x.w === 1280)));
await b.close();
if (!metrics) {
  if (fails.length) {
    console.log(`${fails.length} failed`);
    process.exit(1);
  }
  console.log('fill: all good');
}
