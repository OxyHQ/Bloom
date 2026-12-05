// bun gfill.mjs [--metrics] : one screen, one chrome, and the panel is a bounded viewport. Every route fills the panel to its bottom edge with no page scroll, shows exactly one top toolbar and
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
for (const [w, h] of [[1280, 800], [390, 844], [390, 700]]) for (const route of ROUTES) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('pageerror', route, e.message.slice(0, 120)));
  await p.addInitScript(() => localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'));
  await p.goto((process.env.BASE ?? 'http://localhost:4317') + route); await p.waitForTimeout(2600);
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
  check(`${tag}: the page is the window's size`, r.page[0] <= r.inner && r.page[1] <= r.page[2], JSON.stringify(r.page));
  if (r.low !== null) check(`${tag}: its bottom toolbar reaches the panel's bottom edge, or the window's (${r.low} of ${r.paneBottom})`, Math.abs(r.low - r.paneBottom) <= 1, `${r.low} vs ${r.paneBottom}`);
  check(`${tag}: at most one top toolbar is drawn (${r.tops})`, r.tops <= 1, String(r.tops));
  check(`${tag}: at most one bottom toolbar is drawn (${r.bottoms})`, r.bottoms <= 1, String(r.bottoms));
  check(`${tag}: one chrome layer, none inside another (${r.layers}, nested ${r.nested})`, r.layers <= 1 && r.nested === 0, JSON.stringify(r));

  // the panel is a bounded viewport: its content scrolls inside it, and the panel, its toolbars and the mask on the box that holds the scroller do not move.
  const doc = await p.evaluate(async () => {
    const pane = document.querySelector('.bl-chat-pane');
    const shown = (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    const edge = () => { const t = [...pane.querySelectorAll('.bl-top-toolbar')].find(shown); const b = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find(shown); const sc = [...pane.querySelectorAll('.bl-scroll, .bl-vlist')].find((s) => s.scrollHeight > s.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(s).overflowY) && s.getBoundingClientRect().height > 100 && !s.closest('.bl-chat-nav')); const vp = sc?.closest('.bl-top-toolbar-viewport, .bl-bottom-toolbar-viewport, .bl-underlaid') ?? sc?.parentElement; const m = vp ? getComputedStyle(vp) : null; const mask = m ? (m.maskImage !== 'none' ? m.maskImage : m.webkitMaskImage) : ''; return { pane: Math.round(pane.getBoundingClientRect().top), top: t ? Math.round(t.getBoundingClientRect().top) : null, bottom: b ? Math.round(b.getBoundingClientRect().bottom) : null, st: sc ? Math.round(sc.scrollTop) : null, max: sc ? Math.round(sc.scrollHeight - sc.clientHeight) : 0, vpTop: vp ? Math.round(vp.getBoundingClientRect().top) : null, soft: t ? t.getAttribute('data-scroll-edge') : null, mask: /rgba\(0, 0, 0, 0\)|transparent/.test(mask ?? ''), sc }; };
    const before = edge(); const sc = before.sc; delete before.sc;
    if (sc) { sc.scrollTop = Math.round(before.max / 2); await new Promise((r) => setTimeout(r, 250)); }
    const mid = edge(); delete mid.sc;
    const nav = document.querySelector('.bl-chat-nav').getBoundingClientRect().top;
    return { scrolls: !!sc, before, mid, nav: Math.round(nav), docH: document.scrollingElement.scrollHeight };
  });
  if (doc.scrolls) {
    check(`${tag}: its content scrolls inside the panel (${doc.mid.st})`, doc.mid.st > 0, JSON.stringify(doc));
    check(`${tag}: the panel's top edge does not move while it scrolls (${doc.before.pane} -> ${doc.mid.pane})`, doc.before.pane === doc.mid.pane, JSON.stringify(doc));
    if (doc.mid.top !== null) check(`${tag}: the toolbar does not move (${doc.before.top} -> ${doc.mid.top})`, doc.before.top === doc.mid.top, JSON.stringify(doc));
    if (doc.mid.bottom !== null) check(`${tag}: the bottom toolbar does not move (${doc.before.bottom} -> ${doc.mid.bottom})`, doc.before.bottom === doc.mid.bottom, JSON.stringify(doc));
    if (doc.mid.soft === 'softToolbar') check(`${tag}: the soft-edge mask is on the box that holds the scroller, whose top does not move (${doc.mid.vpTop})`, doc.mid.mask && doc.before.vpTop === doc.mid.vpTop, JSON.stringify(doc));
  }
  check(`${tag}: the document does not scroll (${doc.docH} of ${h})`, doc.docH <= h, String(doc.docH));
  check(`${tag}: the sidebar does not move (${doc.nav})`, doc.nav === 0, String(doc.nav));
  if (w < 768 && route !== '/nowhere/at/all') {
    const menu = p.locator('.bl-chat-pane .bl-top-toolbar-leading button:not([aria-label="Back"]) >> visible=true').first();
    if (await menu.count()) {
      await menu.click(); await p.waitForTimeout(700);
      const open = await p.evaluate(() => { const pane = document.querySelector('.bl-chat-pane'); const bar = [...pane.querySelectorAll('.bl-screen-bottom-toolbar')].find((b) => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0); return { y0: scrollY, docH: document.scrollingElement.scrollHeight, open: document.querySelector('.bl-chat-shell').getAttribute('data-open'), lock: getComputedStyle(document.documentElement).overflowY, bottom: bar ? Math.round(bar.getBoundingClientRect().bottom) : null, gap: parseFloat(getComputedStyle(document.querySelector('.bl-chat-shell')).getPropertyValue('--bl-chat-pane-gap')) || 0 }; });
      check(`${tag}: with the drawer open the card keeps the window's height (${open.docH} of ${h}) and its bottom toolbar its place`, open.open === 'true' && open.docH <= h && (open.bottom === null || open.bottom === h - open.gap), JSON.stringify(open));
    }
  }
  await ctx.close();
}
if (metrics) console.log(JSON.stringify(rows.filter((x) => x.h === 844 || x.w === 1280)));
await b.close();
if (!metrics) { if (fails.length) { console.log(`${fails.length} failed`); process.exit(1); } console.log('fill: all good'); }
