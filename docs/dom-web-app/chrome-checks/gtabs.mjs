// bun gtabs.mjs [url] : more tabs than the room (harness `Tabs-App.bloom`: five tabs in a 386 px column): the strip is the column's width and scrolls along itself, with no bar, and the selected tab's mark stays drawn.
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
for (const [w, h] of [
  [1280, 500],
  [390, 500],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(process.argv[2] ?? 'http://localhost:4401/');
  await p.waitForTimeout(1000);
  const r = await p.evaluate(() => {
    const t = document.querySelector('.bl-tabs');
    const col = t.parentElement.getBoundingClientRect();
    const c = getComputedStyle(t);
    const sel = t.querySelector('[aria-selected="true"]');
    const mark = sel ? getComputedStyle(sel, '::after') : null;
    const before = t.scrollLeft;
    t.scrollLeft = 9999;
    return {
      strip: Math.round(t.getBoundingClientRect().width),
      col: Math.round(col.width),
      sw: t.scrollWidth,
      cw: t.clientWidth,
      ov: c.overflowX,
      bar: c.scrollbarWidth,
      moved: t.scrollLeft > before,
      mark: mark ? mark.content !== 'none' && mark.height : null,
      right: Math.round(t.getBoundingClientRect().right),
      docW: document.scrollingElement.scrollWidth,
    };
  });
  const tag = `${w}x${h}`;
  check(
    `${tag}: the strip is no wider than its column (${r.strip} of ${r.col}) and the page does not scroll sideways (${r.docW})`,
    r.strip <= r.col && r.docW <= w,
    JSON.stringify(r),
  );
  check(
    `${tag}: the strip scrolls along itself (${r.sw} > ${r.cw}, overflow ${r.ov}, scrollbar ${r.bar})`,
    r.sw > r.cw && r.ov === 'auto' && r.bar === 'none' && r.moved,
    JSON.stringify(r),
  );
  check(
    `${tag}: the selected tab's mark is drawn (${r.mark})`,
    !!r.mark && r.mark !== 'auto',
    JSON.stringify(r),
  );
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
