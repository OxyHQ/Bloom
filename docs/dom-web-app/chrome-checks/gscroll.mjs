// bun gscroll.mjs : the main panel scrolls with the DOCUMENT (the default for a screen the navigator draws). A wheel anywhere scrolls the page (`scrollY`), `html` has the bar,
// the panel does not move (its frame is a sticky layer behind the content, the pane's `::before` (`card-frame.ts`)), the toolbar and the composer are sticky over the content, the edge is the bar's own blur under a mask
// (not a mask on the moving content), and the thread can reach its end clear of the composer.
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
for (const route of ['/c/preview-alia', '/@pepe/details', '/settings'])
  for (const [w, h] of [
    [1280, 500],
    [1024, 500],
    [390, 500],
  ]) {
    const p = await (
      await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
    ).newPage();
    await p.addInitScript(() =>
      localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
    );
    await p.goto(base + route);
    await p.waitForTimeout(2800);
    const read = () =>
      p.evaluate(() => {
        const vis = (e) =>
          e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
        const shell = document.querySelector('.bl-chat-shell');
        const pane = document.querySelector('.bl-chat-pane');
        const fr = getComputedStyle(pane, '::before');
        const tb = [...pane.querySelectorAll('.bl-top-toolbar')].find(vis);
        const bt = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find(vis);
        const blur = (e, which) => {
          if (!e) return null;
          const c = getComputedStyle(e, '::before');
          const m = c.maskImage !== 'none' ? c.maskImage : c.webkitMaskImage;
          return /blur/.test(c.backdropFilter || c.webkitBackdropFilter || '') && m && m !== 'none';
        };
        const rows = [...pane.querySelectorAll('.bl-vlist-body > *')].filter(vis);
        const last = rows[rows.length - 1];
        return {
          scrollY: Math.round(scrollY),
          docH: document.scrollingElement.scrollHeight,
          docW: document.scrollingElement.scrollWidth,
          htmlOv: getComputedStyle(document.documentElement).overflowY,
          frame: [fr.position, fr.top, fr.left, fr.right, fr.bottom].join(' '),
          nav: Math.round(document.querySelector('.bl-chat-nav').getBoundingClientRect().top),
          tbTop: tb ? Math.round(tb.getBoundingClientRect().top) : null,
          btBottom: bt ? Math.round(bt.getBoundingClientRect().bottom) : null,
          btTop: bt ? Math.round(bt.getBoundingClientRect().top) : null,
          topBlur: blur(tb),
          bottomBlur:
            bt && bt.parentElement.getAttribute('data-bottom-toolbar-scroll-edge') !== 'none'
              ? blur(bt)
              : null,
          lastBottom: last ? Math.round(last.getBoundingClientRect().bottom) : null,
          softTop: tb ? tb.getAttribute('data-scroll-edge') : null,
        };
      });
    const tag = `${route} ${w}x${h}`;
    const a = await read();
    check(
      `${tag}: the document is the scroller (html overflow ${a.htmlOv}, ${a.docH} high of ${h}) and does not scroll sideways (${a.docW})`,
      a.htmlOv !== 'hidden' && a.htmlOv !== 'clip' && a.docH > h && a.docW <= w,
      JSON.stringify(a),
    );
    check(
      `${tag}: the frame is a sticky layer behind the content (${a.frame})`,
      a.frame.startsWith('sticky'),
      a.frame,
    );
    for (const x of [w - 5, Math.round(w * 0.7)]) {
      await p.mouse.move(x, h / 2);
      const before = (await read()).scrollY;
      await p.mouse.wheel(0, before > 50 ? -200 : 200);
      await p.waitForTimeout(500);
      const s = await read();
      check(
        `${tag}: a wheel at x=${x} scrolls the page (scrollY ${before} -> ${s.scrollY})`,
        s.scrollY !== before,
        JSON.stringify(s),
      );
    }
    await p.evaluate(() => scrollTo(0, 99999));
    await p.waitForTimeout(400);
    const end = await read();
    check(
      `${tag}: the frame, the sidebar and the bars keep their place while the page scrolls (frame ${end.frame === a.frame}, nav ${end.nav}, toolbar ${a.tbTop} -> ${end.tbTop}, composer ${a.btBottom} -> ${end.btBottom})`,
      end.frame === a.frame &&
        end.nav === 0 &&
        end.tbTop === a.tbTop &&
        end.btBottom === a.btBottom,
      JSON.stringify({ a, end }),
    );
    check(
      `${tag}: the edge is the bar's own blur under a mask, fixed to the bar (toolbar ${a.topBlur}, composer ${a.bottomBlur})`,
      a.topBlur === true && (a.bottomBlur === null || a.bottomBlur === true),
      JSON.stringify(a),
    );
    if (end.lastBottom !== null && end.btTop !== null)
      check(
        `${tag}: at the end the last message clears the composer (${end.lastBottom} <= ${end.btTop})`,
        end.lastBottom <= end.btTop + 1,
        JSON.stringify(end),
      );
    await p.screenshot({ path: `/tmp/scroll-${route.replace(/[/@]/g, '_')}-${w}.png` });
    await p.close();
  }
await b.close();
process.exit(bad ? 1 : 0);
