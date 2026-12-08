#!/usr/bin/env node
// Visual parity harness: the same screen or component drawn by the web and by Bloom's Android runtime, side by
// side, with the difference and the share of pixels that differ.
//
//   node scripts/visual-parity/parity.mjs [--cases dir] [--only name[,name]] [--out dir] [--threshold 5]
//        [--serial emulator-5570] [--apk path] [--no-build] [--storybook http://localhost:6006]
//
// A case is a directory of `cases/` holding `case.json` and the `.bloom` file of its native view (see
// `cases/README.md`). The web side is a page (a URL, a Storybook story, any page of the app) driven by steps; the
// Android side is the case's view in a generated app that the harness builds, installs and opens by deep link,
// at the same size in dp (the density is 420 on both: Chrome's device scale factor and `wm density`). Each
// case's report holds the two captures, the diff image and the percentage of pixels that differ by more than
// `--tolerance` (default 24 of 255 in some channel); a case over `--threshold` percent fails the run.
//
// Needs: Chrome headless (puppeteer's download) and `playwright-core` (PLAYWRIGHT_CORE names its directory;
// else Gemies' or Bloom's node_modules), an Android emulator (never a phone in use), and to build the app,
// `bloom` (BLOOM), Gradle, a JDK and the Android SDK as `bloom build android` needs.
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  cpSync,
  globSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, crop, decode, encode, resize, sideBySide } from './png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const has = (name) => args.includes(`--${name}`);

const options = {
  cases: resolve(flag('cases', join(here, 'cases'))),
  only: flag('only', '')?.split(',').filter(Boolean),
  out: resolve(flag('out', join(tmpdir(), 'bloom-visual-parity'))),
  threshold: Number(flag('threshold', 5)),
  tolerance: Number(flag('tolerance', 24)),
  serial: flag('serial', process.env.ANDROID_SERIAL ?? ''),
  apk: flag('apk', ''),
  build: !has('no-build'),
  storybook: flag('storybook', 'http://localhost:6006'),
  bloom: process.env.BLOOM ?? 'bloom',
  adb: process.env.ADB ?? 'adb',
  animationScale: Number(flag('animation-scale', 20)),
};
/** The device pixel ratio of both sides: 420 dpi. */
const DENSITY = 420;
const SCALE = DENSITY / 160;
const PACKAGE = 'so.bloom.parity';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (message) => console.log(`parity: ${message}`);

function loadCases() {
  const names = readdirSync(options.cases, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(options.cases, e.name, 'case.json')))
    .map((e) => e.name)
    .filter((name) => options.only.length === 0 || options.only.includes(name))
    .sort();
  return names.map((name) => {
    const dir = join(options.cases, name);
    const spec = JSON.parse(readFileSync(join(dir, 'case.json'), 'utf8'));
    return { name, dir, widths: [390], height: 844, ...spec };
  });
}

// ---- the web -------------------------------------------------------------------------------------------------

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE,
    join(here, '../../../../node_modules/playwright-core'),
    join(homedir(), 'Developer/OxyHQ/Gemies/node_modules/playwright-core'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return createRequire(import.meta.url)(candidate);
    } catch {}
  }
  throw new Error(
    `playwright-core not found (set PLAYWRIGHT_CORE to its directory); tried ${candidates.join(', ')}`,
  );
}

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const found = globSync(
    join(homedir(), '.cache/puppeteer/chrome-headless-shell/*/*/chrome-headless-shell'),
  );
  if (found.length === 0)
    throw new Error('Chrome headless shell not found (puppeteer downloads it; or set CHROME_PATH)');
  return found.sort().at(-1);
}

/**
 * A reference that is a capture, not a page (`web.image`): the design's own screenshot (a session's, with fixtures)
 * taken at `web.scale` pixels a dp (default 2), set at the size the Android capture has.
 */
