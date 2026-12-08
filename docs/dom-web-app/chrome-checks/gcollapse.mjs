// bun gcollapse.mjs : the docked sidebar folds and unfolds (1280 and 768-1023), persists across a reload, and the narrow drawer still reveals (390).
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
const widths = () => (document) => 0;
for (const width of [1280, 900, 768]) {
  const ctx = await b.newContext({ viewport: { width, height: 800 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true');
      localStorage.removeItem('bloom.kv:gemies.shell:sidebar.collapsed');
      sessionStorage.setItem('seeded', '1');
    }
  });
  await p.goto('http://localhost:4317/@pepe');
  await p.waitForTimeout(2200);
  const m = () =>
    p.evaluate(() => {
      const n = document.querySelector('.bl-chat-nav').getBoundingClientRect();
      const pane = document.querySelector('.bl-chat-pane').getBoundingClientRect();
      const menu = [...document.querySelectorAll('.bl-top-toolbar-leading button')].filter(
        (x) => x.getBoundingClientRect().width > 0 && x.getAttribute('aria-label') !== 'Back',
      ).length;
      return {
        nav: Math.round(n.width),
        paneX: Math.round(pane.x),
        paneW: Math.round(pane.width),
        vw: innerWidth,
        menu,
        inert: document.querySelector('.bl-chat-nav').inert,
        vis: getComputedStyle(document.querySelector('.bl-chat-nav')).visibility,
      };
    });
  const a = await m();
  check(
    `${width}: docked sidebar is 260 wide with no menu button`,
    a.nav === 260 && a.menu === 0 && !a.inert,
    JSON.stringify(a),
  );
  await p.click('button[aria-label="Collapse sidebar"], button[aria-label*="ollapse"]');
  await p.waitForTimeout(500);
  const c = await m();
  check(
    `${width}: pressing the collapse glyph folds it and the panel takes the width`,
    c.paneX <= 13 && c.paneW >= c.vw - 25 && c.inert && c.vis === 'hidden',
    JSON.stringify(c),
  );
  check(`${width}: the toolbar draws a button to unfold it`, c.menu === 1, JSON.stringify(c));
  await p.reload();
  await p.waitForTimeout(2200);
  const r = await m();
  check(
    `${width}: the folded state survives a reload`,
    r.paneX <= 13 && r.menu === 1,
    JSON.stringify(r),
  );
  await p.click('.bl-top-toolbar-leading button:not([aria-label="Back"])');
  await p.waitForTimeout(500);
  const u = await m();
  check(
    `${width}: the menu button unfolds it again`,
    u.nav === 260 && u.paneX === 260 && u.menu === 0 && !u.inert,
    JSON.stringify(u),
  );
  await ctx.close();
}
{
  // narrow: the reveal drawer is untouched
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true');
    localStorage.setItem('bloom.kv:gemies.shell:sidebar.collapsed', 'true');
  });
  await p.goto('http://localhost:4317/@pepe');
  await p.waitForTimeout(2200);
  await p.click('.bl-top-toolbar-leading button:not([aria-label="Back"])');
  await p.waitForTimeout(500);
  const o = await p.evaluate(() => ({
    open: document.querySelector('.bl-chat-shell').dataset.open,
    x: Math.round(document.querySelector('.bl-chat-pane').getBoundingClientRect().x),
  }));
  check(
    '390: the menu button reveals the drawer even with the docked state folded',
    o.open === 'true' && o.x > 200,
    JSON.stringify(o),
  );
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('sidebar fold: all good');
