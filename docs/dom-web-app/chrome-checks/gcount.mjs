import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
for (const route of [
  '/',
  '/@pepe',
  '/@pepe/details',
  '/c/preview-alia',
  '/c/preview-group',
  '/gemies',
  '/settings',
  '/notifications',
]) {
  const p = await (
    await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  ).newPage();
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto('http://localhost:4317' + route);
  await p.waitForTimeout(2600);
  const r = await p.evaluate(() => {
    const pane = document.querySelector('.bl-chat-pane');
    const all = [...pane.querySelectorAll('*')];
    const boxes = all.filter(
      (e) => getComputedStyle(e).display !== 'contents' && getComputedStyle(e).display !== 'none',
    );
    const layers = [...pane.querySelectorAll('.bl-top-toolbar-screen')].filter(
      (e) => getComputedStyle(e).display !== 'contents',
    ).length;
    return {
      nodes: all.length,
      boxes: boxes.length,
      layers,
      wrappers: all.filter((e) => getComputedStyle(e).display === 'contents').length,
    };
  });
  console.log(route.padEnd(18), JSON.stringify(r));
  await p.close();
}
await b.close();
