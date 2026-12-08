// `bloom dev web` in a real browser: save a `.bloom` file, see the page change at once with the
// app's state kept, the error overlay on a mistake, the inspector's origins and the cost of a
// change. Run by `node test/dev-web.browser.mjs` with a built `bloom` (`BLOOM_BIN`, else
// `target/debug/bloom` of this crate's workspace) and Playwright's Chromium: `BLOOM_PLAYWRIGHT_FROM`
// is a directory whose `node_modules` has `playwright` (else it is resolved as usual). Without
// either, it says so and passes (exit 0), so a machine with no browser does not fail the suite.
//
//   node test/dev-web.browser.mjs            runs and checks
//   node test/dev-web.browser.mjs --report   also prints the latency of each change

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const report = process.argv.includes('--report');
const bin =
  process.env.BLOOM_BIN ??
  path.resolve(process.env.CARGO_TARGET_DIR ?? path.join(here, '../target'), 'debug/bloom');
if (!fs.existsSync(bin)) {
  console.log(`dev-web.browser: no bloom at ${bin} (BLOOM_BIN): skipped`);
  process.exit(0);
}
let chromium;
try {
  const from = process.env.BLOOM_PLAYWRIGHT_FROM;
  ({ chromium } = createRequire(from ? path.join(from, 'package.json') : import.meta.url)(
    'playwright',
  ));
} catch {
  console.log('dev-web.browser: no playwright (BLOOM_PLAYWRIGHT_FROM): skipped');
  process.exit(0);
}

// ---- the project -------------------------------------------------------------------------------

const dir = fs.mkdtempSync(
  path.join(
    process.env.CLAUDE_JOB_DIR ? path.join(process.env.CLAUDE_JOB_DIR, 'tmp') : os.tmpdir(),
    'bloom-dev-web-',
  ),
);
const file = (p) => path.join(dir, p);
const write = (p, text) => {
  fs.mkdirSync(path.dirname(file(p)), { recursive: true });
  fs.writeFileSync(file(p), text);
};

const APP = (title, extra = '') => `import Bloom
import ProbeKit

public struct App: View {
  public var body: some View {
    VStack(spacing: .md) {
      Text("${title}")
      Counter()
      Notes()
      ${extra}
      Tall()
    }
    .padding(.lg)
  }
}
`;
const COUNTER = (label) => `import Bloom

public struct Counter: View {
  @State private var count = 0

  public init() {}

  public var body: some View {
    HStack(spacing: .sm) {
      Text("${label}: \\(count)")
      Button("Add") { count += 1 }
    }
  }
}
`;
const NOTES = (echo, style = '') => `import Bloom

public struct Notes: View {
  @State private var note = ""

  public init() {}

  public var body: some View {
    VStack(spacing: .sm) {
      TextField($note, "Write a note")
      Text("${echo}: \\(note)")${style}
    }
  }
}
`;
const TALL = `import Bloom

public struct Tall: View {
  public init() {}

  public var body: some View {
    ScrollView {
      VStack(spacing: .xs) {
        ForEach(Array(0..<60)) { i in
          Text("Row \\(i)")
        }
      }
    }
    .frame(height: "160")
  }
}
`;
write(
  'Package.bloom',
  `let package = Package(
  name: "Probe",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "24.5.0"),
  ],
  targets: [
    .app("Probe", dependencies: ["ProbeKit"]),
    .module("ProbeKit"),
  ]
)
`,
);
write('Sources/Probe/App.bloom', APP('Probe title'));
write('Sources/ProbeKit/Counter.bloom', COUNTER('Count'));
write('Sources/ProbeKit/Notes.bloom', NOTES('Echo'));
write('Sources/ProbeKit/Tall.bloom', TALL);

// ---- the server --------------------------------------------------------------------------------

const port = 18000 + Math.floor(Math.random() * 1000);
const server = spawn(bin, ['dev', 'web', '--port', String(port)], {
  cwd: dir,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));
const stop = async () => {
  server.kill();
  await new Promise((r) => setTimeout(r, 50));
  fs.rmSync(dir, { recursive: true, force: true });
};
process.on('exit', () => {
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});
for (let i = 0; i < 200 && !serverLog.includes('the page is at'); i++)
  await new Promise((r) => setTimeout(r, 50));
