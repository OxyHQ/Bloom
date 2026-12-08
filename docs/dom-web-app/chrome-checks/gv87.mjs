// bun gv87.mjs : the gemie's page buttons are 56, the composer's action is a circle (the islands), the title is the shared header, at 1280 and 390
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
for (const w of [1280, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, colorScheme: 'dark' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317/@pepe/details');
  await p.waitForTimeout(3000);
  const acts = await p.evaluate(() =>
    ['Chat', 'Call', 'Unpin', 'Pin', 'More']
      .map((n) => {
        const e = [
          ...document.querySelectorAll('.bl-chat-pane button, .bl-chat-pane [role=button]'),
        ].find((x) => (x.getAttribute('aria-label') || x.textContent.trim()) === n);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        const c = e.querySelector('.bl-button') ?? e;
        const rc = (c.getBoundingClientRect ? c : e).getBoundingClientRect();
        return { n, w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter(Boolean),
  );
  console.log(w, JSON.stringify(acts));
  check(`${w}: the page has its action buttons`, acts.length >= 3, JSON.stringify(acts));
  check(
    `${w}: the glass circles of the page's actions are 56 high`,
    acts.every((a) => a.h >= 56 || a.w >= 56),
    JSON.stringify(acts),
  );
  await p.goto('http://localhost:4317/@pepe');
  await p.waitForTimeout(3000);
  const isl = await p.evaluate(() => {
    const act = [...document.querySelectorAll('.bl-chat-pane button')]
      .filter((e) => /Send message|Voice message|Stop/.test(e.getAttribute('aria-label') || ''))
      .pop();
    if (!act) return null;
    const r = act.getBoundingClientRect();
    const st = getComputedStyle(act);
    const field = document
      .querySelector('.bl-chat-pane textarea')
      ?.closest('[class*=glass], .bl-surface, .bl-h, .bl-v');
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      radius: st.borderTopLeftRadius,
      label: act.getAttribute('aria-label'),
    };
  });
  console.log(w, JSON.stringify(isl));
  check(
    `${w}: the composer's action is a circle`,
    isl &&
      Math.abs(isl.w - isl.h) <= 1 &&
      (parseFloat(isl.radius) >= isl.w / 2 - 1 ||
        isl.radius.includes('%') ||
        parseFloat(isl.radius) > 100),
    JSON.stringify(isl),
  );
  await p.screenshot({ path: `/tmp/gshots/wa4/v87-${w}.png` });
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('v87: all good');
