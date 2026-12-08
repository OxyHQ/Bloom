// Side-by-side captures: original | route A (codemod, in the real app) | route B (generated .bloom, DOM)
import { createRequire } from 'node:module';
import { globSync, writeFileSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const M = '/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/measure';
const comps = [
  { name: 'trends', box: [915, 105, 322, 255], b: `${M}/b-trends.png`, bo: [0, 0] },
  { name: 'post', box: [281, 101, 620, 605], b: `${M}/b-post.png`, bo: [0, 0] },
  { name: 'sidebar', box: [0, 0, 281, 900], b: `${M}/b-sidebar.png`, bo: [-21, 0] },
];
const b = await chromium.launch({ executablePath: exe });
for (const c of comps) {
  const [x, y, w, h] = c.box;
  const cell = (img, ox, oy, label) =>
    `<div style="display:inline-block;margin:0 8px;vertical-align:top"><div style="font:12px sans-serif;margin-bottom:4px">${label}</div><div style="width:${w}px;height:${h}px;overflow:hidden;position:relative;border:1px solid #888"><img src="file://${img}" style="position:absolute;left:${-ox}px;top:${-oy}px"></div></div>`;
  const html = `<body style="margin:8px;background:#fff">${cell(`${M}/o1280.png`, x, y, 'original (4325)')}${cell(`${M}/a1280.png`, x, y, 'A: codemod (real app)')}${cell(c.b, c.name === 'sidebar' ? 21 : 0, 0, 'B: generated .bloom (DOM)')}</body>`;
  writeFileSync(`${M}/sbs-${c.name}.html`, html);
  const page = await b.newPage({ viewport: { width: w * 3 + 80, height: h + 60 } });
  await page.goto(`file://${M}/sbs-${c.name}.html`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${M}/sbs-${c.name}.png` });
  await page.close();
}
await b.close();