assert.ok(serverLog.includes('the page is at'), `the server did not start:\n${serverLog}`);
const url = `http://localhost:${port}/`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));

// ---- helpers -----------------------------------------------------------------------------------

/** Saves `files`, and resolves with the milliseconds until `check` is true in the page (DOM, then painted). */
async function change(files, check, arg) {
  const seen = page.evaluate(
    ([source, arg]) =>
      new Promise((resolve) => {
        const fn = new Function('arg', `return (${source})(arg)`);
        const done = () => {
          if (!fn(arg)) return false;
          const dom = Date.now();
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve({ dom, painted: Date.now() })),
          );
          return true;
        };
        if (done()) return;
        const observer = new MutationObserver(() => done() && observer.disconnect());
        observer.observe(document.documentElement, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
        });
        setTimeout(() => resolve({ timeout: true }), 8000);
      }),
    [check.toString(), arg],
  );
  await new Promise((r) => setTimeout(r, 30));
  const saved = Date.now();
  for (const [p, text] of Object.entries(files)) write(p, text);
  const result = await seen;
  assert.ok(
    !result.timeout,
    `the change never reached the page: ${Object.keys(files)}\n${serverLog}`,
  );
  return { dom: result.dom - saved, painted: result.painted - saved };
}

const state = () =>
  page.evaluate(() => {
    const field = document.querySelector('input,textarea');
    const scroller = (() => {
      let e = [...document.querySelectorAll('*')].find(
        (x) => x.children.length === 0 && x.textContent === 'Row 0',
      );
      while (e && !(e.scrollHeight > e.clientHeight + 40)) e = e.parentElement;
      return e;
    })();
    return {
      marker: window.__marker,
      field: field?.value,
      scroll: scroller?.scrollTop,
      text: document.body.innerText,
    };
  });

// ---- the flow ----------------------------------------------------------------------------------

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => document.body.innerText.includes('Probe title'));
await page.evaluate(() => (window.__marker = 'same page'));
const add = page.getByRole('button', { name: 'Add' });
for (let i = 0; i < 3; i++) await add.click();
await page.getByPlaceholder('Write a note').fill('hello');
await page.evaluate(() => {
  const scroller = (() => {
    let e = [...document.querySelectorAll('*')].find(
      (x) => x.children.length === 0 && x.textContent === 'Row 0',
    );
    while (e && !(e.scrollHeight > e.clientHeight + 40)) e = e.parentElement;
    return e;
  })();
  scroller.scrollTop = 200;
});
let s = await state();
assert.match(s.text, /Count: 3/);
assert.equal(s.field, 'hello');
assert.equal(s.scroll, 200);

// The inspector's origins: every drawn node knows where it is written.
const origins = await page.evaluate(() =>
  [...document.querySelectorAll('[data-bloom-src]')].map(
    (e) => `${e.dataset.bloomView} ${e.dataset.bloomSrc}`,
  ),
);
assert.ok(
  origins.some(
    (o) => o.startsWith('Counter ') && /Sources\/ProbeKit\/Counter\.bloom:\d+:\d+$/.test(o),
  ),
  origins.join('\n'),
);
assert.ok(
  origins.some((o) => /^App Sources\/Probe\/App\.bloom:6:5$/.test(o)),
  origins.join('\n'),
);

const changes = [];
const keep = async (name, files, check, arg, expect = {}) => {
  const ms = await change(files, check, arg);
  const now = await state();
  assert.equal(now.marker, 'same page', `${name}: the page reloaded`);
  assert.equal(now.field, 'hello', `${name}: the text in the field was lost`);
  assert.equal(now.scroll, 200, `${name}: the scroll was lost`);
  assert.match(now.text, /Count: 3|Total: 3/, `${name}: the counter's state was lost`);
  for (const [k, v] of Object.entries(expect)) assert.match(now.text, v, `${name}: ${k}`);
  changes.push({ name, ...ms });
};
const text = (needle) => [(n) => document.body.innerText.includes(n), needle];

