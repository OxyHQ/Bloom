// bun gfill.mjs [--metrics] : one screen, one chrome, and the document scrolls. Every route fills the panel to its bottom edge with no page scroll, shows exactly one top toolbar and
// at most one bottom toolbar, and has no nested chrome layer (a top-toolbar screen inside another); at 1280x800, 390x844 and 390x700, the drawer open too.
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const metrics = process.argv.includes('--metrics');
const ROUTES = ['/', '/@pepe', '/@mira', '/@pepe/details', '/c/preview-alia', '/c/preview-group', '/@zzz', '/gemies', '/agents/p2', '/notifications', '/settings', '/settings/general', '/nowhere/at/all'];
const b = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--hide-scrollbars'] });
const fails = [];
const check = (name, ok, detail = '') => { if (!metrics) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`); if (!ok) fails.push(name); };
const rows = [];
for (const [w, h] of [[1280, 800], [390, 844], [390, 700], [390, 480], [1280, 480]]) for (const route of ROUTES) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('pageerror', route, e.message.slice(0, 120)));
  await p.addInitScript(() => localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'));
  await p.goto('http://localhost:4317' + route); await p.waitForTimeout(2600);
  const r = await p.evaluate(() => {
    const pane = document.querySelector('.bl-chat-pane'); const pr = pane.getBoundingClientRect();
    const shown = (e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return c.display !== 'none' && r.width > 0 && r.height > 0 && !e.hasAttribute('data-empty'); };
    const tops = [...pane.querySelectorAll('.bl-top-toolbar')].filter(shown);
    const bottoms = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].filter(shown);
    const layers = [...pane.querySelectorAll('.bl-top-toolbar-screen')].filter((e) => getComputedStyle(e).display !== 'contents');
    const nested = layers.filter((e) => e.parentElement.closest('.bl-top-toolbar-screen') && [...(function* () { for (let a = e.parentElement; a && a !== pane; a = a.parentElement) if (a.classList.contains('bl-top-toolbar-screen') && getComputedStyle(a).display !== 'contents') yield a; })()].length > 0);
    // what fills: the lowest bottom toolbar, else the scroller's bottom
    const bar = bottoms.length ? bottoms[bottoms.length - 1] : null;
    const low = bar ? bar.getBoundingClientRect().bottom : null;
    return { inner: innerHeight, page: [document.documentElement.scrollHeight, document.documentElement.scrollWidth, innerWidth, Math.round(scrollY + pr.bottom + (parseFloat(getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue('--bl-chat-pane-gap')) || 0) * (matchMedia('(min-width: 768px)').matches ? 1 : 0))], paneBottom: Math.round(Math.min(pr.bottom, innerHeight)), low: low === null ? null : Math.round(low), tops: tops.length, bottoms: bottoms.length, layers: layers.length, nested: nested.length, nodes: pane.querySelectorAll('*').length };
  });
  rows.push({ w, h, route, nodes: r.nodes, layers: r.layers, tops: r.tops });
  const tag = `${w}x${h} ${route}`;
  check(`${tag}: the page is as high as the panel and not wider than the window`, r.page[0] <= Math.max(r.inner, r.page[3]) + 1 && r.page[1] <= r.page[2], JSON.stringify(r.page));
  if (r.low !== null) check(`${tag}: its bottom toolbar reaches the panel's bottom edge, or the window's (${r.low} of ${r.paneBottom})`, Math.abs(r.low - r.paneBottom) <= 1, `${r.low} vs ${r.paneBottom}`);
  check(`${tag}: at most one top toolbar is drawn (${r.tops})`, r.tops <= 1, String(r.tops));
  check(`${tag}: at most one bottom toolbar is drawn (${r.bottoms})`, r.bottoms <= 1, String(r.bottoms));
  check(`${tag}: one chrome layer, none inside another (${r.layers}, nested ${r.nested})`, r.layers <= 1 && r.nested === 0, JSON.stringify(r));

  // the document scrolls: it is as high as the panel (no page scroll when the panel fits), the panel grows past the window when its content does,
  // the toolbar and the bottom toolbar stay on the window's edges as the document scrolls, and the sidebar stays.
  const doc = await p.evaluate(async () => {
    const d = document.scrollingElement; const pane = document.querySelector('.bl-chat-pane');
    const shown = (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    const edge = () => { const t = [...pane.querySelectorAll('.bl-top-toolbar')].find(shown); const b = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find(shown); return { top: t ? Math.round(t.getBoundingClientRect().top) : null, bottom: b ? Math.round(b.getBoundingClientRect().bottom) : null }; };
    const gap = parseFloat(getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue('--bl-chat-pane-gap')) || 0;
    const before = edge(); const scrollable = d.scrollHeight > innerHeight + 1;
    const mid = Math.round((d.scrollHeight - innerHeight) / 2);
    scrollTo(0, mid); await new Promise((r) => setTimeout(r, 250)); const tabEl = [...document.querySelectorAll('.bl-chat-pane .bl-bottom-tab')].find((t) => t.getBoundingClientRect().height > 0); const inMid = { y: Math.round(scrollY), tab: tabEl ? [Math.round(tabEl.getBoundingClientRect().top), Math.round(tabEl.getBoundingClientRect().bottom)] : null, ...edge(), nav: Math.round(document.querySelector('.bl-chat-nav').getBoundingClientRect().top) };
    scrollTo(0, 0);
    const innerScrollers = [...pane.querySelectorAll('.bl-scroll, .bl-vlist')].filter((s) => /auto|scroll/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1 && s.getBoundingClientRect().height > 100 && !s.closest('.bl-chat-nav')).length;
    return { scrollable, before, inMid, gap, innerScrollers, bar: document.scrollingElement === document.documentElement && !/hidden|clip/.test(getComputedStyle(document.documentElement).overflowY) && !/hidden|clip/.test(getComputedStyle(document.body).overflowY) ? 1 : 0 };
  });
  if (doc.scrollable) {
    check(`${tag}: the document scrolls (scrollY ${doc.inMid.y})`, doc.inMid.y > 0, JSON.stringify(doc));
    if (doc.inMid.top !== null) check(`${tag}: the toolbar stays at the window's top while it scrolls (${doc.inMid.top})`, doc.inMid.top === 0, JSON.stringify(doc.inMid));
    if (doc.inMid.bottom !== null) check(`${tag}: the bottom toolbar stays at the window's bottom while it scrolls (${doc.inMid.bottom} of ${h})`, doc.inMid.bottom === h, JSON.stringify(doc.inMid));
    if (doc.inMid.tab) check(`${tag}: the tab bar stays at the window's bottom while it scrolls (${doc.inMid.tab})`, doc.inMid.tab[1] <= h && doc.inMid.tab[0] >= h - 140, JSON.stringify(doc.inMid));
    check(`${tag}: the sidebar stays at the window's top (${doc.inMid.nav})`, doc.inMid.nav === 0, JSON.stringify(doc.inMid));
    if (w >= 768) check(`${tag}: the page's own scrollbar scrolls the panel (html is the scroller)`, doc.bar === 1, String(doc.bar));
  }
  check(`${tag}: no scroller inside the panel (the document is the scroller)`, doc.innerScrollers === 0, String(doc.innerScrollers));

  if (w < 768 && route !== '/nowhere/at/all') {
    const menu = p.locator('.bl-chat-pane .bl-top-toolbar-leading button:not([aria-label="Back"]) >> visible=true').first();
    if (await menu.count()) {
      await menu.click(); await p.waitForTimeout(700);
      const open = await p.evaluate(() => { const pane = document.querySelector('.bl-chat-pane'); const bar = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find((b) => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0); return { y0: scrollY, docH: document.scrollingElement.scrollHeight, open: document.querySelector('.bl-chat-shell').getAttribute('data-open'), lock: getComputedStyle(document.documentElement).overflowY, bottom: bar ? Math.round(bar.getBoundingClientRect().bottom) : null, gap: parseFloat(getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue('--bl-chat-pane-gap')) || 0 }; });
      await p.mouse.move(w - 20, h / 2); await p.mouse.wheel(0, 300); await p.waitForTimeout(250);
      const after = await p.evaluate(() => scrollY);
      check(`${tag}: with the drawer open the page does not scroll (html ${open.lock}, wheel ${open.y0} -> ${after})`, open.open === 'true' && open.lock === 'hidden' && after === open.y0, JSON.stringify(open));
      if (open.bottom !== null) check(`${tag}: with the drawer open the bottom toolbar is at the window's bottom, or the card's when the page is short (${open.bottom} of ${h})`, open.bottom === (open.docH <= h ? h - open.gap : h), JSON.stringify(open));
    }
  }
  await ctx.close();
}
if (metrics) console.log(JSON.stringify(rows.filter((x) => x.h === 844 || x.w === 1280)));
await b.close();
if (!metrics) { if (fails.length) { console.log(`${fails.length} failed`); process.exit(1); } console.log('fill: all good'); }
