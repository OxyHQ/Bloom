// bun gcomposer.mjs : the focus composer stays open while its mode selector holds the focus; it folds on a click outside and on Escape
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
const open = (p) =>
  p.evaluate(() => {
    const r = document.querySelector('.bl-focus-composer-reveal');
    return +getComputedStyle(r).opacity > 0.9;
  });
const chipText = (p) =>
  p.evaluate(() =>
    document
      .querySelector('.bl-focus-composer button[aria-label^="Power"]')
      ?.getAttribute('aria-label'),
  );
for (const [w, touch] of [
  [1280, false],
  [390, true],
]) {
  const ctx = await b.newContext({
    viewport: { width: w, height: 844 },
    hasTouch: touch,
    isMobile: touch,
    colorScheme: 'dark',
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317/');
  await p.waitForTimeout(2500);
  const tag = `${w}${touch ? ' touch' : ''}`;
  const tap = (sel) => (touch ? p.tap(sel) : p.click(sel));
  check(`${tag}: the composer starts folded`, !(await open(p)));
  await tap('textarea');
  await p.waitForTimeout(500);
  check(`${tag}: a press in the field opens it`, await open(p));
  const before = await chipText(p);
  await tap('.bl-focus-composer button[aria-label^="Power"]');
  await p.waitForTimeout(600);
  await p.screenshot({ path: `/tmp/gshots/wa4/composer-selector-${w}.png` });
  check(`${tag}: it stays open while the selector is open`, await open(p));
  const choice = touch
    ? null
    : p
        .getByRole('menuitem', { name: 'Medium' })
        .or(p.getByRole('menuitemradio', { name: 'Medium' }))
        .or(p.getByRole('menuitemcheckbox', { name: 'Medium' }))
        .first();
  if (!touch) {
    await choice.click();
  } else {
    // the compact selector: a track of dots; a tap on one chooses it and closes the selector. Try them until one says Medium.
    for (const x of [116, 169, 221, 273, 326]) {
      await p.touchscreen.tap(x, 808);
      await p.waitForTimeout(500);
      if (/Medium/.test((await chipText(p)) ?? '')) break;
      await tap('.bl-focus-composer button[aria-label^="Power"]');
      await p.waitForTimeout(500);
    }
  }
  await p.waitForTimeout(700);
  const after = await chipText(p);
  console.log(`     chip: ${before} -> ${after}`);
  check(`${tag}: it stays open after a choice`, await open(p));
  check(`${tag}: the chip shows Medium`, /Medium/.test(after ?? ''), String(after));
  const inside = await p.evaluate(() => !!document.activeElement?.closest('.bl-focus-composer'));
  check(`${tag}: the focus is back in the composer`, inside || touch, 'focus is outside');
  // a click outside folds it
  if (touch) await p.touchscreen.tap(200, 180);
  else await p.mouse.click(700, 200);
  await p.waitForTimeout(600);
  check(`${tag}: a press outside folds it`, !(await open(p)));
  // Escape folds it
  await tap('textarea');
  await p.waitForTimeout(400);
  check(`${tag}: it opens again`, await open(p));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);
  check(`${tag}: Escape folds it`, !(await open(p)));
  await ctx.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('composer focus: all good');