await keep('text: title A', { 'Sources/Probe/App.bloom': APP('Probe A') }, ...text('Probe A'));
await keep('text: title B', { 'Sources/Probe/App.bloom': APP('Probe B') }, ...text('Probe B'));
await keep(
  'text: counter label',
  { 'Sources/ProbeKit/Counter.bloom': COUNTER('Total') },
  ...text('Total: 3'),
);
await keep(
  'text: echo label',
  { 'Sources/ProbeKit/Notes.bloom': NOTES('Said') },
  ...text('Said: hello'),
);
await page.evaluate(() => {
  const e = [...document.querySelectorAll('*')].find(
    (x) => x.children.length === 0 && x.textContent === 'Said: hello',
  );
  window.__color = getComputedStyle(e).color;
});
await keep(
  'style: muted echo',
  { 'Sources/ProbeKit/Notes.bloom': NOTES('Said', '\n      .foregroundStyle(.muted)') },
  (n) => {
    const e = [...document.querySelectorAll('*')].find(
      (x) => x.children.length === 0 && x.textContent === 'Said: hello',
    );
    return !!e && getComputedStyle(e).color !== window.__color;
  },
  null,
);
await keep(
  'style: bigger padding',
  { 'Sources/Probe/App.bloom': APP('Probe B').replace('.padding(.lg)', '.padding(.xl)') },
  () => {
    const e = document.querySelector('[data-bloom-view="App"]');
    return !!e && parseFloat(getComputedStyle(e).paddingTop) > 16;
  },
);
await keep(
  'style: title font',
  {
    'Sources/Probe/App.bloom': APP('Probe B')
      .replace('.padding(.lg)', '.padding(.xl)')
      .replace('Text("Probe B")', 'Text("Probe B").font(.title2)'),
  },
  () => {
    const e = [...document.querySelectorAll('*')].find(
      (x) => x.children.length === 0 && x.textContent === 'Probe B',
    );
    return !!e && parseFloat(getComputedStyle(e).fontSize) > 18;
  },
);
const BIG = (extra) =>
  APP('Probe B', extra)
    .replace('.padding(.lg)', '.padding(.xl)')
    .replace('Text("Probe B")', 'Text("Probe B").font(.title2)');
await keep(
  'new view: Badge',
  {
    'Sources/ProbeKit/Badge.bloom':
      'import Bloom\n\npublic struct Badge: View {\n  public init() {}\n\n  public var body: some View {\n    Text("Badge one")\n  }\n}\n',
    'Sources/Probe/App.bloom': BIG('Badge()'),
  },
  ...text('Badge one'),
);
await keep(
  'new view: edit Badge',
  {
    'Sources/ProbeKit/Badge.bloom':
      'import Bloom\n\npublic struct Badge: View {\n  public init() {}\n\n  public var body: some View {\n    Text("Badge two")\n  }\n}\n',
  },
  ...text('Badge two'),
);
await keep(
  'new view: Badge uses Stamp',
  {
    'Sources/ProbeKit/Stamp.bloom':
      'import Bloom\n\npublic struct Stamp: View {\n  public init() {}\n\n  public var body: some View {\n    Text("Stamped")\n  }\n}\n',
    'Sources/ProbeKit/Badge.bloom':
      'import Bloom\n\npublic struct Badge: View {\n  public init() {}\n\n  public var body: some View {\n    VStack {\n      Text("Badge two")\n      Stamp()\n    }\n  }\n}\n',
  },
  ...text('Stamped'),
);

