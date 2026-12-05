// node shell-deck.mjs <dist> : AppShell's Deck (`deck:`), built from DeckShell-App.bloom.
// From `lg` the panels sit side by side beside the docked sidebar, each a card of its own width (390) with its own screen, scroller and soft edge;
// the document has no vertical bar; the wheel over a panel scrolls that panel alone; the deck scrolls across when the panels do not fit; the
// active panel wears a ring that moves nothing; a panel's second screen sits beside its first with a vertical divider. At 390 there is no Deck:
// the main screen alone, with the bar.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const [dist] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(dist, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
  res.end(fs.readFileSync(f));
}).listen(0);
const port = server.address().port;
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };
const cards = (p) => p.evaluate(() => [...document.querySelectorAll('.bl-scroll-area-horizontal .bl-card')].filter((c) => c.parentElement.closest('.bl-card') === null).map((c) => {
  const r = c.getBoundingClientRect(); const cs = getComputedStyle(c);
  return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), ring: cs.outlineStyle === 'solid' && cs.outlineWidth === '2px', radius: cs.borderTopLeftRadius, name: c.querySelector('.bl-top-toolbar-title-line')?.textContent };
}));

for (const [w, h] of [[1280, 800], [1920, 1080]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.waitForTimeout(1200);
  const tag = `${w}x${h}`;
  const cs = await cards(p);
  check(`${tag}: three panels, each 390 wide, 12 from the window's top and bottom`, cs.length === 3 && cs.every((c) => c.w === 390 && c.top === 12 && c.top + c.h === h - 12), JSON.stringify(cs));
  check(`${tag}: 12 between the panels`, cs.length === 3 && cs[1].left - (cs[0].left + cs[0].w) === 12 && cs[2].left - (cs[1].left + cs[1].w) === 12, JSON.stringify(cs.map((c) => c.left)));
  check(`${tag}: the panels are 24 round`, cs.every((c) => c.radius === '24px'), JSON.stringify(cs.map((c) => c.radius)));
  check(`${tag}: only the first (the active one) wears a ring`, cs.length === 3 && cs[0].ring && !cs[1].ring && !cs[2].ring, JSON.stringify(cs.map((c) => c.ring)));
  check(`${tag}: the document has no bar`, await p.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight && document.scrollingElement.scrollWidth <= innerWidth), '');
  const sidebar = await p.evaluate(() => { const s = [...document.querySelectorAll('.bl-top-toolbar-screen')].find((e) => e.querySelector('.bl-top-toolbar-title-line')?.textContent === 'Nav'); const r = s?.getBoundingClientRect(); return r ? [Math.round(r.left), Math.round(r.width)] : null; });
  check(`${tag}: the sidebar is docked at the window's edge at 260`, sidebar !== null && sidebar[0] === 0 && sidebar[1] === 260, JSON.stringify(sidebar));
  const second = await p.evaluate(() => { const c = [...document.querySelectorAll('.bl-scroll-area-horizontal .bl-card')].find((e) => e.textContent?.includes('Detail row 0')); const d = c?.querySelector('.bl-divider'); const r = d?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), cardH: Math.round(c.getBoundingClientRect().height) } : null; });
  check(`${tag}: a panel's second screen has a vertical divider the panel's height`, second !== null && second.w <= 1 && second.h >= second.cardH - 2, JSON.stringify(second));
  // The wheel over the first panel scrolls it alone.
  await p.mouse.move(cs[0].left + 100, 400); await p.mouse.wheel(0, 500); await p.waitForTimeout(400);
  const scrolled = await p.evaluate(() => [...document.querySelectorAll('.bl-scroll-area-horizontal .bl-card')].filter((c) => c.parentElement.closest('.bl-card') === null).map((c) => Math.max(0, ...[...c.querySelectorAll('.bl-scroll')].map((s) => Math.round(s.scrollTop)))));
  check(`${tag}: the wheel over a panel scrolls that panel alone`, scrolled[0] > 100 && scrolled[1] === 0 && scrolled[2] === 0 && (await p.evaluate(() => scrollY)) === 0, JSON.stringify(scrolled));
  const after = await cards(p);
  check(`${tag}: the card did not move`, after[0].top === 12 && after[0].h === cs[0].h, JSON.stringify(after[0]));
  // A fourth panel: the deck scrolls across when they do not fit.
  await p.getByText('Add panel').first().click(); await p.waitForTimeout(500);
  const deck = await p.evaluate(() => { const s = document.querySelector('.bl-scroll-area-horizontal'); return [s.scrollWidth, s.clientWidth, getComputedStyle(s).overflowX]; });
  check(`${tag}: ${w < 1700 ? 'the deck scrolls across' : 'the deck fits'}`, w < 1700 ? deck[0] > deck[1] && deck[2] === 'auto' : deck[0] <= deck[1] + 160, JSON.stringify(deck));
  const four = await cards(p);
  check(`${tag}: four panels now`, four.length === 4 && four.every((c) => c.w === 390), JSON.stringify(four.map((c) => c.w)));
  check(`${tag}: no page error`, logs.length === 0, logs.join('|'));
  await p.screenshot({ path: `deck-${w}.png` });
}
{
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(`http://localhost:${port}/`); await p.waitForTimeout(1200);
  const state = await p.evaluate(() => ({ cards: [...document.querySelectorAll('.bl-scroll-area-horizontal')].filter((e) => e.getBoundingClientRect().width > 0).length, titles: [...document.querySelectorAll('.bl-top-toolbar-title-line')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.textContent), bar: !![...document.querySelectorAll('*')].find((e) => e.textContent === 'Tab Home' && e.getBoundingClientRect().width > 0) }));
  check('390: no Deck, the main screen alone, with the bar', state.cards === 0 && JSON.stringify(state.titles) === '["Main"]' && state.bar, JSON.stringify(state));
}
await b.close(); server.close();
process.exit(bad ? 1 : 0);
