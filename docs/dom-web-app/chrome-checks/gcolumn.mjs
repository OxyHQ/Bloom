// bun gcolumn.mjs : ONE main panel (harness `Column` on :4397: a ScrollView whose column is `.frame(maxWidth: 620)`, soft-edge toolbar). The scroller is the window's width, the
// column is inside it and centred: the wheel with the pointer on either margin scrolls the panel, the scrollbar is at the window's edge, the document has no scroll or bar,
// the panel does not move, and the soft-edge mask is on the scroller's box (a vertical fade, the same across the whole width).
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
const url = process.argv[2] ?? 'http://localhost:4397/';
for (const [w, h] of [
  [1280, 800],
  [1024, 768],
  [390, 844],
]) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
  ).newPage();
  await p.goto(url);
  await p.waitForTimeout(1200);
  const read = () =>
    p.evaluate(() => {
      const sc = [...document.querySelectorAll('.bl-scroll, .bl-vlist')].find(
        (s) => s.scrollHeight > s.clientHeight + 2,
      );
      const r = sc.getBoundingClientRect();
      const col = sc.firstElementChild.getBoundingClientRect();
      const vp = sc.closest('.bl-top-toolbar-viewport');
      const m = getComputedStyle(vp);
      const tb = document.querySelector('.bl-top-toolbar').getBoundingClientRect();
      return {
        st: Math.round(sc.scrollTop),
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top),
        colL: Math.round(col.left),
        colR: Math.round(col.right),
        scrollY,
        docH: document.scrollingElement.scrollHeight,
        docBar: innerWidth - document.documentElement.clientWidth,
        tbTop: Math.round(tb.top),
        row: (() => {
          const r = document.querySelector('.bl-top-toolbar-row').getBoundingClientRect();
          return [Math.round(r.left), Math.round(r.right)];
        })(),
        title: (() => {
          const r = document.querySelector('.bl-top-toolbar-title-name').getBoundingClientRect();
          return Math.round((r.left + r.right) / 2);
        })(),
        foot: (() => {
          const f = document.querySelector('.bl-screen-bottom-toolbar');
          const k = f && f.querySelector('.bl-max-w, .bl-h, .bl-v');
          if (!k) return null;
          const r = k.getBoundingClientRect();
          return [Math.round(r.left), Math.round(r.right)];
        })(),
        mask: /rgba\(0, 0, 0, 0\)|transparent/.test(
          m.maskImage !== 'none' ? m.maskImage : m.webkitMaskImage,
        ),
        vpW: Math.round(vp.getBoundingClientRect().width),
      };
    });
  const tag = `${w}x${h}`;
  const s0 = await read();
  check(
    `${tag}: the scroller is the window's width (${s0.left}..${s0.right} of ${w}), so its scrollbar is at the window's edge`,
    s0.left === 0 && s0.right === w,
    JSON.stringify(s0),
  );
  check(
    `${tag}: the column is inside it, centred (${s0.colL}..${s0.colR})`,
    Math.abs(s0.colL - (w - s0.colR)) <= 1 && s0.colR - s0.colL <= w,
    JSON.stringify(s0),
  );
  check(
    `${tag}: the toolbar is as wide as the column (${s0.row} vs ${s0.colL}..${s0.colR}) and its title is centred on the column (${s0.title} vs ${Math.round((s0.colL + s0.colR) / 2)}), not on the window`,
    s0.row[0] === s0.colL &&
      s0.row[1] === s0.colR &&
      Math.abs(s0.title - (s0.colL + s0.colR) / 2) <= 1,
    JSON.stringify(s0),
  );
  check(
    `${tag}: the composer is as wide as the column too (${s0.foot})`,
    s0.foot !== null && s0.foot[0] === s0.colL && s0.foot[1] === s0.colR,
    JSON.stringify(s0),
  );
  check(
    `${tag}: the document has no scroll and no bar (${s0.docH}, ${s0.docBar}px)`,
    s0.docH <= h && s0.docBar === 0,
    JSON.stringify(s0),
  );
  check(
    `${tag}: the mask is a vertical fade on the scroller's box, the window's width (${s0.vpW})`,
    s0.mask && s0.vpW === w,
    JSON.stringify(s0),
  );
  let st = s0.st;
  const margins = w > s0.colR - s0.colL + 40 ? [10, w - 40] : [];
  for (const x of [...margins, w / 2]) {
    await p.mouse.move(x, h / 2);
    await p.mouse.wheel(0, 200);
    await p.waitForTimeout(350);
    const s = await read();
    check(
      `${tag}: the wheel at x=${x} (${x < s0.colL ? 'left margin' : x > s0.colR ? 'right margin' : 'the column'}) scrolls the panel (${st} -> ${s.st})`,
      s.st > st,
      JSON.stringify(s),
    );
    st = s.st;
    check(
      `${tag}: the panel does not move (top ${s.top}, toolbar ${s.tbTop}, scrollY ${s.scrollY})`,
      s.top === s0.top && s.tbTop === s0.tbTop && s.scrollY === 0,
      JSON.stringify(s),
    );
  }
  // the keyboard: after a press anywhere on the window (the margin included) space, PageDown and the arrows scroll the panel, as the document's do
  await p.mouse.click(w > 600 ? 10 : w / 2, h / 2);
  for (const key of ['PageUp', 'Space', 'ArrowUp', 'ArrowDown']) {
    const before = (await read()).st;
    await p.keyboard.press(key);
    await p.waitForTimeout(500);
    const after = (await read()).st;
    check(
      `${tag}: ${key} scrolls it after a press in the window (${before} -> ${after})`,
      after !== before,
      '',
    );
  }
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
