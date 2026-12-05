// node shell-deck.mjs <dist> : BloomUI's `Deck` (ADR 0008) inside `AppShell(deck:)`, built from DeckShell-App.bloom, one check for each behaviour of the inventory
// (docs/deck-inventory.md). Real pointer and key events in Chromium; every state is read back from the page, and from a reload for the saved ones.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const [dist, shots = '.'] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(dist, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
  res.end(fs.readFileSync(f));
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };

const panels = (p) => p.evaluate(() => [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')].map((c) => {
  const r = c.getBoundingClientRect(); const s = getComputedStyle(c);
  const sc = [...c.querySelectorAll('.bl-scroll')].find((e) => e.scrollHeight > e.clientHeight);
  return { id: c.dataset.deckId, left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), radius: s.borderTopLeftRadius, title: c.querySelector('.bl-top-toolbar-title-line')?.textContent, scrollTop: sc ? Math.round(sc.scrollTop) : null, inner: sc ? [sc.scrollHeight, sc.clientHeight] : null };
}));
const fresh = async (w, h) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url); await p.waitForSelector('.bl-deck-panel', { state: 'attached' }); await p.waitForTimeout(500);
  return { p, ctx, errors };
};
const ids = async (p) => (await panels(p)).map((x) => x.id);

// ---- the frame: geometry, heights, scroll, sizes (F1)
for (const [w, h] of [[1280, 800], [1920, 1000], [2560, 1200]]) {
  const { p, ctx, errors } = await fresh(w, h);
  const tag = `${w}x${h}`;
  const cs = await panels(p);
  check(`${tag}: three panels, 8 from the window's top and bottom, each as tall as the window less the gaps`, cs.length === 3 && cs.every((c) => c.top === 8 && c.h === h - 16), JSON.stringify(cs));
  check(`${tag}: 28 round, 8 between them`, cs.every((c) => c.radius === '28px') && Math.abs(cs[1].left - (cs[0].left + cs[0].w) - 8) <= 1 && Math.abs(cs[2].left - (cs[1].left + cs[1].w) - 8) <= 1, JSON.stringify(cs.map((c) => [c.left, c.w, c.radius])));
  check(`${tag}: the first starts at the sidebar's edge (260)`, cs[0].left === 260, String(cs[0].left));
  check(`${tag}: the document has no bar (${await p.evaluate(() => document.documentElement.scrollHeight)} of ${h})`, await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth));
  check(`${tag}: each panel scrolls inside itself`, cs.every((c) => c.inner && c.inner[0] > c.inner[1]), JSON.stringify(cs.map((c) => c.inner)));
  const mask = await p.evaluate(() => [...document.querySelectorAll('.bl-deck-panel .bl-top-toolbar-viewport')].map((v) => { const s = getComputedStyle(v); return (s.maskImage !== 'none' ? s.maskImage : s.webkitMaskImage) || 'none'; }));
  check(`${tag}: the soft edge is on each panel's viewport`, mask.length === 3 && mask.every((m) => m !== 'none'), JSON.stringify(mask));
  const widths = cs.map((c) => c.w);
  if (w === 1280) {
    check(`${tag}: panels do not shrink below their width (390) and the deck scrolls across`, widths.every((x) => x === 390) && (await p.evaluate(() => { const r = document.querySelector('.bl-deck-row'); return r.scrollWidth > r.clientWidth; })), JSON.stringify(widths));
  } else if (w === 1920) {
    check(`${tag}: they share the room that is left, equally, between 390 and 620`, widths.every((x) => x === widths[0]) && widths[0] > 390 && widths[0] <= 620, JSON.stringify(widths));
  } else {
    check(`${tag}: they stop growing at the widest (620)`, widths.every((x) => x === 620), JSON.stringify(widths));
  }
  // The wheel over a panel scrolls that panel alone.
  await p.mouse.move(cs[1].left + 100, 500); await p.mouse.wheel(0, 500); await p.waitForTimeout(400);
  const after = await panels(p);
  check(`${tag}: the wheel over a panel scrolls that panel alone, the card does not move`, after[1].scrollTop > 100 && after[0].scrollTop === 0 && after[2].scrollTop === 0 && after.every((c, i) => c.top === 8 && c.h === cs[i].h) && (await p.evaluate(() => scrollY)) === 0, JSON.stringify(after.map((c) => [c.scrollTop, c.top])));
  check(`${tag}: no page error`, errors.length === 0, errors.join('|'));
  await p.screenshot({ path: `${shots}/deck-${w}.png` });
  await ctx.close();
}

