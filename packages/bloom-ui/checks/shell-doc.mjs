// node shell-doc.mjs <dist> : a one-panel AppShell is document flow: the page scrolls (scrollY moves), the compact bottom bar is sticky at the window's foot.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const dist = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(dist, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
  res.end(fs.readFileSync(f));
}).listen(0);
const b = await chromium.launch({ executablePath: exe });
let bad = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };
for (const [w, h] of [[1280, 800], [390, 844]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`); await p.waitForTimeout(1000);
  const tag = `${w}x${h}`;
  const doc = () => p.evaluate(() => { const e = [...document.querySelectorAll('.bl-text')].find((n) => n.textContent === 'Tab Home'); const r = e?.getBoundingClientRect(); return { y: scrollY, h: document.scrollingElement.scrollHeight, bar: r && r.width > 0 ? Math.round(r.bottom) : null }; });
  const s0 = await doc();
  check(`${tag}: the document is taller than the window (${s0.h})`, s0.h > h, JSON.stringify(s0));
  await p.mouse.move(w / 2, h / 2); await p.mouse.wheel(0, 400); await p.waitForTimeout(400);
  const s1 = await doc();
  check(`${tag}: the wheel scrolls the page (${s0.y} -> ${s1.y})`, s1.y > s0.y, JSON.stringify(s1));
  if (w < 1024) check(`${tag}: the bar stays at the window foot while it scrolls (${s0.bar} -> ${s1.bar})`, s1.bar !== null && s1.bar > h - 60 && s1.bar <= h, JSON.stringify(s1));
  else check(`${tag}: no bar from lg`, s1.bar === null, JSON.stringify(s1));
  await p.close();
}
await b.close(); server.close(); process.exit(bad ? 1 : 0);
