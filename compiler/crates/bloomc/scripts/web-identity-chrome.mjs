#!/usr/bin/env node
// What a build says about the app before it runs, in a real browser: builds `crates/native/tests/web-identity` for the DOM (at the
// root and under `--base /app/`) and any package in PACKAGES (real apps: their directories, `:`-separated, `dir#Module/View` to name
// the view the page mounts), serves each, loads it
// in Chrome and checks
//   - the head: title, description, theme-color per scheme, manifest and icon links, Open Graph and Twitter's basics, and that no
//     card image is a relative address;
//   - that `/favicon.ico`, the linked icons, the touch icon and every icon of the manifest answer 200 and decode as pictures of the
//     size they claim, and that the manifest is JSON with 192 and 512 icons, a start_url and a scope under the base;
//   - Chrome's install criteria, by `Page.getInstallabilityErrors` (no service worker is needed or written).
//
//   BLOOM=path/to/bloom CHROME_PATH=path/to/chrome PLAYWRIGHT_CORE=path/to/playwright-core PACKAGES=a:b#Module/View \
//     node crates/bloomc/scripts/web-identity-chrome.mjs
//
// Not part of `cargo test`: it needs Chrome.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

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
    } catch {
      return undefined;
    }
  })
  .find(Boolean);
if (!playwright)
  throw new Error('playwright-core not found (set PLAYWRIGHT_CORE to its directory)');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// A PNG of `w` by `h` pixels: a green disc on a transparent ground (the pictures the sample's `App(…)` names).
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), 8 + data.length);
  return out;
};
const png = (w, h) => {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - w / 2;
      const dy = y - h / 2;
      const inside = dx * dx + dy * dy <= (Math.min(w, h) * 0.4) ** 2;
      raw.set(inside ? [0, 68, 3, 255] : [0, 0, 0, 0], y * (w * 4 + 1) + 1 + x * 4);
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

const build = (dir, base, view) => {
  const result = spawnSync(
    bloom,
    ['build', 'web', '--renderer', 'dom', '--base', base, ...(view ? ['--view', view] : [])],
    {
      cwd: dir,
      stdio: 'inherit',
    },
  );
  if (result.status !== 0) throw new Error(`bloom build web failed in ${dir}`);
  return join(dir, '.bloom/dist/web');
};
const sample = () => {
  const root = mkdtempSync(join(tmpdir(), 'web-identity-'));
  cpSync(join(here, '../../native/tests/web-identity'), root, { recursive: true });
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'assets/icon.png'), png(1024, 1024));
  writeFileSync(join(root, 'assets/foreground.png'), png(432, 432));
  writeFileSync(join(root, 'assets/card.png'), png(1200, 630));
  return root;
};

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};
/** Serves `dist` under `base`; an address with no file extension is the app's page. */
const serve = (dist, base) =>
  new Promise((done) => {
    const s = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
      const inside = path.startsWith(base) ? path.slice(base.length) : null;
      const file = inside === null ? null : resolve(dist, inside || 'index.html');
      if (file?.startsWith(dist + sep) && existsSync(file) && statSync(file).isFile()) {
        response.writeHead(200, {
          'content-type': types[extname(file)] ?? 'application/octet-stream',
        });
        response.end(readFileSync(file));
      } else if (inside !== null && !extname(path)) {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(readFileSync(join(dist, 'index.html')));
      } else {
        response.writeHead(404, { 'content-type': 'text/plain' });
        response.end('Not found');
      }
    });
    s.listen(0, '127.0.0.1', () => done(s));
  });

// A persistent profile: Chrome reports `in-incognito` as an install error in the incognito context `launch()` makes.
const browser = await playwright.chromium.launchPersistentContext(
  mkdtempSync(join(tmpdir(), 'web-identity-profile-')),
  {
    executablePath: chrome,
    headless: true,
  },
);

