// bun gchrome.mjs : the chrome reserves its own room (sticky in the flow of the screen). At the top the first content starts after the toolbar, at the end the last content ends before the bottom
// toolbar, and a row of the content pinned to `--bl-chrome-top` sits right under the toolbar at any scroll. `--bl-chrome-top` and `--bl-chrome-bottom` are the tokens a screen's content pins to.
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--hide-scrollbars'] });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
const base = process.env.BASE ?? 'http://localhost:4317';
for (const route of [
  '/c/preview-alia',
  '/c/preview-group',
  '/@pepe/details',
  '/settings',
  '/gemies',
  '/notifications',
])
  for (const [w, h] of [
    [1280, 560],
    [390, 560],
  ]) {
    const p = await (
      await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
    ).newPage();
    await p.addInitScript(() =>
      localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
    );
    await p.goto(base + route);
    await p.waitForTimeout(2800);
    const probe = () =>
      p.evaluate(() => {
        const vis = (e) =>
          e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
        const pane = document.querySelector('.bl-chat-pane');
        const tb = [...pane.querySelectorAll('.bl-top-toolbar')].find(
          (e) => vis(e) && !e.hasAttribute('data-empty'),
        );
        const bt = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find(vis);
        const screen = tb ? tb.parentElement : null;
        const root = screen ? screen.querySelector('.bl-top-toolbar-viewport') : pane;
        const leaves = [...root.querySelectorAll('*')].filter(
          (e) =>
            vis(e) &&
            e.children.length === 0 &&
            (e.textContent || '').trim() &&
            !e.closest('.bl-top-toolbar, .bl-screen-bottom-toolbar'),
        );
        const first = leaves.sort(
          (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
        )[0];
        const last = leaves.sort(
          (a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom,
        )[0];
        const cs = screen ? getComputedStyle(screen) : null;
        return {
          scrollY: Math.round(scrollY),
          tbBottom: tb ? Math.round(tb.getBoundingClientRect().bottom) : null,
          tbTop: tb ? Math.round(tb.getBoundingClientRect().top) : null,
          btTop: bt ? Math.round(bt.getBoundingClientRect().top) : null,
          firstTop: first ? Math.round(first.getBoundingClientRect().top) : null,
          lastBottom: last ? Math.round(last.getBoundingClientRect().bottom) : null,
          token: cs ? cs.getPropertyValue('--bl-chrome-top').trim() : null,
          overlay: screen ? screen.getAttribute('data-top-toolbar-placement') === 'overlay' : false,
          docH: document.scrollingElement.scrollHeight,
          frameTop:
            parseFloat(
              getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue(
                '--bl-frame-top',
              ),
            ) || 0,
        };
      });
    const tag = `${route} ${w}x${h}`;
    await p.evaluate(() => scrollTo(0, 0));
    await p.waitForTimeout(300);
    const top = await probe();
    // an overlay screen (`.topToolbarPlacement(.overlay)`) starts under its bar by the app's own request
    if (top.tbBottom !== null && top.firstTop !== null && !top.overlay)
      check(
        `${tag}: at the top the first content starts after the toolbar (${top.firstTop} >= ${top.tbBottom})`,
        top.firstTop >= top.tbBottom - 1,
        JSON.stringify(top),
      );
    // a pinned row of the content: `top: var(--bl-chrome-top)` puts it right under the toolbar, at any scroll
    const pinned = await p.evaluate(() => {
      const pane = document.querySelector('.bl-chat-pane');
      const tb = [...pane.querySelectorAll('.bl-top-toolbar')].find(
        (e) =>
          getComputedStyle(e).display !== 'none' &&
          e.getBoundingClientRect().height > 0 &&
          !e.hasAttribute('data-empty'),
      );
      if (!tb) return null;
      const viewport = tb.parentElement.querySelector('.bl-top-toolbar-viewport');
      const host = viewport.querySelector('.bl-vlist, .bl-scroll') || viewport;
      const el = document.createElement('div');
      el.id = 'probe-pin';
      el.textContent = 'pinned';
      el.style.cssText =
        'position: sticky; top: var(--bl-chrome-top); height: 24px; background: red';
      host.insertBefore(el, host.firstChild);
      return true;
    });
    if (pinned) {
      await p.evaluate(() => scrollTo(0, 150));
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const el = document.getElementById('probe-pin').getBoundingClientRect();
        const tb = [...document.querySelectorAll('.bl-chat-pane .bl-top-toolbar')]
          .find(
            (e) =>
              getComputedStyle(e).display !== 'none' &&
              e.getBoundingClientRect().height > 0 &&
              !e.hasAttribute('data-empty'),
          )
          .getBoundingClientRect();
        return {
          pin: Math.round(el.top),
          tbBottom: Math.round(tb.bottom),
          scrollY: Math.round(scrollY),
        };
      });
      if (r.scrollY > 0)
        check(
          `${tag}: a row pinned to --bl-chrome-top sits right under the toolbar while the page scrolls (${r.pin} vs ${r.tbBottom})`,
          r.pin >= r.tbBottom - 1 && r.pin <= r.tbBottom + 2,
          JSON.stringify({ r, top }),
        );
    }
    await p.evaluate(() => document.getElementById('probe-pin')?.remove());
    await p.evaluate(() => scrollTo(0, 99999));
    await p.waitForTimeout(400);
    const end = await probe();
    if (end.btTop !== null && end.lastBottom !== null)
      check(
        `${tag}: at the end the last content ends before the bottom toolbar (${end.lastBottom} <= ${end.btTop})`,
        end.lastBottom <= end.btTop + 1,
        JSON.stringify(end),
      );
    await p.close();
  }
await b.close();
process.exit(bad ? 1 : 0);
