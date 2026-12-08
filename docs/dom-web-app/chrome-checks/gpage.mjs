// bun gpage.mjs : the gemie's page: four 56 buttons with a 24 glyph, centred with an even gap, and the logo goes home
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
  const r = await p.evaluate(() => {
    const pane = document.querySelector('.bl-chat-pane');
    const pr = pane.getBoundingClientRect();
    // the row of actions: the buttons whose captions are Chat / Call / Pin|Unpin / More
    const names = ['Chat', 'Call', 'Unpin', 'Pin', 'More'];
    const caps = [...pane.querySelectorAll('*')].filter(
      (e) => e.children.length === 0 && names.includes(e.textContent.trim()),
    );
    const buttons = [];
    for (const c of caps) {
      let e = c;
      while (e && e !== pane && !(e.querySelector('svg') && e.getBoundingClientRect().height < 120))
        e = e.parentElement;
      const circle =
        [...e.querySelectorAll('button, [role=button], .bl-button')].find((x) =>
          x.querySelector('svg'),
        ) ?? e;
      const rc = circle.getBoundingClientRect();
      const svg = circle.querySelector('svg').getBoundingClientRect();
      buttons.push({
        n: c.textContent.trim(),
        cx: rc.x + rc.width / 2,
        w: Math.round(rc.width),
        h: Math.round(rc.height),
        glyph: Math.round(svg.width),
      });
    }
    return {
      buttons,
      centre:
        pr.x +
        (pr.width -
          (parseFloat(
            getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue(
              '--bl-pane-inset-end',
            ),
          ) || 0)) /
          2,
    };
  });
  // the page also has an "Unpin" row further down (a list item, not one of the four circles)
  r.buttons = r.buttons.filter((x) => x.w < 100);
  console.log(w, JSON.stringify(r));
  check(`${w}: four action buttons`, r.buttons.length === 4, String(r.buttons.length));
  check(
    `${w}: each is 56 with a 24 glyph`,
    r.buttons.every((x) => x.w === 56 && x.h === 56 && x.glyph === 24),
    JSON.stringify(r.buttons.map((x) => [x.w, x.h, x.glyph])),
  );
  const xs = r.buttons.map((x) => x.cx);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  check(
    `${w}: even gaps between them`,
    gaps.length > 0 && Math.max(...gaps) - Math.min(...gaps) <= 1,
    JSON.stringify(gaps),
  );
  const mid = (xs[0] + xs[xs.length - 1]) / 2;
  check(
    `${w}: the row is centred on the page`,
    Math.abs(mid - r.centre) <= 2 || (w < 600 && Math.abs(mid - w / 2) <= 2),
    `${mid} vs ${r.centre}`,
  );
  await ctx.close();
}
{
  // the logo goes home
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
  const p = await ctx.newPage();
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317/@pepe/details');
  await p.waitForTimeout(2500);
  await p.locator('.bl-chat-nav').getByText('Gemies', { exact: true }).first().click();
  await p.waitForTimeout(1200);
  check(
    `1280: the logo goes to / (${new URL(p.url()).pathname})`,
    new URL(p.url()).pathname === '/',
    p.url(),
  );
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('gemie page: all good');