/** Loads the page of `dist` served under `base` and checks what it says about the app. `expected` is what the app declares, if known. */
const verify = async (label, dist, base, expected) => {
  console.log(`\n== ${label} (base ${base})`);
  const server = await serve(dist, base);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage();
  const requests = [];
  page.on('response', (r) => requests.push([r.status(), new URL(r.url()).pathname]));
  await page.goto(`${origin}${base}`, { waitUntil: 'load' });
  const head = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    metas: [...document.querySelectorAll('meta[name], meta[property]')].map((m) => [
      m.getAttribute('name') ?? m.getAttribute('property'),
      m.content,
      m.getAttribute('media'),
    ]),
    links: [...document.querySelectorAll('link[rel]')].map((l) => [
      l.rel,
      l.getAttribute('href'),
      l.getAttribute('sizes'),
      l.getAttribute('type'),
    ]),
  }));
  const meta = (name, media) =>
    head.metas.find((m) => m[0] === name && (media === undefined || m[2] === media))?.[1];
  const links = (rel) => head.links.filter((l) => l[0] === rel);
  console.log(
    `   title: ${head.title}\n   description: ${meta('description')}\n   theme-color: ${meta('theme-color', '(prefers-color-scheme: light)')} / ${meta('theme-color', '(prefers-color-scheme: dark)')}`,
  );

  check(
    head.title.length > 0 &&
      meta('og:title') === head.title &&
      meta('twitter:title') === head.title,
    'the title is the og:title and twitter:title',
  );
  check(
    /^#[0-9a-f]{6}$/i.test(meta('theme-color', '(prefers-color-scheme: light)') ?? '') &&
      /^#[0-9a-f]{6}$/i.test(meta('theme-color', '(prefers-color-scheme: dark)') ?? ''),
    'a theme-color for each scheme',
  );
  check(
    meta('application-name') === meta('og:site_name') &&
      meta('apple-mobile-web-app-title') === meta('og:site_name'),
    'application-name, apple title and og:site_name are the app name',
  );
  check(
    meta('mobile-web-app-capable') === 'yes' && meta('apple-mobile-web-app-capable') === 'yes',
    'the capable tags',
  );
  check(
    links('manifest').length === 1 && links('manifest')[0][1] === `${base}manifest.webmanifest`,
    'one manifest link under the base',
  );
  check(links('apple-touch-icon').length === 1, 'an apple-touch-icon link');
  check(
    links('icon').some((l) => l[1] === `${base}favicon.ico`),
    'a favicon.ico link',
  );
  const og = meta('og:image');
  check(og === undefined || /^https:\/\//.test(og), `og:image is absolute or absent (${og})`);
  check(
    meta('twitter:card') === (meta('og:image:width') ? 'summary_large_image' : 'summary'),
    'the card kind follows the picture',
  );
  if (expected) {
    for (const [what, got, want] of expected(head, meta))
      check(got === want, `${what}: ${got} (want ${want})`);
  }

  // Everything it links answers 200 and decodes as a picture of the size it claims.
  const decode = (path) =>
    page.evaluate(async (url) => {
      const response = await fetch(url);
      if (!response.ok) return { status: response.status };
      const bitmap = await createImageBitmap(await response.blob());
      return { status: response.status, width: bitmap.width, height: bitmap.height };
    }, `${origin}${path}`);
  const fav = await decode(`${base}favicon.ico`);
  check(
    fav.status === 200 && fav.width > 0,
    `${base}favicon.ico decodes (${fav.width}x${fav.height})`,
  );
  const rootFav = await page.evaluate(
    async (url) => (await fetch(url)).status,
    `${origin}/favicon.ico`,
  );
  if (base !== '/')
    console.log(`   (/favicon.ico at the origin's root: ${rootFav}, outside the base)`);
  for (const [rel, href, sizes] of head.links.filter(
    (l) => ['icon', 'apple-touch-icon'].includes(l[0]) && l[1] !== `${base}favicon.ico`,
  )) {
    const got = await decode(href);
    const want = sizes ? Number(sizes.split('x')[0]) : 180;
    check(
      got.status === 200 && got.width === want && got.height === want,
      `${rel} ${href} is ${want}x${want} (${got.width}x${got.height})`,
    );
  }
  const manifest = await page.evaluate(
    (url) => fetch(url).then((r) => r.json()),
    `${origin}${base}manifest.webmanifest`,
  );
  console.log(`   manifest: ${JSON.stringify(manifest).slice(0, 400)}`);
  check(
    manifest.name &&
      manifest.short_name &&
      manifest.start_url === base &&
      manifest.scope === base &&
      manifest.display === 'standalone',
    'the manifest has name, short_name, start_url, scope under the base and display standalone',
  );
  check(
    /^#[0-9a-f]{6}$/i.test(manifest.background_color) &&
      /^#[0-9a-f]{6}$/i.test(manifest.theme_color),
    'the manifest has background and theme colours',
  );
  for (const icon of manifest.icons ?? []) {
    const got = await decode(icon.src);
    const want = Number(icon.sizes.split('x')[0]);
    check(
      got.status === 200 && got.width === want && got.height === want,
      `manifest icon ${icon.src} (${icon.purpose}) is ${icon.sizes} (${got.width}x${got.height})`,
    );
  }
  for (const size of ['192x192', '512x512'])
    check(
      (manifest.icons ?? []).some((i) => i.sizes === size && i.purpose === 'any'),
      `the manifest has an any icon of ${size}`,
    );

  // Chrome's own install criteria.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await new Promise((r) => setTimeout(r, 500));
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  check(
    installabilityErrors.length === 0,
    `Chrome finds nothing against installing it (${JSON.stringify(installabilityErrors)})`,
  );
  const bad = requests.filter(
    ([status, path]) =>
      status >= 400 && /\.(ico|png|jpg|webmanifest)$/.test(path) && path.startsWith(base),
  );
  check(bad.length === 0, `no icon or manifest request failed (${JSON.stringify(bad)})`);
  await page.close();
  server.close();
  return { head, manifest };
};

const wanted = (head, meta) => [
  ['title', head.title, 'Identity: a page that says who it is'],
  ['html lang', head.lang, 'en'],
  ['description', meta('description'), 'A page with its own icon, manifest and card.'],
  ['theme-color light', meta('theme-color', '(prefers-color-scheme: light)'), '#004403'],
  ['theme-color dark', meta('theme-color', '(prefers-color-scheme: dark)'), '#001200'],
  ['og:site_name', meta('og:site_name'), 'Identity'],
  ['og:image', meta('og:image'), 'https://identity.example/card.png'],
  ['og:image:alt', meta('og:image:alt'), 'A green disc.'],
  ['og:image:width', meta('og:image:width'), '1200'],
  ['twitter:card', meta('twitter:card'), 'summary_large_image'],
];
const atRoot = build(sample(), '/');
await verify('sample', atRoot, '/', wanted);
const nested = build(sample(), '/app/');
await verify('sample', nested, '/app/', (head, meta) =>
  wanted(head, meta).map(([what, got, want]) => [
    what,
    got,
    what === 'og:image' ? 'https://identity.example/app/card.png' : want,
  ]),
);
for (const entry of (process.env.PACKAGES ?? '').split(':').filter(Boolean)) {
  const [dir, view] = entry.split('#');
  await verify(dir, build(resolve(dir), '/', view), '/');
}
await browser.close();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall passed');