function staticReference(c, width, shots) {
  const scale = c.web.scale ?? 2;
  const wanted = { width: Math.round(width * SCALE), height: Math.round(c.height * SCALE) };
  // One capture (`image`, its shot `shot`), or several (`images`: each shot's own).
  const sources = c.web.images ?? { [c.web.shot ?? 'rest']: c.web.image };
  for (const [shot, file] of Object.entries(sources)) {
    const source = decode(readFileSync(resolve(c.dir, file)));
    const fitted = resize(
      source,
      Math.round((source.width / scale) * SCALE),
      Math.round((source.height / scale) * SCALE),
    );
    const view = crop(
      fitted,
      0,
      0,
      Math.min(wanted.width, fitted.width),
      Math.min(wanted.height, fitted.height),
    );
    shots.set(`${c.name}/${width}/${shot}`, encode(view));
  }
}

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

/**
 * The web side that is the same `.bloom`: a case with `web.dom` is built with `bloom build web --renderer dom`, in an app the
 * cases of one group share (as the Android app is), served from a loopback port, and opened at its case's path.
 */
async function serveDom(cases) {
  const servers = [];
  const urls = new Map();
  for (const group of groupsOf(cases.filter((c) => c.web.dom))) {
    const dir = join(options.out, `${group.name}-dom`);
    writeApp(group.members, dir, group.scope);
    log(`building the DOM app of ${group.members.map((c) => c.name).join(', ')}`);
    const built = spawnSync(options.bloom, ['build', 'web', '--renderer', 'dom'], {
      cwd: dir,
      stdio: 'inherit',
      env: process.env,
    });
    if (built.status !== 0) throw new Error('bloom build web --renderer dom failed');
    const dist = join(dir, '.bloom/dist/web');
    const server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
      let file = join(dist, path);
      if (!existsSync(file) || !extname(file)) file = join(dist, 'index.html');
      response.writeHead(200, {
        'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      });
      response.end(readFileSync(file));
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    servers.push(server);
    for (const c of group.members)
      urls.set(c.name, `http://127.0.0.1:${server.address().port}/${c.name}`);
  }
  return { urls, close: () => servers.forEach((server) => server.close()) };
}

async function captureWeb(cases) {
  const shots = new Map();
  for (const c of cases.filter((c) => c.web.image || c.web.images))
    for (const width of c.widths) staticReference(c, width, shots);
  cases = cases.filter((c) => !c.web.image && !c.web.images);
  if (cases.length === 0) return shots;
  const { chromium } = loadPlaywright();
  const dom = await serveDom(cases);
  // Chrome's own fake camera answers `getUserMedia` (a test pattern), and its permission prompt is accepted.
  const browser = await chromium.launch({
    executablePath: chromePath(),
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    for (const c of cases) {
      for (const width of c.widths) {
        const ctx = await browser.newContext({
          viewport: { width, height: c.height },
          deviceScaleFactor: SCALE,
          isMobile: width < 600,
          hasTouch: width < 600,
          colorScheme: c.scheme ?? 'light',
          permissions: ['camera'],
        });
        const page = await ctx.newPage();
        const url = (c.web.dom ? dom.urls.get(c.name) : c.web.url).replace(
          '{storybook}',
          options.storybook,
        );
        await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(c.web.wait ?? 1500);
        let t0 = Date.now();
        for (const step of c.web.steps ?? [{ shot: 'rest' }]) {
          if (step.click) {
            const target = step.click.selector
              ? page.locator(step.click.selector).first()
              : page.getByRole(step.click.role, { name: new RegExp(step.click.name, 'i') }).first();
            await target.click({ timeout: 8000 });
            t0 = Date.now();
          } else if (step.wait) {
            await page.waitForTimeout(step.wait);
          } else if (step.shot) {
            const due = t0 + (step.after ?? 0);
            if (Date.now() < due) await page.waitForTimeout(due - Date.now());
            shots.set(`${c.name}/${width}/${step.shot}`, await page.screenshot());
          }
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    dom.close();
  }
  return shots;
}

// ---- Android -------------------------------------------------------------------------------------------------

function adb(...argv) {
  const prefix = options.serial ? ['-s', options.serial] : [];
  return execFileSync(options.adb, [...prefix, ...argv], { encoding: 'utf8', maxBuffer: 1 << 28 });
}
function screencap() {
  const prefix = options.serial ? ['-s', options.serial] : [];
  return execFileSync(options.adb, [...prefix, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 1 << 28,
  });
}

const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const pascal = (name) => camel(name).replace(/^./, (c) => c.toUpperCase());

/** The app that holds every case's view: a route per case, opened by `parity://<case>`. */
function writeApp(cases, dir, scope = '') {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'Sources/Parity'), { recursive: true });
  writeFileSync(
    join(dir, 'Package.bloom'),
    `let package = Package(
  name: "Parity",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "24.5.0"),
  ],
  app: App(id: "${PACKAGE}", version: "0.1.0", build: 1, displayName: "Parity", schemes: ["parity"]),
  targets: [
    .app("Parity"),
  ]
)
`,
  );
  const routes = cases.map((c) => `  case ${camel(c.name)}`).join('\n');
  const arms = cases.map((c) => `      case .${camel(c.name)}: ${pascal(c.name)}Case()`).join('\n');
  writeFileSync(
    join(dir, 'Sources/Parity/App.bloom'),
    `public enum Route: Routable {\n  case index\n${routes}\n}\n\npublic struct App: View {\n  public var body: some View {\n    NavigationStack(root: Route.index) { route in\n      switch route {\n      case .index: Text("parity")\n${arms}\n      }\n    }${scope}\n  }\n}\n`,
  );
  for (const c of cases) {
    for (const file of readdirSync(c.dir).filter((f) => f.endsWith('.bloom'))) {
      cpSync(join(c.dir, file), join(dir, 'Sources/Parity', file));
    }
  }
}

function buildApk(cases, name = 'app', scope = '') {
  const dir = join(options.out, name);
  writeApp(cases, dir, scope);
  log(`building the Android app of ${cases.length} case(s)`);
  const run = (cmd, argv, cwd) => {
    const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit', env: process.env });
    if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
  };
  run(options.bloom, ['build', 'android', '--target', 'native', '--generate'], dir);
  run(
    process.env.GRADLE ?? 'gradle',
    ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
    join(dir, '.bloom/native/android'),
  );
  return join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk');
}

/**
 * The cases that share an app: its root is drawn in the colour recipe and scheme a case names (`preset`, `scheme`), so the
 * screen's own chrome (a toolbar, a bottom bar) is drawn in them too. One app, and one build, a group.
 */
function groupsOf(cases) {
  const groups = new Map();
  for (const c of cases) {
    const key = `${c.preset ?? ''}|${c.native?.scope === false ? '' : (c.scheme ?? '')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return [...groups].map(([key, members], i) => {
    const [preset, scheme] = key.split('|');
    const scope =
      (preset ? `\n    .colorPreset(.${camel(preset)})` : '') +
      (scheme ? `\n    .colorScope(.${scheme})` : '');
    return { members, scope, name: `app-${i}` };
  });
}

function insets() {
  const text = adb('shell', 'dumpsys', 'window');
  const find = (type) => {
    const m = text.match(
      new RegExp(
        `InsetsSource[^\\n]*type=${type}[^\\n]*frame=\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]`,
      ),
    );
    return m ? m.slice(1).map(Number) : [0, 0, 0, 0];
  };
  const status = find('statusBars');
  const nav = find('navigationBars');
  return { top: status[3], bottom: nav[3] - nav[1] };
}

async function captureAndroid(cases, apk) {
  const shots = new Map();
  const saved = {
    // Only the animator's clock is slowed: Compose reads it, and the window's own transitions stay as they are.
    scales: ['animator_duration_scale'].map((k) => [
      k,
      adb('shell', 'settings', 'get', 'global', k).trim(),
    ]),
  };
  const setScale = (value) => {
    for (const [k] of saved.scales) adb('shell', 'settings', 'put', 'global', k, String(value));
  };
  try {
    adb('install', '-r', apk);
    adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
    adb('shell', 'wm', 'density', String(DENSITY));
    const widths = [...new Set(cases.flatMap((c) => c.widths))];
    for (const width of widths) {
      const height = Math.max(
        ...cases.filter((c) => c.widths.includes(width)).map((c) => c.height),
      );
      // The window is the viewport plus the system bars, which are cropped from the capture.
      let bars = { top: 132, bottom: 63 };
      for (let pass = 0; pass < 2; pass++) {
        adb(
          'shell',
          'wm',
          'size',
          `${Math.round(width * SCALE)}x${Math.round(height * SCALE) + bars.top + bars.bottom}`,
        );
        await sleep(1500);
        bars = insets();
      }
      log(`${width} dp wide: system bars ${bars.top}px above, ${bars.bottom}px below`);
      for (const c of cases.filter((c) => c.widths.includes(width))) {
        const steps = c.native.steps ?? [{ shot: 'rest' }];
        setScale(steps.some((s) => s.after !== undefined) ? options.animationScale : 1);
        adb('shell', 'am', 'force-stop', PACKAGE);
        // A permission the case needs is the person's earlier answer (`native.grant`).
        for (const permission of c.native.grant ?? [])
          adb('shell', 'pm', 'grant', PACKAGE, permission);
        adb(
          'shell',
          'am',
          'start',
          '-W',
          '-a',
          'android.intent.action.VIEW',
          '-d',
          `parity://${c.name}`,
          PACKAGE,
        );
        await sleep(c.native.wait ?? 3000);
        let t0 = Date.now();
        // What a capture costs, so a shot is taken when it is half done.
        const started = Date.now();
        screencap();
        const latency = Date.now() - started;
        for (const step of steps) {
          if (step.tap) {
            if (process.env.PARITY_DEBUG)
              console.error(`tap ${JSON.stringify(step.tap)} bars ${JSON.stringify(bars)}`);
            adb(
              'shell',
              'input',
              'tap',
              String(Math.round(step.tap[0] * SCALE)),
              String(Math.round(step.tap[1] * SCALE + bars.top)),
            );
            t0 = Date.now();
          } else if (step.swipe) {
            const [x1, y1, x2, y2, ms = 300] = step.swipe;
            adb(
              'shell',
              'input',
              'swipe',
              ...[x1, y1, x2, y2].map((v, i) =>
                String(Math.round(v * SCALE) + (i % 2 ? bars.top : 0)),
              ),
              String(ms),
            );
            t0 = Date.now();
          } else if (step.wait) {
            await sleep(step.wait);
          } else if (step.shot) {
            const due =
              t0 +
              (step.after ?? 0) * (step.after === undefined ? 1 : options.animationScale) -
              latency / 2;
            if (Date.now() < due) await sleep(due - Date.now());
            if (process.env.PARITY_DEBUG)
              console.error(`shot ${step.shot} at +${Date.now() - t0} ms`);
            const full = decode(screencap());
            shots.set(
              `${c.name}/${width}/${step.shot}`,
              encode(
                crop(
                  full,
                  0,
                  bars.top,
                  full.width,
                  Math.max(1, full.height - bars.top - bars.bottom),
                ),
              ),
            );
          }
        }
      }
    }
  } finally {
    adb('shell', 'wm', 'size', 'reset');
    adb('shell', 'wm', 'density', 'reset');
    for (const [k, v] of saved.scales)
      adb('shell', 'settings', 'put', 'global', k, v === 'null' ? '1' : v);
  }
  return shots;
}

