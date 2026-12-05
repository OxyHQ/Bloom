// bun grestore.mjs : a panel scrolls inside itself, so the navigator puts a screen back where it was left (back, forward and reload), by route, with no scroll listener:
// the place is read once when the screen is left and written once when it is drawn again (`scroll-restoration.ts`, kept in history.state).
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const b = await chromium.launch({ executablePath: exe });
let bad = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };
const top = (p) => p.evaluate(() => { const s = [...document.querySelectorAll('.bl-chat-pane .bl-scroll, .bl-chat-pane .bl-vlist')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2 && e.getBoundingClientRect().height > 100); return s ? Math.round(s.scrollTop) : null; });
for (const [w, h] of [[390, 480], [1280, 480]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })).newPage();
  await p.addInitScript(() => localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'));
  await p.goto('http://localhost:4317/settings'); await p.waitForTimeout(2500);
  await p.evaluate(() => { const s = [...document.querySelectorAll('.bl-chat-pane .bl-scroll, .bl-chat-pane .bl-vlist')].find((e) => e.scrollHeight > e.clientHeight + 2 && e.getBoundingClientRect().height > 100); s.scrollTop = 260; }); await p.waitForTimeout(300);
  const y0 = await top(p);
  await p.evaluate(() => { const row = [...document.querySelectorAll('.bl-chat-pane button, .bl-chat-pane a, .bl-chat-pane [role=button]')].find((e) => /Writing Style/.test(e.textContent)); row.click(); }); await p.waitForTimeout(1200);
  check(`${w}: a pushed screen opens (${p.url().replace((process.env.BASE ?? 'http://localhost:4317'), '')})`, !p.url().endsWith('/settings'));
  await p.goBack(); await p.waitForTimeout(1500);
  const y1 = await top(p);
  check(`${w}: back puts the panel where it was left (${y0} -> ${y1})`, y0 > 200 && Math.abs(y1 - y0) <= 2, `${y0} -> ${y1}`);
  await p.goForward(); await p.waitForTimeout(1000); await p.goBack(); await p.waitForTimeout(1500);
  check(`${w}: and again after forward and back (${await top(p)})`, Math.abs((await top(p)) - y0) <= 2);
  // a reload: the place is in history.state
  await p.evaluate(() => dispatchEvent(new Event('pagehide'))); await p.reload(); await p.waitForTimeout(2500);
  const y2 = await top(p);
  check(`${w}: a reload comes back to it (${y2})`, Math.abs(y2 - y0) <= 2, `${y2} vs ${y0}`);
  await p.close();
}
await b.close(); process.exit(bad ? 1 : 0);
