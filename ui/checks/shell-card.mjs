// node shell-card.mjs <dist> : AppShell(presentation: .framed) in the document: each panel is a CARD (24 round, the page's fill, 12 from the window's edge),
// its frame is pinned behind the content (sticky `::before` of the window's height): it does not move while the page scrolls, and the sidebar is outside the cards.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const dist = process.argv[2];
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};
const server = http
  .createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(dist, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  })
  .listen(0);
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
for (const [w, h] of [
  [1280, 800],
  [1024, 768],
  [390, 844],
]) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'light' })
  ).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1000);
  const tag = `${w}x${h}`;
  const info = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.bl-card-panel')]
        .filter((c) => c.getBoundingClientRect().width > 0)
        .map((c) => {
          const r = c.getBoundingClientRect();
          const s = getComputedStyle(c);
          const b4 = getComputedStyle(c, '::before');
          return {
            left: Math.round(r.left),
            right: Math.round(r.right),
            top: Math.round(r.top),
            w: Math.round(r.width),
            radius: s.borderRadius,
            marginTop: s.marginTop,
            pinned: c.classList.contains('bl-card-pinned'),
            pos: b4.position,
            stickyTop: b4.top,
            fh: b4.height,
            fr: b4.borderRadius,
            fill: b4.backgroundColor,
            z: b4.zIndex,
          };
        }),
    );
  const cards = await info();
  check(
    `${tag}: one card (main); the context column is on the page's own fill, no card (${cards.length})`,
    cards.length === 1,
    JSON.stringify(cards),
  );
  if (w >= 1024) {
    const ctx = await p.evaluate(() => {
      const e = [...document.querySelectorAll('.bl-text')].find((n) => n.textContent === 'Ctx one');
      return e && e.getBoundingClientRect().width > 0
        ? { card: !!e.closest('.bl-card-panel') }
        : null;
    });
    check(
      `${tag}: the context column is drawn and is no card`,
      ctx !== null && ctx.card === false,
      JSON.stringify(ctx),
    );
  }
  const main = cards[0];
  check(
    `${tag}: the card is 24 round, 12 from the edge (radius ${main.radius}, margin ${main.marginTop})`,
    main.radius === '24px' && main.marginTop === '12px',
    JSON.stringify(main),
  );
  check(
    `${tag}: its frame is a sticky layer ${h - 24}px high at 12 behind the content (${main.pos} ${main.stickyTop} ${main.fh} z ${main.z})`,
    main.pos === 'sticky' &&
      main.stickyTop === '12px' &&
      main.fh === `${h - 24}px` &&
      main.fr === '24px' &&
      main.z === '-1',
    JSON.stringify(main),
  );
  const shot = async (x, y) => {
    // the pixel as r,g,b: a 1x1 PNG, its one scanline inflated
    const png = await p.screenshot({ clip: { x, y, width: 1, height: 1 } });
    let at = 8;
    const idat = [];
    let channels = 3;
    while (at < png.length) {
      const len = png.readUInt32BE(at);
      const type = png.toString('ascii', at + 4, at + 8);
      if (type === 'IHDR') channels = png[at + 17] === 6 ? 4 : 3;
      if (type === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + len));
      at += 12 + len;
    }
    const raw = (await import('node:zlib')).inflateSync(Buffer.concat(idat));
    return `${raw[1]},${raw[2]},${raw[3]}`;
  };
  const mid = Math.round(main.left + main.w * 0.8);
  const sample = async () =>
    w >= 1024
      ? {
          gapTop: await shot(mid, 5),
          top: await shot(mid, 18),
          bottom: await shot(mid, h - 18),
          gapBottom: await shot(mid, h - 5),
        }
      : {
          gapTop: await shot(mid, 5),
          top: await shot(mid, 18),
          bottom: await shot(mid, 18),
          gapBottom: await shot(mid, 5),
        };
  const s0 = await sample();
  check(
    `${tag}: the frame is the panel's fill inside the gap and the page's outside it`,
    s0.top === s0.bottom && s0.gapTop === s0.gapBottom && s0.top !== s0.gapTop,
    JSON.stringify(s0) + ' x=' + mid,
  );
  await p.mouse.move(w / 2, h / 2);
  await p.mouse.wheel(0, 700);
  await p.waitForTimeout(500);
  const y = await p.evaluate(() => scrollY);
  const s1 = await sample();
  check(
    `${tag}: after scrolling ${y}px the frame has not moved`,
    y > 300 && JSON.stringify(s0) === JSON.stringify(s1),
    `scrollY ${y}`,
  );
  // The content scrolled past the frame is clipped by the card's curve: the corner pixels (3px inside the card's rect) are the page's, not a row's.
  const left = main.left;
  const right = main.right;
  const bg = await shot(2, 2);
  const corners = [
    ['top-left', left + 3, 12 + 3],
    ['top-right', right - 4, 12 + 3],
    ['bottom-left', left + 3, h - 12 - 4],
    ['bottom-right', right - 4, h - 12 - 4],
  ];
  if (w >= 1024)
    for (const [name, x, yy] of corners)
      check(
        `${tag}: scrolled, the ${name} corner (${x},${yy}) is clipped by the curve (page's colour, not the content)`,
        (await shot(x, yy)) === bg,
        `${await shot(x, yy)} vs ${bg}`,
      );
  const inner = await shot(Math.round(left + main.w / 2), Math.round(h / 2));
  check(
    `${tag}: and the content is drawn inside the card (${inner} is not the page's ${bg})`,
    inner !== bg,
  );
  const after = await info();
  check(
    `${tag}: the card moves with the page (top ${main.top} -> ${after[0].top}) and its frame does not`,
    after[0].top < main.top,
  );
  const nav = await p.evaluate(() => {
    const e = [...document.querySelectorAll('.bl-text')].find((n) => n.textContent === 'Nav one');
    return e && e.closest('.bl-card-panel')
      ? 'inside a card'
      : e && e.getBoundingClientRect().width > 0
        ? 'outside'
        : 'none';
  });
  check(
    `${tag}: the sidebar is ${w >= 1024 ? 'outside the cards' : 'not drawn'} (${nav})`,
    w >= 1024 ? nav === 'outside' : nav === 'none',
  );
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