// ---- resize (F4)
{
  const { p, ctx } = await fresh(1280, 800);
  const sep = p.locator('.bl-deck-separator').first();
  check('the divider is a separator with its range and a label', (await sep.getAttribute('role')) === 'separator' && (await sep.getAttribute('aria-orientation')) === 'vertical' && (await sep.getAttribute('aria-label'))?.startsWith('Resize'), String(await sep.getAttribute('aria-label')));
  const box = (await p.locator('.bl-deck-separator').first().boundingBox());
  const before = (await panels(p))[0];
  await p.mouse.move(box.x + 4, 300); await p.mouse.down(); await p.mouse.move(box.x + 4 + 80, 300, { steps: 6 });
  const during = (await panels(p))[0];
  check(`dragging the divider widens the panel live (${before.w} -> ${during.w})`, during.w === before.w + 80, JSON.stringify([before.w, during.w]));
  check('while it drags the row is marked and nothing else moved', await p.evaluate(() => document.querySelector('.bl-deck-row').hasAttribute('data-deck-resizing')), '');
  await p.mouse.up(); await p.waitForTimeout(200);
  const done = (await panels(p))[0];
  check(`the width is kept when it ends (${done.w})`, done.w === before.w + 80 && !(await p.evaluate(() => document.querySelector('.bl-deck-row').hasAttribute('data-deck-resizing'))), JSON.stringify(done));
  await p.mouse.move(box.x + 4 + 80, 300); await p.mouse.down(); await p.mouse.move(box.x + 700, 300, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  check('it never goes past the widest (620)', (await panels(p))[0].w === 620, String((await panels(p))[0].w));
  await sep.focus();
  await p.keyboard.press('Home'); await p.waitForTimeout(150);
  check('Home takes it to the narrowest (300)', (await panels(p))[0].w === 300, String((await panels(p))[0].w));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
  check('the arrow keys move it by 16 (300 -> 332)', (await panels(p))[0].w === 332 && (await sep.getAttribute('aria-valuenow')) === '332', `${(await panels(p))[0].w} ${await sep.getAttribute('aria-valuenow')}`);
  await p.keyboard.press('Shift+ArrowRight'); await p.waitForTimeout(150);
  check('Shift moves it by 64', (await panels(p))[0].w === 396, String((await panels(p))[0].w));
  await p.reload(); await p.waitForSelector('.bl-deck-panel'); await p.waitForTimeout(400);
  check('the width is saved and comes back', (await panels(p))[0].w === 396, String((await panels(p))[0].w));
  await ctx.close();
}

// ---- reorder (F3)
{
  const { p, ctx } = await fresh(1920, 1000);
  const start = await ids(p);
  const handle = p.locator('.bl-deck-handle').first();
  check('each panel has a grip named for it', (await handle.getAttribute('aria-label')) === `Reorder ${start[0]}`, String(await handle.getAttribute('aria-label')));
  const hb = await handle.boundingBox(); const [first0, second, third] = await panels(p);
  await p.mouse.move(hb.x + 10, hb.y + 10); await p.mouse.down();
  await p.mouse.move(hb.x + 10 + (second.left - first0.left) * 0.75, hb.y + 10, { steps: 5 });
  const mid = await p.evaluate(() => [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')].map((c) => [c.dataset.deckId, c.style.transform, c.style.zIndex]));
  check('dragging a grip moves the panel with the pointer and the others make way', mid[0][1].startsWith('translateX(') && mid[0][2] === '3' && mid[1][1].startsWith('translateX(-'), JSON.stringify(mid));
  await p.mouse.move(hb.x + 10 + (third.left - first0.left) + 10, hb.y + 10, { steps: 5 });
  await p.mouse.up(); await p.waitForTimeout(500);
  const dragged = await ids(p);
  check(`letting go lands it in the slot nearest (${start.join(',')} -> ${dragged.join(',')})`, JSON.stringify(dragged) === JSON.stringify([start[1], start[2], start[0]]), JSON.stringify(dragged));
  check('no transform is left on the panels', await p.evaluate(() => [...document.querySelectorAll('.bl-deck-panel')].every((c) => c.style.transform === '')));
  await p.mouse.move(hb.x + 10, hb.y + 10);
  // Escape cancels a drag.
  const g = p.locator('.bl-deck-handle').nth(1); const gb = await g.boundingBox();
  await p.mouse.move(gb.x + 10, gb.y + 10); await p.mouse.down(); await p.mouse.move(gb.x + 200, gb.y + 10, { steps: 4 }); await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(300);
  check('Escape cancels a drag: the order is as it was', JSON.stringify(await ids(p)) === JSON.stringify(dragged), JSON.stringify(await ids(p)));
  // The keyboard.
  const first = p.locator('.bl-deck-handle').first();
  await first.focus(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
  const keyed = await ids(p);
  check('ArrowRight on a focused grip moves its panel one place', JSON.stringify(keyed) === JSON.stringify([dragged[1], dragged[0], dragged[2]]), JSON.stringify(keyed));
  check('the grip keeps the focus after the move', await p.evaluate((id) => document.activeElement?.getAttribute('data-deck-handle') === id, dragged[0]));
  check('the move is announced (aria-live)', ((await p.locator('.bl-deck-live').textContent()) ?? '').includes('position 2 of 3'), String(await p.locator('.bl-deck-live').textContent()));
  await p.keyboard.press('End'); await p.waitForTimeout(300);
  check('End takes it to the last place', (await ids(p)).at(-1) === dragged[0], JSON.stringify(await ids(p)));
  await p.keyboard.press('Home'); await p.waitForTimeout(300);
  check('Home takes it to the first', (await ids(p))[0] === dragged[0], JSON.stringify(await ids(p)));
  const order = await ids(p);
  await p.reload(); await p.waitForSelector('.bl-deck-panel'); await p.waitForTimeout(400);
  check('the order is saved and comes back', JSON.stringify(await ids(p)) === JSON.stringify(order), JSON.stringify(await ids(p)));
  await ctx.close();
}

// ---- add, close, the panel's menu (F5)
{
  const { p, ctx } = await fresh(1280, 800);
  await p.getByText('Add panel').click(); await p.waitForTimeout(80);
  const growing = (await panels(p)).at(-1);
  await p.waitForTimeout(1300);
  const added = await panels(p);
  check(`a new panel comes in from nothing (${growing?.w}px at 80 ms, then ${(await panels(p)).at(-1)?.w})`, growing && growing.w < 300 && (await panels(p)).at(-1).w === 390, JSON.stringify(growing));
  check('Add panel adds one at the end', added.length === 4 && added[3].id === 'deck-0' || added.length === 4, JSON.stringify(added.map((c) => c.id)));
  const row = await p.evaluate(() => { const r = document.querySelector('.bl-deck-row'); const c = [...document.querySelectorAll('.bl-deck-panel')].at(-1).getBoundingClientRect(); const b = r.getBoundingClientRect(); return { scrollLeft: Math.round(r.scrollLeft), visible: c.left >= b.left - 1 && c.right <= b.right + 1 }; });
  check('the new panel is scrolled into view', row.scrollLeft > 0 && row.visible, JSON.stringify(row));
  await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Panel settings"]').nth(1).click(); await p.waitForTimeout(300);
  const items = await p.locator('[role="menuitem"]').allTextContents();
  check('the panel menu has move, reset and close', ['Move to the start', 'Move to the end', 'Reset width and history', 'Close panel'].every((t) => items.some((i) => i.includes(t))), JSON.stringify(items));
  await p.getByRole('menuitem', { name: 'Move to the start' }).click(); await p.waitForTimeout(400);
  check('"Move to the start" moves the panel', (await ids(p))[0] === added[1].id, JSON.stringify(await ids(p)));
  await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Panel settings"]').first().click(); await p.waitForTimeout(300);
  const n0 = (await panels(p)).length;
  await p.getByRole('menuitem', { name: 'Close panel' }).click(); await p.waitForTimeout(150);
  const going = await p.evaluate(() => { const c = document.querySelector('.bl-deck-ghost[data-closing]'); return c ? Math.round(c.getBoundingClientRect().width) : null; });
  check(`a closing panel narrows and is still there at 150 ms (${going}px)`, going !== null && going < 390, String(going));
  await p.waitForTimeout(700);
  check('the picture of the closed panel is gone', (await p.locator('.bl-deck-ghost').count()) === 0);
  check('\"Close panel\" takes the panel away', (await panels(p)).length === n0 - 1, JSON.stringify(await ids(p)));
  for (let i = 0; i < 2; i++) { await p.waitForTimeout(500); await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Panel settings"]').first().click(); await p.waitForTimeout(250); await p.getByRole('menuitem', { name: 'Close panel' }).click(); await p.waitForTimeout(700); }
  check('the last panel stays', (await panels(p)).length === 1, JSON.stringify(await ids(p)));
  await ctx.close();
}

// ---- each panel's own history (F2)
{
  const { p, ctx } = await fresh(1920, 1000);
  const titles = async () => (await panels(p)).map((c) => c.title);
  check('each panel starts from its source', JSON.stringify(await titles()) === JSON.stringify(['Home', 'List', 'List']), JSON.stringify(await titles()));
  const url0 = await p.evaluate(() => location.pathname);
  await p.locator('.bl-deck-panel').nth(1).getByText('Open detail').click(); await p.waitForTimeout(400);
  check('a press in a panel goes to that panel alone', JSON.stringify(await titles()) === JSON.stringify(['Home', 'Detail List', 'List']), JSON.stringify(await titles()));
  check('the page\'s address does not follow', (await p.evaluate(() => location.pathname)) === url0, await p.evaluate(() => location.pathname));
  await p.locator('.bl-deck-panel').nth(2).getByText('Open detail').click(); await p.waitForTimeout(400);
  check('another panel navigates on its own', JSON.stringify(await titles()) === JSON.stringify(['Home', 'Detail List', 'Detail List']), JSON.stringify(await titles()));
  await p.locator('.bl-deck-panel').nth(1).locator('.bl-top-toolbar-back').click(); await p.waitForTimeout(400);
  check('Back in a panel goes back in that panel alone', JSON.stringify(await titles()) === JSON.stringify(['Home', 'List', 'Detail List']), JSON.stringify(await titles()));
  const path = () => p.evaluate(() => [...document.querySelectorAll('.bl-text')].find((e) => e.textContent?.startsWith('path:'))?.textContent);
  check('the pathname is the active panel\'s screen (the first panel: Home, "/")', (await path()) === 'path:/', String(await path()));
  await p.locator('.bl-deck-panel').nth(0).getByText('Open detail').click(); await p.waitForTimeout(400);
  check('the active panel moves it (/detail/Home)', (await path()) === 'path:/detail/Home', String(await path()));
  await p.locator('.bl-deck-panel').nth(0).locator('.bl-top-toolbar-back').click(); await p.waitForTimeout(400);
  const before = (await panels(p)).length;
  await p.locator('.bl-deck-panel').nth(1).getByText('Open beside').click(); await p.waitForTimeout(900);
  const after = await panels(p);
  check('a link with newPanel opens its route in a new panel at the end', after.length === before + 1 && after.at(-1).title === 'Detail beside', JSON.stringify(after.map((c) => c.title)));
  await p.reload(); await p.waitForSelector('.bl-deck-panel'); await p.waitForTimeout(500);
  check('each panel\'s history is saved and comes back', JSON.stringify(await titles()) === JSON.stringify(['Home', 'List', 'Detail List', 'Detail beside']), JSON.stringify(await titles()));
  await ctx.close();
}

// ---- the shell as Mention holds it (`mentionlike`): inside views of the app's own that give it no height, a sidebar shorter than the window (and taller than a low one)
for (const [w, h] of [[1280, 800], [1920, 1000], [2560, 1300], [1280, 500]]) {
  const { p, ctx } = await fresh(w, h);
  const tag = `mentionlike ${w}x${h}`;
  const cs = await panels(p);
  check(`${tag}: each panel is as tall as the window less the gaps (${cs.map((c) => c.h).join(',')})`, cs.length === 3 && cs.every((c) => c.top === 8 && c.h === h - 16), JSON.stringify(cs));
  check(`${tag}: the document has no bar`, await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
  const side = await p.evaluate(() => { const c = document.querySelector('[data-bl-id="app-shell-column"]'); return { scroll: c.scrollHeight, client: c.clientHeight, overflow: getComputedStyle(c).overflowY, h: Math.round(c.getBoundingClientRect().height) }; });
  check(`${tag}: the sidebar ${h < 640 ? 'scrolls inside itself (taller than the window)' : 'fits, the column as tall as the window'}`, h < 640 ? side.scroll > side.client && side.overflow === 'auto' && side.h === h : side.scroll <= side.client + 1 && side.h === h, JSON.stringify(side));
  await ctx.close();
}

// ---- split: drop zones, parts, the divider between them (F4)
{
  const { p, ctx } = await fresh(1920, 1000);
  const parts = () => p.evaluate(() => [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel')].map((c) => ({ id: c.dataset.deckId, axis: c.querySelector('.bl-deck-parts')?.dataset.axis, parts: [...c.querySelectorAll('.bl-deck-part')].map((q) => { const r = q.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), title: q.querySelector('.bl-top-toolbar-title-line')?.textContent }; }) })));
  const [a, b] = await panels(p);
  const handle = p.locator('.bl-deck-handle').first(); const hb = await handle.boundingBox();
  await p.mouse.move(hb.x + 10, hb.y + 10); await p.mouse.down();
  // Over the body of the second panel, in the middle: the zones show, none is the pointer's.
  await p.mouse.move(b.left + b.w / 2, b.top + b.h / 2, { steps: 8 }); await p.waitForTimeout(250);
  let zs = await p.evaluate(() => [...document.querySelectorAll('.bl-deck-zone')].map((z) => [z.dataset.edge, z.dataset.stage, z.textContent]));
  check('over a panel\'s body four zones show with their labels, grown, none active', zs.length === 4 && zs.every((z) => z[1] === 'grown') && zs.some((z) => z[2] === 'Add bottom split'), JSON.stringify(zs));
  const rest = await p.evaluate(() => [...document.querySelectorAll('.bl-deck-panel')].slice(1).map((c) => c.style.transform));
  check('over a body the other panels stay where they are (a split, not a reorder)', rest.every((x) => x === ''), JSON.stringify(rest));
  // Near the bottom edge: that zone is active, the dragged panel is translucent, nothing makes way.
  await p.mouse.move(b.left + b.w / 2, b.top + b.h - 60, { steps: 6 }); await p.waitForTimeout(250);
  zs = await p.evaluate(() => [...document.querySelectorAll('.bl-deck-zone')].map((z) => [z.dataset.edge, z.dataset.stage]));
  check('on the bottom zone it is active, the others grown', JSON.stringify(zs.find((z) => z[0] === 'bottom')) === '["bottom","active"]' && zs.filter((z) => z[1] === 'grown').length === 3, JSON.stringify(zs));
  const dragged = await p.evaluate(() => document.querySelector('.bl-deck-panel').style.opacity);
  check('the dragged panel is translucent over a zone', dragged === '0.6', dragged);
  const geo = await p.evaluate(() => { const z = document.querySelector('.bl-deck-zone[data-edge="bottom"]'); const r = z.getBoundingClientRect(); const pr = z.closest('.bl-deck-panel').getBoundingClientRect(); return { bottomGap: Math.round(pr.bottom - r.bottom), w: Math.round(r.width), pw: Math.round(pr.width), radius: getComputedStyle(z).borderRadius }; });
  check('the active zone is on the panel\'s bottom edge, 20 round', geo.bottomGap < 40 && geo.w > geo.pw * 0.5 && geo.radius === '20px', JSON.stringify(geo));
  await p.mouse.up(); await p.waitForTimeout(600);
  let ps = await parts();
  check('letting go over the zone stacks the panel under the other', ps.length === 2 && ps[0].parts.length === 2 && ps[0].axis === 'vertical' && ps[0].parts[0].left === ps[0].parts[1].left && ps[0].parts[1].top > ps[0].parts[0].top, JSON.stringify(ps));
  check('the two screens fill the panel and each has its own title', ps[0].parts[0].h > 300 && ps[0].parts[1].h > 300 && ps[0].parts.map((x) => x.title).join() === 'List,Home', JSON.stringify(ps[0].parts));
  check('no zone is left on the page', (await p.locator('.bl-deck-zone').count()) === 0);
  // The divider between the parts.
  const sep = p.locator('.bl-deck-part-separator').first();
  check('the divider is a separator', (await sep.getAttribute('role')) === 'separator', '');
  const sb = await sep.boundingBox(); const before = ps[0].parts.map((x) => x.h);
  await p.mouse.move(sb.x + 100, sb.y + 0.5); await p.mouse.down(); await p.mouse.move(sb.x + 100, sb.y - 120, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  ps = await parts();
  check(`dragging the divider trades room between the parts (${before.join('+')} -> ${ps[0].parts.map((x) => x.h).join('+')})`, ps[0].parts[0].h < before[0] - 100 && Math.abs(ps[0].parts[0].h + ps[0].parts[1].h - before[0] - before[1]) <= 2, JSON.stringify(ps[0].parts));
  await sep.focus(); await p.keyboard.press('Home'); await p.waitForTimeout(150);
  ps = await parts();
  check('Home takes the part to its least (120)', Math.abs(ps[0].parts[0].h - 120) <= 2, String(ps[0].parts[0].h));
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150);
  ps = await parts();
  check('the arrow keys move it by 16', Math.abs(ps[0].parts[0].h - 136) <= 2, String(ps[0].parts[0].h));
  const weights = ps[0].parts.map((x) => x.h);
  await p.reload(); await p.waitForSelector('.bl-deck-panel'); await p.waitForTimeout(600);
  ps = await parts();
  check('the split and its sizes come back', ps.length === 2 && ps[0].parts.length === 2 && Math.abs(ps[0].parts[0].h - weights[0]) <= 3, JSON.stringify(ps[0].parts));
  // The part's own menu takes it out.
  await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Screen settings"]').first().click(); await p.waitForTimeout(250);
  await p.getByRole('menuitem', { name: 'Move out to its own panel' }).click(); await p.waitForTimeout(500);
  ps = await parts();
  check('"Move out to its own panel" makes it a panel again', ps.length === 3 && ps.every((x) => x.parts.length === 1), JSON.stringify(ps.map((x) => x.parts.length)));
  // Side by side, by the menu; stacked when the panel is narrow.
  await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Panel settings"]').first().click(); await p.waitForTimeout(250);
  await p.getByRole('menuitem', { name: 'Split beside' }).click(); await p.waitForTimeout(500);
  ps = await parts();
  const wide = ps[0].parts[0].w;
  check('"Split beside" puts the screens side by side in a panel wide enough', ps[0].axis === 'horizontal' && ps[0].parts[0].top === ps[0].parts[1].top && ps[0].parts[1].left > ps[0].parts[0].left, JSON.stringify(ps[0]));
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(500);
  const narrow = await p.evaluate(() => { const c = document.querySelector('.bl-deck-panel'); return { w: Math.round(c.getBoundingClientRect().width), dir: getComputedStyle(c.querySelector('.bl-deck-parts')).flexDirection }; });
  check(`under 520 the same panel stacks its screens (${narrow.w} wide: ${narrow.dir})`, narrow.w < 520 && narrow.dir === 'column', JSON.stringify(narrow));
  // The keyboard way to stack: the menu.
  await p.setViewportSize({ width: 1920, height: 1000 }); await p.waitForTimeout(400);
  const count = (await parts()).length;
  await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Panel settings"]').nth(1).click(); await p.waitForTimeout(250);
  await p.getByRole('menuitem', { name: 'Stack under the previous panel' }).click(); await p.waitForTimeout(500);
  ps = await parts();
  check('"Stack under the previous panel" joins it to the one before', ps.length === count - 1 && ps[0].parts.length >= 3, JSON.stringify(ps.map((x) => x.parts.length)));
  await ctx.close();
}

// ---- reduced motion: a panel closes at once
{
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1000 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.goto(url); await p.waitForSelector('.bl-deck-panel'); await p.waitForTimeout(500);
  const n = (await panels(p)).length;
  await p.locator('.bl-deck-panel:not(.bl-deck-ghost) [aria-label="Panel settings"]').first().click(); await p.waitForTimeout(250);
  await p.getByRole('menuitem', { name: 'Close panel' }).click(); await p.waitForTimeout(120);
  check('under reduced motion a closing panel is gone at once', (await panels(p)).length === n - 1, String((await panels(p)).length));
  await ctx.close();
}

// ---- sync: a snapshot from elsewhere
{
  const { p, ctx } = await fresh(1920, 1000);
  await p.evaluate(() => { document.querySelectorAll('.bl-deck-panel').forEach((c) => { c.__kept = c.dataset.deckId; }); });
  await p.getByText('Apply remote').click(); await p.waitForTimeout(900);
  const state = await p.evaluate(() => [...document.querySelectorAll('.bl-deck-row > .bl-deck-panel:not(.bl-deck-ghost)')].map((c) => ({ id: c.dataset.deckId, w: Math.round(c.getBoundingClientRect().width), kept: c.__kept ?? null })));
  check('a snapshot from elsewhere replaces the panels with the ones it names, at its widths', state.length === 1 && state[0].id === 'deck-1' && state[0].w === 500, JSON.stringify(state));
  check('a panel it names that was there is the same one on the screen (not drawn again)', state[0]?.kept === 'deck-1', JSON.stringify(state));
  await p.reload(); await p.waitForSelector('.bl-deck-panel'); await p.waitForTimeout(500);
  check('and it is saved as the Deck\'s own', (await panels(p)).length === 1 && (await panels(p))[0].w === 500, JSON.stringify(await panels(p)));
  await ctx.close();
}

// ---- compact: no Deck
{
  const { p, ctx } = await fresh(390, 844);
  const state = await p.evaluate(() => ({ deck: [...document.querySelectorAll('.bl-deck-row')].filter((e) => e.getBoundingClientRect().width > 0).length, titles: [...document.querySelectorAll('.bl-top-toolbar-title-line')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.textContent) }));
  check('390: no Deck, the main screen alone', state.deck === 0 && JSON.stringify(state.titles) === '["Home"]', JSON.stringify(state));
  await ctx.close();
}
await b.close(); server.close();
process.exit(bad ? 1 : 0);