// A mistake: the overlay names the file and the line, the page keeps its last good build, and
// fixing it closes the overlay and applies the change.
const overlaySaved = Date.now();
write('Sources/ProbeKit/Counter.bloom', COUNTER('Total').replace('Button("Add")', 'Buton("Add")'));
await page.waitForSelector('#bloom-dev-overlay', { timeout: 8000 });
const overlayMs = Date.now() - overlaySaved;
const overlay = await page.locator('#bloom-dev-overlay').innerText();
assert.match(overlay, /Sources\/ProbeKit\/Counter\.bloom:\d+:\d+/, overlay);
assert.match(overlay, /last good build/, overlay);
s = await state();
assert.match(s.text, /Total: 3/, 'the page kept its last good build');
const fixSaved = Date.now();
write('Sources/ProbeKit/Counter.bloom', COUNTER('Sum'));
await page.waitForFunction(() => document.body.innerText.includes('Sum: 3'), null, {
  timeout: 8000,
});
const fixMs = Date.now() - fixSaved;
await page.waitForFunction(() => !document.querySelector('#bloom-dev-overlay'));
s = await state();
assert.equal(s.marker, 'same page');
assert.equal(s.field, 'hello');

// What cannot be applied in place reloads, and the page comes back where it was.
const before = await page.evaluate(() => performance.timeOrigin);
const reloadSaved = Date.now();
write(
  'Package.bloom',
  fs.readFileSync(file('Package.bloom'), 'utf8').replace('"Probe"', '"Probe"') + '\n// touched\n',
);
await page.waitForFunction((t) => performance.timeOrigin !== t, before, { timeout: 15000 });
await page.waitForFunction(() => document.body.innerText.includes('Sum:'), null, {
  timeout: 15000,
});
const reloadMs = Date.now() - reloadSaved;
await page.waitForFunction(() => document.querySelector('input')?.value === 'hello', null, {
  timeout: 5000,
});

// Alt+click opens a node's source in the editor, with the inspector off.
await page.waitForFunction(() => document.documentElement.dataset.bloomInspector === 'off');
await page.evaluate(() => {
  window.__opened = [];
  window.open = (u) => void window.__opened.push(u);
});
await page
  .locator('[data-bloom-view="Counter"]')
  .first()
  .click({ modifiers: ['Alt'], position: { x: 4, y: 4 } });
await page.waitForFunction(() => window.__opened.length > 0);
const opened = await page.evaluate(() => window.__opened[0]);
assert.match(opened, /^vscode:\/\/file\/.+\/Sources\/ProbeKit\/Counter\.bloom:\d+:\d+$/, opened);
assert.ok(
  opened.includes(dir) || opened.includes(fs.realpathSync(dir)),
  `the file is under the project: ${opened}`,
);

// The inspector: Alt+Shift+I, hover shows the view and its origin, the panel lists the views and state.
await page.keyboard.press('Alt+Shift+KeyI');
await page.waitForFunction(() => document.documentElement.dataset.bloomInspector === 'on');
const target = page.locator('[data-bloom-view="Counter"]').first();
await target.hover();
const tag = await page.locator('#bloom-inspector').innerText();
assert.match(tag, /Counter/, tag);
assert.match(tag, /Sources\/ProbeKit\/Counter\.bloom:\d+:\d+/, tag);
assert.match(tag, /\d+ × \d+/, tag);
await target.click({ trial: false, position: { x: 4, y: 4 }, noWaitAfter: true }).catch(() => {});
await page.waitForFunction(() =>
  document.querySelector('#bloom-inspector-panel')?.innerText.includes('State'),
);
const panel = await page.locator('#bloom-inspector-panel').innerText();
assert.match(panel, /Views/, panel);
assert.match(panel, /count\s+0|count\s+\d/, panel);
await page.keyboard.press('Alt+Shift+KeyI');
await page.waitForFunction(() => document.documentElement.dataset.bloomInspector === 'off');

assert.deepEqual(problems, [], `the page reported errors:\n${problems.join('\n')}`);
await browser.close();
await stop();

if (report) {
  const col = (n) => String(n).padStart(5);
  console.log('change                                 DOM   painted (ms from save)');
  for (const c of changes) console.log(`${c.name.padEnd(36)} ${col(c.dom)}   ${col(c.painted)}`);
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  console.log(
    `median of ${changes.length}: DOM ${median(changes.map((c) => c.dom))} ms, painted ${median(changes.map((c) => c.painted))} ms`,
  );
  console.log(
    `error overlay: ${overlayMs} ms; fix: ${fixMs} ms; full reload on Package.bloom: ${reloadMs} ms`,
  );
}
console.log('dev-web.browser: ok');
