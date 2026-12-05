// bun gtyping.mjs : the group's typing bubble starts where the other bubbles start
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
let ok = true;
for (const w of [1280, 390]) {
  const p = await b.newPage({ viewport: { width: w, height: 844 }, colorScheme: 'dark' });
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317/c/preview-group');
  let r = null;
  for (let i = 0; i < 40 && !r; i++) {
    await p.waitForTimeout(500);
    r = await p.evaluate(() => {
      const t = document.querySelector('.bl-typing-pill');
      if (!t) return null;
      const bubbles = [
        ...document.querySelectorAll('.bl-vlist-row .bl-max-w, .bl-vlist-row .bl-max-frac'),
      ]
        .filter((e) => !e.closest('.bl-typing'))
        .map((e) => e.getBoundingClientRect())
        .filter((b) => b.left < innerWidth / 2);
      const tr = t.getBoundingClientRect();
      const bl = bubbles.length ? Math.min(...bubbles.map((b) => b.left)) : null;
      return {
        pill: [Math.round(tr.left * 10) / 10, Math.round(tr.width), Math.round(tr.height)],
        bubbleLeft: bl,
      };
    });
  }
  console.log(w, JSON.stringify(r));
  const good =
    r && r.bubbleLeft !== null && Math.abs(r.pill[0] - r.bubbleLeft) <= 1 && r.pill[2] >= 30;
  console.log(
    `${good ? 'ok  ' : 'FAIL'} ${w}: the typing bubble starts at the bubbles' edge and is a real bubble`,
  );
  ok = ok && good;
  if (r) await p.screenshot({ path: `/tmp/gshots/wa4/typing-${w}.png` });
  await p.close();
}
await b.close();
process.exit(ok ? 0 : 1);
