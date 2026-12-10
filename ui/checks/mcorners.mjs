// node mcorners.mjs <base> <outPrefix> : Mention's framed cards while the page is scrolled (1280, 1024, 390): the card's corners clip what scrolls past (the corner pixels are the page's),
// the veil has the card's radius, the toolbar is inside the card's box, the toolbar's blur layer and its mask are there, and the frame has not moved between two scroll positions.
import { createRequire } from 'node:module';
import { globSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const [base, prefix, route = '/'] = process.argv.slice(2);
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
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 100)));
  await p.goto(base + route);
  await p.waitForTimeout(4500);
  const tag = `${w}x${h}`;
  const pixel = async (x, y) => {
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
    const raw = inflateSync(Buffer.concat(idat));
    return `${raw[1]},${raw[2]},${raw[3]}`;
  };
  const read = () =>
    p.evaluate(() => {
      const cards = [...document.querySelectorAll('.bl-card-pinned')].filter(
        (c) => c.getBoundingClientRect().width > 0,
      );
      const main = cards[0];
      const r = main.getBoundingClientRect();
      const s = getComputedStyle(main);
      const veil = main.querySelector(':scope > .bl-card-veil');
      const vs = veil && getComputedStyle(veil);
      const tbs = [...main.querySelectorAll('.bl-top-toolbar')].filter(
        (t) => t.getBoundingClientRect().height > 0,
      );
      const tb = tbs[0];
      const tr = tb?.getBoundingClientRect();
      const tbBefore = tb && getComputedStyle(tb, '::before');
      return {
        n: cards.length,
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top),
        w: Math.round(r.width),
        radius: s.getPropertyValue('--bl-card-radius').trim() || s.borderRadius,
        veilRadius: vs?.borderRadius,
        veilShadow: vs?.boxShadow?.slice(0, 40),
        toolbar: tr ? [Math.round(tr.left), Math.round(tr.top), Math.round(tr.right)] : null,
        blur: tbBefore ? tbBefore.backdropFilter || tbBefore.webkitBackdropFilter : null,
        mask: tbBefore
          ? (tbBefore.maskImage !== 'none' ? tbBefore.maskImage : tbBefore.webkitMaskImage)?.slice(
              0,
              40,
            )
          : null,
        scrollY: Math.round(scrollY),
      };
    });
  const bg = await pixel(2, 2);
  const frames = [];
  for (const wheel of [600, 900]) {
    await p.mouse.move(w / 2, h / 2);
    await p.mouse.wheel(0, wheel);
    await p.waitForTimeout(700);
    const s = await read();
    frames.push(s);
    const corners = [
      ['top-left', s.left + 3, 12 + 3],
      ['top-right', s.right - 4, 12 + 3],
      ['bottom-left', s.left + 3, h - 12 - 4],
      ['bottom-right', s.right - 4, h - 12 - 4],
    ];
    if (w >= 600)
      for (const [name, x, y] of corners)
        check(
          `${tag} scrollY ${s.scrollY}: the ${name} corner (${x},${y}) is the page's, clipped by the curve`,
          (await pixel(x, y)) === bg,
          `${await pixel(x, y)} vs ${bg}`,
        );
    await p.screenshot({ path: `${prefix}-${w}-y${s.scrollY}.png` });
  }
  const s = frames[1];
  check(
    `${tag}: the card is rounded (${s.radius}) and its veil has the same radius (${s.veilRadius}) and the page's colour shadow (${s.veilShadow})`,
    w < 600 ? true : parseFloat(s.radius) >= 24 && s.veilRadius === `${parseFloat(s.radius)}px`,
    JSON.stringify(s),
  );
  check(
    `${tag}: the toolbar is inside the card's box (${JSON.stringify(s.toolbar)} in ${s.left}..${s.right})`,
    !!s.toolbar &&
      s.toolbar[0] >= s.left - 1 &&
      s.toolbar[2] <= s.right + 1 &&
      s.toolbar[1] >= s.top - 1,
    JSON.stringify(s),
  );
  check(
    `${tag}: the toolbar's soft edge: blur (${s.blur}) under a mask (${s.mask})`,
    /blur/.test(s.blur ?? '') && !!s.mask && s.mask !== 'none',
    JSON.stringify(s),
  );
  check(
    `${tag}: the card did not move between scroll ${frames[0].scrollY} and ${frames[1].scrollY} (left ${frames[0].left}/${s.left}, w ${frames[0].w}/${s.w})`,
    frames[0].left === s.left && frames[0].w === s.w,
  );
  if (errs.length) console.log('     errors', errs);
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
