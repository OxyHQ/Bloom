import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const page = await b.newPage({ viewport: { width: 322, height: 400 } });
await page.goto(process.argv[2]);
await page.waitForTimeout(1500);
console.log(
  await page.evaluate(() =>
    ['solid', 'tenth', 'mutedfill']
      .map((t) => {
        const e = [...document.querySelectorAll('*')].find(
          (x) => x.children.length === 0 && x.textContent === t,
        );
        let n = e;
        const out = [];
        for (let i = 0; i < 2 && n; i++, n = n.parentElement)
          out.push(
            getComputedStyle(n).backgroundColor +
              ' | ' +
              (n.getAttribute('style') || '').slice(0, 120),
          );
        return t + ': ' + out.join(' || ');
      })
      .join('\n'),
  ),
);
await b.close();
