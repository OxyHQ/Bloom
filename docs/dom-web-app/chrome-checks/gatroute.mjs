// bun gatroute.mjs [base-url] : routes with an `@` in the path (`@route("/@:username")` on the case) (the harness app /tmp/atroute): a deep load, a push, a reload, back and forward, and the fallback
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const base = process.argv[2] ?? 'http://127.0.0.1:4395';
const b = await chromium.launch({ executablePath: exe });
const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
const p = await b.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
for (const [path, want] of [
  ['/@pepe', 'chat pepe'],
  ['/@pepe/details', 'details pepe'],
  ['/@mira', 'chat mira'],
  ['/@john.doe', 'chat john.doe'],
  ['/c/preview-alia', 'c preview-alia'],
  ['/', 'Alia'],
]) {
  await p.goto(base + path);
  await p.waitForTimeout(600);
  check(
    `a load at ${path} draws "${want}" and keeps the address`,
    (await text(p)).startsWith(want) && new URL(p.url()).pathname === path,
    `${await text(p)} @ ${p.url()}`,
  );
  await p.reload();
  await p.waitForTimeout(500);
  check(
    `a reload at ${path} draws it again`,
    (await text(p)).startsWith(want) && new URL(p.url()).pathname === path,
    `${await text(p)}`,
  );
}
await p.goto(base + '/');
await p.waitForTimeout(500);
await p.click('button');
await p.waitForTimeout(500);
check(
  'a push to a gemie writes /@mira (not %40)',
  new URL(p.url()).pathname === '/@mira' && /chat mira/.test(await text(p)),
  p.url(),
);
await p.click('button');
await p.waitForTimeout(500);
check(
  'and on to its page writes /@mira/details',
  new URL(p.url()).pathname === '/@mira/details' && /details mira/.test(await text(p)),
  p.url(),
);
await p.goBack();
await p.waitForTimeout(500);
check(
  'back returns to /@mira',
  new URL(p.url()).pathname === '/@mira' && /chat mira/.test(await text(p)),
  p.url(),
);
await p.goForward();
await p.waitForTimeout(500);
check(
  'forward returns to /@mira/details',
  new URL(p.url()).pathname === '/@mira/details' && /details mira/.test(await text(p)),
  p.url(),
);
await p.goto(base + '/%40pepe');
await p.waitForTimeout(600);
check(
  'a link written %40pepe finds the same page',
  /chat pepe/.test(await text(p)),
  `${await text(p)} @ ${p.url()}`,
);
await p.goto(base + '/@pepe/nope');
await p.waitForTimeout(600);
check('an address with no screen says so', /not found/i.test(await text(p)), await text(p));
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('@ routes: all good');