// ---- the report ----------------------------------------------------------------------------------------------

function report(webShots, nativeShots, cases) {
  const rows = [];
  const regions = new Map(cases.map((c) => [c.name, c.regions ?? []]));
  for (const [key, web] of webShots) {
    const native = nativeShots.get(key);
    if (!native) continue;
    const [name, width, shot] = key.split('/');
    const a = decode(web);
    const b = decode(native);
    const result = compare(a, b, options.tolerance);
    const dir = join(options.out, name, width);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `web-${shot}.png`), web);
    writeFileSync(join(dir, `android-${shot}.png`), native);
    writeFileSync(join(dir, `diff-${shot}.png`), encode(result.image));
    const trim = (i) => crop(i, 0, 0, result.width, result.height);
    writeFileSync(
      join(dir, `side-by-side-${shot}.png`),
      encode(sideBySide([trim(a), trim(b), result.image])),
    );
    rows.push({
      case: name,
      width: Number(width),
      shot,
      percent: Number(result.percent.toFixed(2)),
      meanError: Number((result.meanError * 100).toFixed(2)),
      sizes: `${a.width}x${a.height} / ${b.width}x${b.height}`,
      sizeMismatch: result.sizeMismatch,
      pass: result.percent <= options.threshold,
      image: join(dir, `side-by-side-${shot}.png`),
    });
    // The regions of the case (dp), each compared alone: what a fix is measured on.
    for (const region of regions.get(name) ?? []) {
      const [x, y, w, h] = [region.x, region.y, region.w, region.h].map((v) =>
        Math.round(v * SCALE),
      );
      const clip = (i) =>
        crop(
          i,
          Math.min(x, i.width - 1),
          Math.min(y, i.height - 1),
          Math.min(w, i.width - x),
          Math.min(h, i.height - y),
        );
      const part = compare(clip(a), clip(b), options.tolerance);
      writeFileSync(
        join(dir, `side-by-side-${shot}-${region.name}.png`),
        encode(sideBySide([clip(a), clip(b), part.image])),
      );
      rows.push({
        case: name,
        width: Number(width),
        shot: `${shot}:${region.name}`,
        percent: Number(part.percent.toFixed(2)),
        meanError: Number((part.meanError * 100).toFixed(2)),
        sizes: `${w}x${h}`,
        sizeMismatch: false,
        pass: part.percent <= options.threshold,
        image: join(dir, `side-by-side-${shot}-${region.name}.png`),
      });
    }
  }
  const lines = [
    `# Visual parity (${new Date().toISOString().slice(0, 10)}): threshold ${options.threshold}%, tolerance ${options.tolerance}/255`,
    '',
    '| case | width | shot | differing pixels | mean error | sizes web / android | |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.case} | ${r.width} | ${r.shot} | ${r.percent}% | ${r.meanError}% | ${r.sizes}${r.sizeMismatch ? ' (differ)' : ''} | ${r.pass ? 'ok' : 'OVER'} |`,
    ),
    '',
  ];
  writeFileSync(join(options.out, 'report.md'), lines.join('\n'));
  writeFileSync(join(options.out, 'report.json'), JSON.stringify(rows, null, 2));
  return rows;
}

const cases = loadCases();
if (cases.length === 0) throw new Error(`no case in ${options.cases}`);
mkdirSync(options.out, { recursive: true });
log('capturing the web');
const web = await captureWeb(cases);
const native = new Map();
for (const group of groupsOf(cases)) {
  const apk =
    options.apk ||
    (options.build
      ? buildApk(group.members, group.name, group.scope)
      : join(
          options.out,
          group.name,
          '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk',
        ));
  log(`capturing Android: ${group.members.map((c) => c.name).join(', ')}`);
  for (const [key, shot] of await captureAndroid(group.members, apk)) native.set(key, shot);
}
const rows = report(web, native, cases);
for (const r of rows)
  console.log(
    `${r.pass ? 'ok  ' : 'OVER'} ${r.case} ${r.width} ${r.shot}: ${r.percent}% differ (mean error ${r.meanError}%)`,
  );
log(`report: ${join(options.out, 'report.md')}`);
process.exit(rows.every((r) => r.pass) ? 0 : 1);
