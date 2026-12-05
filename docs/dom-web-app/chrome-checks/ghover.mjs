// bun ghover.mjs : the actions beside a bubble are hidden until the row is hovered or focused (fine pointer)
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
await p.addInitScript(() =>
  localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
);
await p.goto('http://localhost:4317/c/preview-pepe');
await p.waitForTimeout(2500);
const state = () =>
  p.evaluate(() =>
    [...document.querySelectorAll('.bl-vlist-row .bl-menu-trigger:not(.bl-context-trigger)')].map(
      (t) => {
        let e = t,
          op = 1;
        while (e && !e.classList.contains('bl-vlist-row')) {
          op *= +getComputedStyle(e).opacity;
          e = e.parentElement;
        }
        return {
          op,
          pe: getComputedStyle(t).pointerEvents,
          y: Math.round(t.getBoundingClientRect().y),
        };
      },
    ),
  );
const idle = await state();
console.log('idle: visible actions', idle.filter((s) => s.op > 0.5).length, 'of', idle.length);
const target = await p.evaluate(() => {
  const bubble = [...document.querySelectorAll('.bl-vlist-row .bl-pressable')].find(
    (e) => e.getBoundingClientRect().y > 250 && e.getBoundingClientRect().height > 20,
  );
  const r = bubble.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await p.mouse.move(target.x, target.y);
await p.waitForTimeout(400);
const hov = await state();
console.log('hover: visible actions', hov.filter((s) => s.op > 0.5).length, 'of', hov.length);
await p.screenshot({ path: '/tmp/gshots/wa4/hover-1280.png' });
await p.mouse.move(5, 5);
await p.waitForTimeout(300);
const after = await state();
console.log('after leave: visible', after.filter((s) => s.op > 0.5).length);
// keyboard focus: tab through the page until the focus is inside a row, then its actions show
let seen = 0;
for (let i = 0; i < 60 && !seen; i++) {
  await p.keyboard.press('Tab');
  await p.waitForTimeout(60);
  seen = (await state()).filter((s) => s.op > 0.5).length;
}
console.log('keyboard focus reveals', seen, 'action group(s) after', 'tab presses');
await b.close();
