// bun gpanels.mjs : panels are bounded viewports. Two panels side by side, one of them split in two, one over the other (the harness `Panels`, served on :4395):
// the document does not scroll, every panel's top edge is constant while its content scrolls, each scrolls by itself, and a soft-edge mask is on the box that
// holds the scroller (so it stays on the panel's edge as the content moves under it).
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
const url = process.argv[2] ?? 'http://localhost:4395/';
for (const [w, h] of [
  [1280, 800],
  [390, 844],
  [390, 700],
]) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
  ).newPage();
  await p.goto(url);
  await p.waitForTimeout(1200);
  const read = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.bl-top-toolbar-screen')].map((s) => {
        const r = s.getBoundingClientRect();
        const sc = s.querySelector('.bl-scroll, .bl-vlist');
        const vp = s.querySelector('.bl-top-toolbar-viewport');
        const m = getComputedStyle(vp);
        const mask = m.maskImage !== 'none' ? m.maskImage : m.webkitMaskImage;
        return {
          name: s.querySelector('.bl-top-toolbar-title-name')?.textContent,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          left: Math.round(r.left),
          h: Math.round(r.height),
          st: sc ? Math.round(sc.scrollTop) : null,
          ov: sc ? getComputedStyle(sc).overflowY : null,
          max: sc ? sc.scrollHeight - sc.clientHeight : 0,
          mask: /rgba\(0, 0, 0, 0\)|transparent/.test(mask ?? ''),
          vpH: Math.round(vp.getBoundingClientRect().height),
          vpTop: Math.round(vp.getBoundingClientRect().top),
        };
      }),
    );
  const tag = `${w}x${h}`;
  const start = await read();
  check(
    `${tag}: three panels, each a bounded viewport that scrolls inside itself`,
    start.length === 3 && start.every((s) => s.ov === 'auto' && s.max > 100),
    JSON.stringify(start.map((s) => [s.name, s.ov, s.max])),
  );
  check(
    `${tag}: the document does not scroll and has no vertical bar: the panels have theirs`,
    await p.evaluate(
      () =>
        document.scrollingElement.scrollHeight <= innerHeight &&
        innerWidth - document.documentElement.clientWidth === 0,
    ),
    '',
  );
  check(
    `${tag}: the panels fill the window's height`,
    Math.max(...start.map((s) => s.bottom)) === h && Math.min(...start.map((s) => s.top)) === 0,
    JSON.stringify(start.map((s) => [s.top, s.bottom])),
  );
  const names = start.map((s) => s.name);
  for (const [i, name] of names.entries()) {
    await p.evaluate((i) => {
      const sc = [...document.querySelectorAll('.bl-top-toolbar-screen')][i].querySelector(
        '.bl-scroll, .bl-vlist',
      );
      sc.scrollTop = 200;
    }, i);
    await p.waitForTimeout(250);
    const now = await read();
    check(
      `${tag}: ${name} scrolls (${now[i].st}) and its top edge is constant (${start[i].top} -> ${now[i].top})`,
      now[i].st === 200 && now[i].top === start[i].top && now[i].bottom === start[i].bottom,
      JSON.stringify(now[i]),
    );
    check(
      `${tag}: ${name} scrolled alone (the others stay at ${now
        .filter((_, j) => j !== i)
        .map((s) => s.st)
        .join(',')})`,
      now.every((s, j) => j === i || s.st === 0 || (names[j] && s.st === 200 && j < i)),
      JSON.stringify(now.map((s) => s.st)),
    );
    check(
      `${tag}: ${name}'s soft-edge mask is on the box that holds its scroller (${now[i].vpTop}, ${now[i].vpH}px: the panel's)`,
      now[i].mask && now[i].vpTop === now[i].top && now[i].vpH === now[i].h,
      JSON.stringify(now[i]),
    );
  }
  check(`${tag}: the document still has not moved`, await p.evaluate(() => scrollY === 0), '');
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
