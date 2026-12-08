// bun gab.mjs <label> : A/B evidence: how much the panel's top edge moves and whether a mask exists while the content scrolls, on this build (the served app).
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const label = process.argv[2] ?? 'build';
for (const [w, h] of [
  [1280, 330],
  [390, 500],
]) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
  ).newPage();
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317/c/preview-alia');
  await p.waitForTimeout(2800);
  const read = () =>
    p.evaluate(() => {
      const pane = document.querySelector('.bl-chat-pane');
      const r = pane.getBoundingClientRect();
      const sc = [...pane.querySelectorAll('.bl-vlist, .bl-scroll')].find(
        (s) =>
          s.scrollHeight > s.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(s).overflowY),
      );
      const masked = [...pane.querySelectorAll('*')]
        .filter((e) => {
          const c = getComputedStyle(e);
          return (
            (c.maskImage && c.maskImage !== 'none') ||
            (c.webkitMaskImage && c.webkitMaskImage !== 'none')
          );
        })
        .map((e) => ({
          cls: String(e.className).split(' ')[0],
          top: Math.round(e.getBoundingClientRect().top),
          h: Math.round(e.getBoundingClientRect().height),
          mask: (getComputedStyle(e).maskImage !== 'none'
            ? getComputedStyle(e).maskImage
            : getComputedStyle(e).webkitMaskImage
          ).slice(0, 80),
        }));
      return {
        paneTop: Math.round(r.top),
        scrollY: Math.round(scrollY),
        innerScroller: sc ? Math.round(sc.scrollTop) : null,
        masks: masked.length,
        firstMask: masked[0] ?? null,
      };
    });
  const a = await read();
  await p.evaluate(() => {
    const pane = document.querySelector('.bl-chat-pane');
    const sc = [...pane.querySelectorAll('.bl-vlist, .bl-scroll')].find(
      (s) =>
        s.scrollHeight > s.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(s).overflowY),
    );
    if (sc) sc.scrollTop = 150;
    else scrollTo(0, 150);
  });
  await p.waitForTimeout(400);
  const c = await read();
  console.log(
    `${label} ${w}x${h}: pane top ${a.paneTop} -> ${c.paneTop} (${a.paneTop === c.paneTop ? 'still' : 'MOVED'}), scrollY ${c.scrollY}, inner scroller ${c.innerScroller}, masks ${c.masks} ${JSON.stringify(c.firstMask)}`,
  );
  await p.screenshot({ path: `/tmp/ab-${label}-${w}.png` });
  await p.close();
}
await b.close();
