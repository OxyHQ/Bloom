import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const p = await (
  await b.newContext({ viewport: { width: 390, height: 700 }, colorScheme: 'dark' })
).newPage();
await p.goto(process.argv[2] ?? 'http://localhost:4396/');
await p.waitForTimeout(1200);
const r = await p.evaluate(() => {
  const tb = document.querySelector('.bl-top-toolbar').getBoundingClientRect();
  const hello = [...document.querySelectorAll('*')]
    .filter((e) => e.children.length === 0 && /Hello/.test(e.textContent))[0]
    .getBoundingClientRect();
  const icon = document.querySelector('.bl-empty-media').getBoundingClientRect();
  return {
    toolbarBottom: Math.round(tb.bottom),
    iconTop: Math.round(icon.top),
    helloTop: Math.round(hello.top),
  };
});
const ok = r.iconTop >= r.toolbarBottom && r.helloTop >= r.toolbarBottom;
console.log(
  `${ok ? 'ok  ' : 'FAIL'} a screen whose body is not a scroller keeps its content below the inset top toolbar ${JSON.stringify(r)}`,
);
await b.close();
process.exit(ok ? 0 : 1);
