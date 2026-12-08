import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--hide-scrollbars'] });
const [url, w, h] = [process.argv[2], +process.argv[3], +process.argv[4]];
const p = await (
  await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
).newPage();
await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
await p.waitForTimeout(7000);
const scr = () =>
  p.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter(
        (e) =>
          /auto|scroll/.test(getComputedStyle(e).overflowY) &&
          e.scrollHeight > e.clientHeight + 2 &&
          e.clientHeight > 80,
      )
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          cls: e.tagName + '.' + String(e.className).slice(0, 24),
          x: Math.round(r.x),
          w: Math.round(r.width),
          y: Math.round(r.y),
          h: Math.round(r.height),
          bar: e.offsetWidth - e.clientWidth,
          st: e.scrollTop,
          gut: getComputedStyle(e).scrollbarGutter,
          sw: getComputedStyle(e).scrollbarWidth,
        };
      }),
  );
console.log('scrollers', JSON.stringify(await scr()));
console.log(
  'html',
  await p.evaluate(
    () =>
      `${getComputedStyle(document.documentElement).overflowY} ${innerWidth - document.documentElement.clientWidth}px bar, scrollY ${scrollY}, doc ${document.scrollingElement.scrollHeight}`,
  ),
);
for (const x of [5, Math.round(w / 2), w - 5, 100]) {
  await p.mouse.move(x, h / 2);
  const hit = await p.evaluate(
    ([x, y]) => {
      const e = document.elementFromPoint(x, y);
      return e ? e.tagName + '.' + String(e.className).slice(0, 24) : null;
    },
    [x, h / 2],
  );
  const before = (await scr()).map((s) => s.st);
  await p.mouse.wheel(0, 120);
  await p.waitForTimeout(400);
  const after = (await scr()).map((s) => s.st);
  console.log(`wheel at x=${x} (hit ${hit}): scrollTops ${before} -> ${after}`);
}
await b.close();
