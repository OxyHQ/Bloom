// bun gdeck.mjs : a press on the folded deck's cover glides it open (intermediate scroll positions, ends at the stop), and none under reduced motion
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
for (const [w, reduced, touch] of [
  [1280, false, false],
  [390, false, true],
  [1280, true, false],
]) {
  const ctx = await b.newContext({
    viewport: { width: w, height: w < 600 ? 844 : 800 },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    hasTouch: touch,
    isMobile: touch,
  });
  const p = await ctx.newPage();
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto((process.env.BASE ?? 'http://localhost:4317') + '/');
  await p.waitForTimeout(2500);
  const tag = `${w}${touch ? ' touch' : ''}${reduced ? ' reduced motion' : ''}`;
  const geometry = await p.evaluate(() => {
    const d = document.querySelector('.bl-suggestion-deck');
    const r = document.scrollingElement;
    return d
      ? {
          top: r.scrollTop,
          max: r.scrollHeight - innerHeight,
          snap: getComputedStyle(document.documentElement).scrollSnapType,
        }
      : null;
  });
  check(
    `${tag}: the deck is there, at rest at the top`,
    geometry && geometry.top === 0,
    JSON.stringify(geometry),
  );
  // record the scroll position every frame while the cover is pressed
  await p.evaluate(() => {
    const d = document.scrollingElement;
    window.__s = [];
    const t0 = performance.now();
    const tick = () => {
      window.__s.push([Math.round(performance.now() - t0), Math.round(d.scrollTop * 10) / 10]);
      if (performance.now() - t0 < 1200) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await p.evaluate(() => document.querySelector('.bl-suggestion-summary').click());
  await p.waitForTimeout(1300);
  const samples = await p.evaluate(() => window.__s);
  const end = samples[samples.length - 1][1];
  const mid = samples.filter(([, y]) => y > 4 && y < end - 4);
  const started = samples.find(([, y]) => y > 0.5);
  const landed = samples.find(([, y]) => Math.abs(y - end) < 1 && y > 0);
  console.log(
    `     ${samples.length} frames, end ${end}px, ${mid.length} between, first move ${started ? started[0] : '-'}ms, landed ${landed ? landed[0] : '-'}ms`,
  );
  check(`${tag}: it ends open, at the stop`, end > 40, String(end));
  if (reduced)
    check(`${tag}: no animation (no position between)`, mid.length === 0, String(mid.length));
  else {
    check(`${tag}: it glides (positions between the ends)`, mid.length >= 6, String(mid.length));
    check(
      `${tag}: it lands within 800ms of its start`,
      started && landed && landed[0] - started[0] <= 800,
      `${started?.[0]}→${landed?.[0]}`,
    );
    const ys = samples.map(([, y]) => y);
    let back = 0;
    for (let i = 1; i < ys.length; i++) if (ys[i] + 0.5 < ys[i - 1]) back++;
    check(
      `${tag}: it never goes back`,
      back === 0,
      String(back) + ' ' + JSON.stringify(samples.slice(0, 8)),
    );
  }
  const snapBack = await p.evaluate(
    () => getComputedStyle(document.documentElement).scrollSnapType,
  );
  check(
    `${tag}: the snap is back after the glide`,
    snapBack === geometry.snap,
    `${snapBack} vs ${geometry.snap}`,
  );
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('deck glide: all good');
