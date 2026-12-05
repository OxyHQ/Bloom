// bun gsoft.mjs [url] : `.scrollEdge(.softToolbar)` on a list under an overlay top and bottom toolbar (the harness app /tmp/softedge)
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const url = process.argv[2] ?? 'http://localhost:4393/';
const b = await chromium.launch({ executablePath: exe });
const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
const decoder = await b.newPage();
await decoder.setContent('<canvas id=c></canvas>');
const decode = (buf) =>
  decoder.evaluate(async (data) => {
    const img = new Image();
    img.src = data;
    await img.decode();
    const c = document.getElementById('c');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return {
      w: img.width,
      h: img.height,
      px: Array.from(ctx.getImageData(0, 0, img.width, img.height).data),
    };
  }, 'data:image/png;base64,' + buf.toString('base64'));
for (const [width, touch] of [
  [1280, false],
  [390, true],
]) {
  const ctx = await b.newContext({
    viewport: { width, height: 700 },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: 1,
    colorScheme: 'dark',
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(url);
  await p.waitForTimeout(1200);
  const tag = `${width}${touch ? ' touch' : ''}`;
  const info = await p.evaluate(() => {
    const bar = document.querySelector('.bl-top-toolbar');
    const foot = document.querySelector('.bl-screen-bottom-toolbar');
    const sc = document.querySelector('.bl-scroll');
    const cs = getComputedStyle(bar);
    return {
      top: bar.getBoundingClientRect().height,
      foot: foot.getBoundingClientRect().height,
      bg: cs.backgroundColor,
      blur: getComputedStyle(bar, '::before').backdropFilter,
      fbg: getComputedStyle(foot).backgroundColor,
      fblur: getComputedStyle(foot, '::before').backdropFilter,
      border: cs.borderBottomWidth,
      pe: cs.pointerEvents,
      padTop: getComputedStyle(sc).paddingTop,
      padBottom: getComputedStyle(sc).paddingBottom,
      vh: innerHeight,
    };
  });
  check(
    `${tag}: the bars paint no fill, line or blur`,
    info.bg === 'rgba(0, 0, 0, 0)' &&
      info.fbg === 'rgba(0, 0, 0, 0)' &&
      info.border === '0px' &&
      (info.blur === 'none' || info.blur === undefined) &&
      (info.fblur === 'none' || info.fblur === undefined),
    JSON.stringify(info),
  );
  check(`${tag}: the strip lets the pointer through`, info.pe === 'none', info.pe);
  check(
    `${tag}: the list starts and ends clear of the bars`,
    info.padTop === `${info.top}px` && info.padBottom === `${info.foot}px`,
    `${info.padTop}/${info.padBottom} vs ${info.top}/${info.foot}`,
  );
  // Mid-list: every row is the same solid colour, so a pixel's mix with the page is the mask's alpha.
  await p.evaluate(() => {
    document.querySelector('.bl-scroll').scrollTop = 800;
  });
  await p.waitForTimeout(300);
  const shown = await p.screenshot();
  await p.addStyleTag({ content: '.bl-scroll{visibility:hidden !important}' });
  await p.waitForTimeout(100);
  const bare = await p.screenshot();
  const A = await decode(shown),
    B = await decode(bare);
  // the row colour: the pixel at the middle of the list, far from the bars
  const at = (img, x, y) => img.px.slice((y * img.w + x) * 4, (y * img.w + x) * 4 + 3);
  const x = 40,
    mid = Math.round(info.vh / 2);
  const row = at(A, x, mid),
    bg = (y) => at(B, x, y);
  const alpha = (y) => {
    const c = at(A, x, y),
      g = bg(y);
    let best = 0,
      k = -1;
    for (let i = 0; i < 3; i++) {
      const d = Math.abs(row[i] - g[i]);
      if (d > best) {
        best = d;
        k = i;
      }
    }
    return best < 20 ? NaN : (c[k] - g[k]) / (row[k] - g[k]);
  };
  const rt = Math.round(info.top),
    rb = Math.round(info.foot);
  const topHole = alpha(Math.max(2, Math.round(rt - 56) - 4)),
    top28 = alpha(Math.round(rt - 28)),
    atFoot = alpha(rt + 2),
    below = alpha(rt + 30);
  console.log(
    `     top: a(rt-60)=${topHole.toFixed(2)} a(rt-28)=${top28.toFixed(2)} a(rt)=${atFoot.toFixed(2)} a(rt+30)=${below.toFixed(2)}  (toolbar ${rt}px)`,
  );
  check(
    `${tag}: under a gap of the top bar the content is clear, whole at the bar's foot`,
    topHole < 0.05 && top28 > 0.3 && top28 < 0.7 && atFoot > 0.95 && below > 0.99,
    '',
  );
  const H = info.vh;
  const botHole = alpha(H - 6),
    bot28 = alpha(H - Math.round(rb - 28)),
    atTop = alpha(H - rb - 2),
    above = alpha(H - rb - 30);
  console.log(
    `     bottom: a(near edge)=${botHole.toFixed(2)} a(rb-28)=${bot28.toFixed(2)} a(rb)=${atTop.toFixed(2)} a(rb+30)=${above.toFixed(2)}  (footer ${rb}px)`,
  );
  check(
    `${tag}: and mirrored at the bottom bar`,
    botHole < 0.1 && bot28 > 0.3 && bot28 < 0.7 && atTop > 0.95 && above > 0.99,
    '',
  );
  // No band: the alpha rises monotonically down the fade, with no step bigger than a smoothstep's
  let prev = -1,
    steps = 0,
    maxStep = 0;
  for (let y = Math.max(2, rt - 56); y <= rt; y++) {
    const a = alpha(y);
    if (Number.isNaN(a)) continue;
    if (prev >= 0) {
      maxStep = Math.max(maxStep, a - prev);
      if (a + 0.02 < prev) steps++;
    }
    prev = a;
  }
  check(
    `${tag}: no line or band in the fade (monotonic, step <= 0.12)`,
    steps === 0 && maxStep <= 0.12,
    `backwards ${steps}, max step ${maxStep.toFixed(3)}`,
  );
  await p.reload();
  await p.waitForTimeout(1000);
  // Smooth scroll: frame gaps while wheel-scrolling
  const gaps = await p.evaluate(async () => {
    const sc = document.querySelector('.bl-scroll');
    const gaps = [];
    let last = performance.now();
    let n = 0;
    await new Promise((resolve) => {
      const tick = (t) => {
        gaps.push(t - last);
        last = t;
        sc.scrollTop += 24;
        if (++n < 90) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    gaps.shift();
    gaps.sort((a, b) => a - b);
    return { p50: gaps[Math.floor(gaps.length / 2)], p95: gaps[Math.floor(gaps.length * 0.95)] };
  });
  console.log(`     scroll frame gaps: p50 ${gaps.p50.toFixed(1)}ms p95 ${gaps.p95.toFixed(1)}ms`);
  check(
    `${tag}: the scroll stays fluid (p95 frame gap under 34ms)`,
    gaps.p95 < 34,
    JSON.stringify(gaps),
  );
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('soft toolbar edge: all good');
