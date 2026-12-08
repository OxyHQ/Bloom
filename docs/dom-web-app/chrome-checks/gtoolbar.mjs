// bun gtoolbar.mjs : the conversation's top toolbar through a scroll to the end and back, at 1280 and 390, on two threads.
// Fails (exit 1) when the toolbar moves on scroll, when the controls' vertical centres differ by more than 1px, or when a centred
// title is not on the middle of the panel (within 1px).
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const fails = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
for (const width of [1280, 390])
  for (const route of ['/@mira', '/@pepe', '/c/preview-group']) {
    const p = await b.newPage({
      viewport: { width, height: width < 600 ? 844 : 800 },
      deviceScaleFactor: 1,
    });
    await p.addInitScript(() =>
      localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
    );
    await p.goto((process.env.BASE ?? 'http://localhost:4317') + route);
    await p.waitForTimeout(2500);
    const sample = () =>
      p.evaluate(() => {
        const bar = [...document.querySelectorAll('.bl-chat-pane .bl-top-toolbar')].find(
          (t) => !t.hasAttribute('data-empty') && t.getBoundingClientRect().height > 0,
        );
        if (!bar) return null;
        const box = (e) => {
          const r = e.getBoundingClientRect();
          return {
            top: r.top,
            cy: r.top + r.height / 2,
            cx: r.left + r.width / 2,
            w: r.width,
            h: r.height,
          };
        };
        const controls = [
          ...bar.querySelectorAll(
            '.bl-top-toolbar-leading button, .bl-top-toolbar-trailing button',
          ),
        ]
          .map((b) => ({ ...box(b), back: b.classList.contains('bl-top-toolbar-back') }))
          .filter((c) => c.w > 0);
        const title = bar.querySelector('.bl-top-toolbar-title');
        const visual = bar.querySelector('.bl-top-toolbar-visual');
        const pane =
          document.querySelector('.bl-chat-pane') ?? bar.closest('.bl-top-toolbar-screen');
        const pr = pane.getBoundingClientRect();
        return {
          bar: box(bar),
          controls,
          title: title && visual && visual.getBoundingClientRect().width > 0 ? box(title) : null,
          paneCx:
            pr.left +
            (pr.width -
              (parseFloat(
                getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue(
                  '--bl-pane-inset-end',
                ),
              ) || 0)) /
              2,
          position: getComputedStyle(bar).position,
        };
      });
    const tag = `${width} ${route}`;
    const first = await sample();
    if (!first) {
      check(`${tag}: a toolbar is drawn`, false, 'none');
      await p.close();
      continue;
    }
    const tops = [first.bar.top];
    for (const to of [99999, 600, 0, 99999, 0]) {
      await p.evaluate((to) => {
        const s = document.querySelector('.bl-vlist');
        if (s) s.scrollTop = to;
      }, to);
      await p.waitForTimeout(250);
      tops.push((await sample()).bar.top);
    }
    check(
      `${tag}: the toolbar does not move on scroll`,
      Math.max(...tops) - Math.min(...tops) < 0.5,
      tops.join(','),
    );
    // Transparent and floating: no fill, line or shadow on the strip, the list runs under it from the panel's top, and a point in a gap
    // of the strip belongs to the content (so a scroll or a click there reaches it).
    const under = await p.evaluate(() => {
      const bar = [...document.querySelectorAll('.bl-chat-pane .bl-top-toolbar')].find(
        (t) => !t.hasAttribute('data-empty') && t.getBoundingClientRect().height > 0,
      );
      const screen = bar.closest('.bl-top-toolbar-screen');
      const list = screen.querySelector('.bl-vlist');
      const row = bar.querySelector('.bl-top-toolbar-row').getBoundingClientRect();
      const c = getComputedStyle(bar);
      const r = getComputedStyle(bar.querySelector('.bl-top-toolbar-row'));
      const hit = document.elementFromPoint(row.left + row.width * 0.3, row.top + 28);
      return {
        bg: c.backgroundColor,
        rowBg: r.backgroundColor,
        shadow: c.boxShadow,
        line: c.borderBottomWidth,
        gap: Math.abs(list.getBoundingClientRect().top - screen.getBoundingClientRect().top),
        hit: !!hit?.closest('.bl-vlist') && !hit.closest('.bl-top-toolbar'),
      };
    });
    check(
      `${tag}: the toolbar has no fill, shadow or line`,
      under.bg === 'rgba(0, 0, 0, 0)' &&
        under.rowBg === 'rgba(0, 0, 0, 0)' &&
        under.shadow === 'none' &&
        under.line === '0px',
      JSON.stringify(under),
    );
    check(
      `${tag}: the list runs under the toolbar from the panel's top`,
      under.gap <= 1,
      `${under.gap}px below`,
    );
    check(
      `${tag}: a gap in the toolbar's strip reaches the content`,
      under.hit,
      'the strip took the point',
    );
    const cys = first.controls.map((c) => c.cy);
    check(
      `${tag}: the controls share one vertical centre`,
      cys.length < 2 || Math.max(...cys) - Math.min(...cys) <= 1,
      cys.join(','),
    );
    if (!first.title)
      console.log(
        `note ${tag}: this thread draws no title visual (the app's header gives it none)`,
      );
    if (first.title)
      check(
        `${tag}: the title is on the panel's middle`,
        Math.abs(first.title.cx - first.paneCx) <= 1,
        `${first.title.cx} vs ${first.paneCx}`,
      );
    if (width >= 768)
      check(
        `${tag}: no menu button when docked`,
        first.controls.every((c) => c.back || c.cx > first.paneCx),
        'a control on the leading side',
      );
    await p.close();
  }
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('top toolbar: all good');
