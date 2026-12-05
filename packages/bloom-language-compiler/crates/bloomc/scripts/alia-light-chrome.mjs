#!/usr/bin/env node
// Alia's light on the web, in a real browser: `.aliaLight()` on the DOM build draws a coloured halo past the lit
// pill's edge and none past its twin's, the halo travels (captures a second apart differ), a paused light keeps its
// place and `prefers-reduced-motion` stops it. Builds `crates/native/tests/alia-light` for the DOM, serves it and
// drives it with playwright-core, as the visual-parity harness does.
//
//   BLOOM=path/to/bloom CHROME_PATH=path/to/chrome PLAYWRIGHT_CORE=path/to/playwright-core \
//     node crates/bloomc/scripts/alia-light-chrome.mjs
//
// Not part of `cargo test`: it needs Chrome.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from '../../../scripts/visual-parity/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const chrome =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bloom = process.env.BLOOM ?? 'bloom';
const playwright = [
  process.env.PLAYWRIGHT_CORE,
  join(homedir(), 'Developer/OxyHQ/Gemies/node_modules/playwright-core'),
]
  .filter(Boolean)
  .map((path) => {
    try {
      return createRequire(import.meta.url)(path);
    } catch {}
  })
  .find(Boolean);
if (!playwright)
  throw new Error('playwright-core not found (set PLAYWRIGHT_CORE to its directory)');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const root = mkdtempSync(join(tmpdir(), 'alia-light-web-'));
cpSync(join(here, '../../native/tests/alia-light'), root, { recursive: true });
const build = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) throw new Error('bloom build web failed');
const dist = join(root, '.bloom/dist/web');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};
const server = await new Promise((done) => {
  const s = createServer((request, response) => {
    // Only files under the build: a request path is resolved and must stay inside `dist`.
    const root = resolve(dist);
    const path = resolve(
      root,
      `.${request.url === '/' ? '/index.html' : request.url.split('?')[0]}`,
    );
    if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile())
      return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  });
  s.listen(0, () => done(s));
});
const url = `http://localhost:${server.address().port}/`;
const browser = await playwright.chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox'],
});
/** A screenshot of the page `after` ms into its life, as the person sees it. */
async function shots(options, times) {
  const page = await browser.newPage({ viewport: { width: 420, height: 300 }, ...options });
  await page.goto(url);
  const out = [];
  let last = 0;
  for (const time of times) {
    await page.waitForTimeout(time - last);
    last = time;
    out.push(decode(await page.screenshot()));
  }
  await page.close();
  return out;
}
const at = (image, x, y) => {
  const k = (y * image.width + x) * 4;
  return [image.data[k], image.data[k + 1], image.data[k + 2]];
};
const distance = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** The green pills' boxes, left to right: the buttons' fill. */
const pills = (image) => {
  const green = (p) => p[1] > 170 && p[0] < 90 && p[2] < 90;
  const boxes = [];
  for (let y = 0; y < 140; y++) {
    const xs = [];
    for (let x = 0; x < image.width; x++) if (green(at(image, x, y))) xs.push(x);
    if (!xs.length) continue;
    let from = xs[0];
    for (let i = 1; i <= xs.length; i++) {
      if (i === xs.length || xs[i] - xs[i - 1] > 40) {
        const box = boxes.find((b) => from <= b.right && xs[i - 1] >= b.left);
        if (box) {
          box.bottom = y;
          box.left = Math.min(box.left, from);
          box.right = Math.max(box.right, xs[i - 1]);
        } else boxes.push({ left: from, right: xs[i - 1], top: y, bottom: y });
        from = xs[i];
      }
    }
  }
  return boxes;
};
const halo = (image, box, page) => {
  let lit = 0;
  for (let y = Math.max(0, box.top - 22); y <= box.bottom + 22; y++) {
    for (let x = Math.max(0, box.left - 22); x <= Math.min(image.width - 1, box.right + 22); x++) {
      const outside =
        x < box.left - 3 || x > box.right + 3 || y < box.top - 3 || y > box.bottom + 3;
      if (outside && distance(at(image, x, y), page) > 12) lit++;
    }
  }
  return lit;
};
const differing = (a, b, box) => {
  let count = 0;
  for (let y = Math.max(0, box.top - 22); y <= box.bottom + 22; y++) {
    for (let x = Math.max(0, box.left - 22); x <= Math.min(a.width - 1, box.right + 22); x++) {
      if (distance(at(a, x, y), at(b, x, y)) > 10) count++;
    }
  }
  return count;
};
try {
  const [first, later] = await shots({}, [800, 2300]);
  const boxes = pills(first);
  check(boxes.length >= 2, `both pills are on the page (${boxes.length} found)`);
  const [lit, plain] = boxes;
  const page = at(first, 4, 280);
  const litHalo = halo(first, lit, page);
  const plainHalo = halo(first, plain, page);
  console.log(`     halo: lit ${litHalo} px off the page, twin ${plainHalo}`);
  check(litHalo > 150, 'the lit pill has a coloured halo past its edge');
  check(plainHalo === 0, 'its twin has none');
  const moved = differing(first, later, lit);
  console.log(`     ${moved} px of the lit pill's halo differ 1.5 s later`);
  check(moved > 60, 'the light travels');
  check(differing(first, later, plain) === 0, 'and only on the lit pill');
  const [still, stiller] = await shots({ reducedMotion: 'reduce' }, [800, 2300]);
  check(differing(still, stiller, lit) === 0, 'with reduced motion the light keeps still');
  check(halo(still, lit, page) > 150, 'and is drawn, at its resting place');
} finally {
  await browser.close();
  server.close();
}
if (!failures.length) rmSync(root, { recursive: true, force: true });
else console.log(`kept ${root}`);
process.exit(failures.length ? 1 : 0);
