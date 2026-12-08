// bun gdrsoft.mjs : the real drawer's list fades under its header and its foot (.scrollEdge(.softToolbar)) at 1280 (docked) and 390 (the reveal drawer)
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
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
for (const w of [1280, 390]) {
  const ctx = await b.newContext({
    viewport: { width: w, height: w < 600 ? 844 : 800 },
    colorScheme: 'dark',
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317/@pepe');
  await p.waitForTimeout(2500);
  if (w < 600) {
    await p.click(
      '.bl-chat-pane .bl-top-toolbar-leading button:not([aria-label="Back"]) >> visible=true',
    );
    await p.waitForTimeout(700);
  }
  const tag = `${w}${w < 600 ? ' drawer' : ' docked'}`;
  const info = await p.evaluate(() => {
    const nav = document.querySelector('.bl-chat-nav');
    const sc = nav.querySelector('.bl-scroll');
    const bar = nav.querySelector('.bl-top-toolbar');
    const foot = nav.querySelector('.bl-screen-bottom-toolbar');
    const cs = getComputedStyle(bar);
    return {
      top: Math.round(bar.getBoundingClientRect().height),
      foot: Math.round(foot.getBoundingClientRect().height),
      padTop: getComputedStyle(sc).paddingTop,
      padBottom: getComputedStyle(sc).paddingBottom,
      bg: cs.backgroundColor,
      blur: getComputedStyle(bar, '::before').backdropFilter,
      scrollable: sc.scrollHeight - sc.clientHeight,
      H: innerHeight,
      navW: Math.round(nav.getBoundingClientRect().width),
    };
  });
  console.log(`     ${JSON.stringify(info)}`);
  check(
    `${tag}: the list starts and ends clear of the header and the foot`,
    info.padTop === `${info.top}px` && info.padBottom === `${info.foot}px`,
    JSON.stringify(info),
  );
  check(
    `${tag}: the header paints no fill, line or blur`,
    info.bg === 'rgba(0, 0, 0, 0)' && (info.blur === 'none' || info.blur === undefined),
    JSON.stringify(info),
  );
  await p.evaluate(() => {
    const sc = document.querySelector('.bl-chat-nav .bl-scroll');
    sc.scrollTop = Math.max(40, (sc.scrollHeight - sc.clientHeight) / 2);
  });
  await p.addStyleTag({
    content:
      '.bl-chat-nav .bl-scroll > .bl-v { background: #ff00ff !important } .bl-chat-nav .bl-scroll > .bl-v * { visibility: hidden !important }',
  });
  await p.waitForTimeout(400);
  const shown = await p.screenshot();
  await p.addStyleTag({ content: '.bl-chat-nav .bl-scroll { visibility: hidden !important }' });
  await p.waitForTimeout(150);
  const bare = await p.screenshot();
  const A = await decode(shown),
    B = await decode(bare);
  const at = (img, x, y) => img.px.slice((y * img.w + x) * 4, (y * img.w + x) * 4 + 3);
  const x = info.navW - 4,
    mid = Math.round(info.H / 2);
  const row = at(A, x, mid);
  const alpha = (y) => {
    const c = at(A, x, y),
      g = at(B, x, y);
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
  const rt = info.top,
    rb = info.foot,
    H = info.H;
  const f = (n) => (Number.isNaN(n) ? 'NaN' : n.toFixed(2));
  const a0 = alpha(Math.max(2, rt - 56) + 2),
    a1 = alpha(Math.round(rt - 28)),
    a2 = alpha(rt + 1),
    a3 = alpha(rt + 30);
  console.log(
    `     top: a(from)=${f(a0)} a(mid)=${f(a1)} a(foot)=${f(a2)} a(+30)=${f(a3)}   (header ${rt}px)`,
  );
  check(
    `${tag}: under the header the list is clear at the fade's start, half at its middle, whole at the header's foot`,
    a0 < 0.1 && a1 > 0.3 && a1 < 0.7 && a2 > 0.93 && a3 > 0.99,
    '',
  );
  const b0 = alpha(H - 6),
    b1 = alpha(H - Math.round(rb - 28)),
    b2 = alpha(H - rb - 1),
    b3 = alpha(H - rb - 30);
  console.log(
    `     bottom: a(edge)=${f(b0)} a(mid)=${f(b1)} a(top)=${f(b2)} a(-30)=${f(b3)}   (foot ${rb}px)`,
  );
  check(
    `${tag}: mirrored over the foot`,
    b0 < 0.1 && b1 > 0.3 && b1 < 0.7 && b2 > 0.93 && b3 > 0.99,
    '',
  );
  let prev = -1,
    back = 0,
    step = 0;
  for (let y = Math.max(2, rt - 56); y <= rt; y++) {
    const a = alpha(y);
    if (Number.isNaN(a)) continue;
    if (prev >= 0) {
      step = Math.max(step, a - prev);
      if (a + 0.02 < prev) back++;
    }
    prev = a;
  }
  check(
    `${tag}: no line or band in the fade (monotonic, step <= 0.12)`,
    back === 0 && step <= 0.12,
    `back ${back} step ${step.toFixed(3)}`,
  );
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('drawer soft edges: all good');
