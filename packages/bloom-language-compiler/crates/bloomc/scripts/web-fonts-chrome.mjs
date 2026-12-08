#!/usr/bin/env node
// The app's fonts on the web, in a real browser: `App(fonts:)` makes the headline the display face and the text Inter,
// and without it the same page draws the browser's own faces. Builds one app twice (`bloom build web --renderer dom`),
// serves each build, takes a screenshot of it in headless Chrome and compares the ink of the headline's row.
//
//   BLOOM=path/to/bloom CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
//     node crates/bloomc/scripts/web-fonts-chrome.mjs
//
// Not part of `cargo test`: it needs Chrome. The files are the faces Bloom ships (`packages/bloom-language/assets/fonts`).
import { execFile, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from '../../../scripts/visual-parity/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const faces = join(here, '../../../../bloom-language/assets/fonts');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bloom = process.env.BLOOM ?? 'bloom';
const run = promisify(execFile);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const root = mkdtempSync(join(tmpdir(), 'web-fonts-'));
function app(name, fonts) {
  const dir = join(root, name);
  mkdirSync(join(dir, 'Sources/Faces'), { recursive: true });
  mkdirSync(join(dir, 'Resources/Fonts'), { recursive: true });
  for (const file of [
    'InterVariable.ttf',
    'BlomusModernus-Regular.ttf',
    'BlomusModernus-Bold.ttf',
  ]) {
    copyFileSync(join(faces, file), join(dir, 'Resources/Fonts', file));
  }
  const packed = fonts
    ? `, fonts: ["Resources/Fonts/InterVariable.ttf", "Resources/Fonts/BlomusModernus-Regular.ttf", "Resources/Fonts/BlomusModernus-Bold.ttf"]`
    : '';
  writeFileSync(
    join(dir, 'Package.bloom'),
    `let package = Package(\n  name: "Faces",\n  platforms: [.iOS(17), .android(26), .web],\n  app: App(id: "so.bloom.faces", version: "0.1.0", build: 1${packed}),\n  targets: [.app("Faces")]\n)\n`,
  );
  writeFileSync(
    join(dir, 'Sources/Faces/App.bloom'),
    'public struct App: View {\n  public var body: some View {\n    VStack(spacing: .md) {\n      Text("Hey, night owl").font(.display4)\n      Text("What\'s keeping you up?").font(.md)\n    }.padding(.md)\n  }\n}\n',
  );
  const r = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], { cwd: dir, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`bloom build web failed for ${name}`);
  return join(dir, '.bloom/dist/web');
}
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};
function serve(dist) {
  const server = createServer((request, response) => {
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
  return new Promise((done) => server.listen(0, () => done(server)));
}
async function capture(name, fonts) {
  const server = await serve(app(name, fonts));
  const file = join(root, `${name}.png`);
  // Asynchronous: this process is the page's server.
  await run(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--window-size=420,200',
    '--virtual-time-budget=3000',
    `--screenshot=${file}`,
    `http://localhost:${server.address().port}/`,
  ]);
  server.close();
  return decode(readFileSync(file));
}
/** The columns holding ink in the top rows (the headline), against the page's own colour. */
const ink = (image) => {
  const background = [image.data[0], image.data[1], image.data[2]];
  let first = image.width;
  let last = 0;
  for (let y = 12; y < 52; y++) {
    for (let x = 0; x < image.width; x++) {
      const k = (y * image.width + x) * 4;
      const d =
        Math.abs(image.data[k] - background[0]) +
        Math.abs(image.data[k + 1] - background[1]) +
        Math.abs(image.data[k + 2] - background[2]);
      if (d > 120) {
        first = Math.min(first, x);
        last = Math.max(last, x);
      }
    }
  }
  return last - first;
};
const plain = ink(await capture('plain', false));
const packed = ink(await capture('packed', true));
console.log(`     headline ink without the fonts ${plain} px wide, with them ${packed} px`);
check(
  plain > 0 && packed > 0 && Math.abs(plain - packed) > 8,
  "the headline is drawn in the packed face (its width is not the browser's)",
);
if (!failures.length) rmSync(root, { recursive: true, force: true });
else console.log(`kept ${root}`);
process.exit(failures.length ? 1 : 0);
