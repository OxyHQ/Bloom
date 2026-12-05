// bun gedge.mjs : Gemies' card bleeds to the window's edge: the wheel over the card's gap scrolls the panel, the scroller's bar is at the window's edge, the content stays inside the card.
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const b = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--hide-scrollbars'] });
let bad = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };
for (const route of ['/c/preview-alia', '/@pepe/details', '/settings']) for (const [w, h] of [[1280, 500], [1024, 500], [390, 500]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })).newPage();
  await p.addInitScript(() => localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'));
  await p.goto((process.env.BASE ?? 'http://localhost:4317') + route); await p.waitForTimeout(2600);
  const read = () => p.evaluate(() => { const pane = document.querySelector('.bl-chat-pane'); const sc = [...pane.querySelectorAll('.bl-vlist, .bl-scroll')].find((s) => s.scrollHeight > s.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(s).overflowY) && s.getBoundingClientRect().height > 100); const r = sc.getBoundingClientRect(); const pr = pane.getBoundingClientRect(); const kid = [...sc.children].find((k) => k.getBoundingClientRect().height > 0).getBoundingClientRect(); return { st: Math.round(sc.scrollTop), right: Math.round(r.right), paneRight: Math.round(pr.right), kidRight: Math.round(kid.right), top: Math.round(r.top), scrollY }; });
  const tag = `${route} ${w}x${h}`; const a = await read();
  const bleeds = w >= 768;
  check(`${tag}: the scroller reaches the window's edge (${a.right} of ${w}); the card ends at ${a.paneRight}`, bleeds ? a.right === w && a.paneRight === w - 12 : a.right === w, JSON.stringify(a));
  check(`${tag}: the content stays inside the card (${a.kidRight} <= ${a.paneRight})`, a.kidRight <= a.paneRight, JSON.stringify(a));
  await p.mouse.move(w - 5, h / 2); await p.mouse.wheel(0, a.st > 100 ? -150 : 150); await p.waitForTimeout(400); const c = await read();
  check(`${tag}: a wheel at x=${w - 5} (the window's edge${bleeds ? ', over the gap' : ''}) scrolls the panel (${a.st} -> ${c.st})`, c.st !== a.st, JSON.stringify(c));
  check(`${tag}: the panel does not move (top ${a.top} -> ${c.top}, scrollY ${c.scrollY})`, a.top === c.top && c.scrollY === 0, JSON.stringify(c));
  await p.screenshot({ path: `/tmp/edge-${route.replace(/[/@]/g, '_')}-${w}.png` });
  await p.close();
}
await b.close(); process.exit(bad ? 1 : 0);
