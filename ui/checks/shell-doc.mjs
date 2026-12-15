// node shell-doc.mjs <dist> : a one-main-panel AppShell (with a sidebar and a context panel) is document flow: the page scrolls
// (the wheel anywhere), the side columns are sticky (their top stays put), the compact bottom bar is sticky at the window's foot.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
// BLOOM_CHECK_REQUIRE: a package.json beside a `playwright-core` (the CI job installs one); BLOOM_CHECK_CHROME: a browser executable (none: Playwright's own).
const require = createRequire(
  process.env.BLOOM_CHECK_REQUIRE ?? '/Users/nate/Developer/OxyHQ/Gemies/package.json',
);
const { chromium } = require('playwright-core');
const exe =
  process.env.BLOOM_CHECK_CHROME ??
  globSync(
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
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1000);
  const tag = `${w}x${h}`;
  const where = (t) =>
    p.evaluate((t) => {
      const e = [...document.querySelectorAll('.bl-text')].find((n) => n.textContent === t);
      const r = e?.getBoundingClientRect();
      return r && r.width > 0
        ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left) }
        : null;
    }, t);
  const page = () => p.evaluate(() => ({ y: scrollY, h: document.scrollingElement.scrollHeight }));
  const s0 = await page();
  const nav0 = await where('Nav one');
  const ctx0 = await where('Ctx one');
  const bar0 = await where('Tab Home');
  check(`${tag}: the document is taller than the window (${s0.h})`, s0.h > h, JSON.stringify(s0));
  for (const x of [w / 2, w < 600 ? w / 2 : 10]) {
    await p.mouse.move(x, h / 2);
    const before = (await page()).y;
    await p.mouse.wheel(0, 300);
    await p.waitForTimeout(350);
    check(
      `${tag}: the wheel at x=${x} scrolls the page (${before} -> ${(await page()).y})`,
      (await page()).y > before,
    );
  }
  const foot = await where('Sign in footer');
  check(
    `${tag}: the footer is held at the foot of the window while the page scrolls (${foot?.bottom} of ${h})`,
    foot !== null && foot.bottom <= h && foot.bottom >= h - 90,
    JSON.stringify(foot),
  );
  // At the end of the page the footer is still at the foot, and the last row ends above it by the original's 16 of clearance (the footer is in the flow of the panel, so it reserves its own room).
  await p.mouse.wheel(0, 100000);
  await p.waitForTimeout(400);
  const last = await where('Row 79');
  const foot2 = await where('Sign in footer');
  check(
    `${tag}: at the end of the page the last row is 16 above the footer (${last?.bottom} <= ${foot2?.top} - 16)`,
    last !== null && foot2 !== null && last.bottom <= foot2.top - 16 && foot2.bottom <= h,
    JSON.stringify({ last, foot2 }),
  );
  const nav1 = await where('Nav one');
  const ctx1 = await where('Ctx one');
  const bar1 = await where('Tab Home');
  if (w >= 1024) {
    check(
      `${tag}: the sidebar is a sticky column (top ${nav0?.top} -> ${nav1?.top})`,
      nav0 && nav1 && nav0.top === nav1.top,
    );
    // The context panel is taller than the window: the column is lifted to show its foot, and its sticky head is held where it was drawn in the first frame, at the
    // panels' top inset (the gutter, `--bl-panel-gap`), level with the main panel's top: never at the window's top, in the gutter (Mention's rail search rose 8 over it).
    const zone = await p.evaluate(() => {
      const frame = document.querySelector('[data-bl-id="app-shell-context-frame"]');
      if (!frame) return null;
      const veil = getComputedStyle(frame, '::before');
      return {
        gap: parseFloat(getComputedStyle(frame).getPropertyValue('--bl-panel-gap')),
        veil: { position: veil.position, top: veil.top, height: parseFloat(veil.height) },
        rowGone: [...document.querySelectorAll('.bl-text')].some(
          (n) => /^Ctx row /.test(n.textContent) && n.getBoundingClientRect().bottom < 0,
        ),
      };
    });
    check(
      `${tag}: the context panel's head stays at the panels' top inset (first frame ${ctx0?.top}, scrolled ${ctx1?.top}, gap ${zone?.gap})`,
      zone && ctx0 && ctx1 && ctx0.top === zone.gap && ctx1.top === zone.gap,
      JSON.stringify({ ctx0, ctx1, zone }),
    );
    check(
      `${tag}: the rows scroll under the head and the gutter above it is veiled (${JSON.stringify(zone?.veil)})`,
      zone &&
        zone.rowGone &&
        zone.veil.position === 'sticky' &&
        zone.veil.top === '0px' &&
        zone.veil.height === zone.gap,
      JSON.stringify(zone),
    );
    check(`${tag}: no bottom bar`, bar1 === null);
    await p.click('[aria-label="use-docked"]');
    await p.waitForTimeout(500);
    const docked = await p.evaluate(() => {
      const main = document.querySelector('[data-bl-id="app-shell-main"]');
      const rail = document.querySelector('[data-bl-id="app-shell-context-frame"]');
      const frame = main.querySelector(':scope > .bl-card-veil');
      return {
        panel: main.getBoundingClientRect().width,
        rail: rail.getBoundingClientRect().width,
        outside: getComputedStyle(frame).boxShadow,
        windowColor: getComputedStyle(document.body).backgroundColor,
        transparent: rail.classList.contains('bl-card-plain'),
        fits: document.scrollingElement.scrollWidth <= innerWidth,
      };
    });
    check(
      `${tag}: docked media yields to the full transparent context panel`,
      docked.panel > 0 && docked.rail === 350 && docked.transparent && docked.fits,
      JSON.stringify(docked),
    );
    check(
      `${tag}: the pinned veil keeps the window colour while scrolling`,
      docked.outside.includes(docked.windowColor),
      JSON.stringify(docked),
    );
  } else {
    check(`${tag}: no sidebar or context below lg`, nav1 === null && ctx1 === null);
    check(
      `${tag}: the bar stays at the window foot while it scrolls (${bar0?.bottom} -> ${bar1?.bottom})`,
      bar1 && bar1.bottom > h - 60 && bar1.bottom <= h,
    );
  }
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
