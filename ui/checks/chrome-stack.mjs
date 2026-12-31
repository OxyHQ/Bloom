// node chrome-stack.mjs <dist> : the top chrome stack (ADR 0020) in a browser, every combination: the toolbar alone; the toolbar and a strip pinned at its foot; the toolbar,
// content above the strip and a composer under it; the strip folded and unfolded (Home's logo); at rest and scrolled; a pull the toolbar's own view draws; a sheet that holds
// a screen. It reads what is drawn: the toolbar's fill (its ::after) and edge (its ::before), the strip's own fill, the stack's height (a row's scroll margin, the floating
// pill's line), the content's place during a pull, and the grabber's place in the sheet's chrome. Inset tabs share a tint with the toolbar. Scrolling fills both and folding restores the toolbar's edge.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
// BLOOM_CHECK_REQUIRE: a package.json beside a `playwright-core` (the CI job installs one); BLOOM_CHECK_CHROME: a browser executable (none: Playwright's own).
const require = createRequire(
  process.env.BLOOM_CHECK_REQUIRE ?? '/Users/nate/Developer/OxyHQ/Gemies/package.json',
);
const { chromium } = require('playwright-core');
const exe =
  process.env.BLOOM_CHECK_CHROME ??
  globSync(
    '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  )[0];
const dist = process.argv[2];
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};
const server = http
  .createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(dist, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  })
  .listen(0);
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
const near = (a, b, by = 1) => a !== null && b !== null && Math.abs(a - b) <= by;

for (const [w, h] of [
  [1280, 800],
  [390, 844],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1000);
  const tag = `${w}x${h}`;
  // What the main screen's chrome draws now.
  const read = () =>
    p.evaluate(() => {
      const screen = [...document.querySelectorAll('.bl-top-toolbar-screen')].find(
        (s) => !s.closest('.bl-dialog') && s.querySelector(':scope > .bl-top-toolbar'),
      );
      const toolbar = screen?.querySelector(':scope > .bl-top-toolbar');
      const strip = screen?.querySelector('.bl-vlist-row[data-pinned] > [data-sticky="top"]');
      // A computed color-mix can serialize as color(srgb … / 0.65), rgb() or oklab().
      // Read the browser's actual alpha, including the endpoints of the scroll animation.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const alpha = (element, pseudo = null) => {
        if (!element) return null;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = getComputedStyle(element, pseudo).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
      };
      const box = (e) => {
        const r = e?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, height: r.height } : null;
      };
      const firstRow = [
        ...(screen?.querySelectorAll('.bl-vlist-body > .bl-vlist-row:not([data-pinned])') ?? []),
      ].find((r) => r.getBoundingClientRect().height > 0);
      const pill = screen?.querySelector('.bl-vlist-floating > *');
      // The stack's height as CSS has it (`--bl-chrome-stack`), resolved to a length by a probe in the screen's content.
      const viewport = screen?.querySelector(':scope > .bl-top-toolbar-viewport');
      let probe = viewport?.querySelector(':scope > .chrome-stack-probe');
      if (viewport && !probe) {
        probe = document.createElement('div');
        probe.className = 'chrome-stack-probe';
        probe.style.cssText = 'position:relative;height:0;top:var(--bl-chrome-stack)';
        viewport.append(probe);
      }
      // The gradient stays underneath the fill to avoid a dip in coverage during docking.
      // Measure the fill's painted alpha and the share of the scroll effect still visible through it.
      const cover = getComputedStyle(toolbar, '::after');
      const gradient = getComputedStyle(toolbar, '::before');
      const coversEdge =
        cover.content !== 'none' &&
        cover.display !== 'none' &&
        cover.visibility === 'visible' &&
        Number(cover.zIndex) >= Number(gradient.zIndex) &&
        cover.top === '0px' &&
        cover.bottom === '0px';
      const fill = coversEdge ? Number(cover.opacity) * alpha(toolbar, '::after') : 0;
      const progress = Number(
        getComputedStyle(toolbar).getPropertyValue('--bl-edge-progress') || 1,
      );
      const edge = gradient.backgroundImage === 'none' ? 0 : Number(gradient.opacity) * progress;
      return {
        fill,
        edge: edge * (1 - fill),
        progress,
        stripFill: alpha(strip),
        hasPrefix: Boolean(screen?.querySelector('[data-stack-prefix]')),
        live: strip?.hasAttribute('data-stack-live') ?? false,
        held: screen?.style.getPropertyValue('--bl-stack-pinned') ?? '',
        margin: probe ? parseFloat(getComputedStyle(probe).top) : null,
        toolbar: box(toolbar),
        strip: box(strip),
        row: box(firstRow),
        pill: box(pill),
        scrolled:
          (document.scrollingElement?.scrollTop ?? 0) +
          [...document.querySelectorAll('*')].reduce((n, e) => n + (e.scrollTop || 0), 0),
      };
    });
  const scrollTo = async (y) => {
    await p.evaluate((y) => {
      const s = document.scrollingElement;
      const panes = [...document.querySelectorAll('*')].filter(
        (e) =>
          e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      );
      for (const e of [s, ...panes]) if (e) e.scrollTop = y;
    }, y);
    await p.waitForTimeout(400);
    return read();
  };
  const go = async (label) => {
    await p.click(`[aria-label="${label}"]`);
    await p.waitForTimeout(500);
  };
  const state = (s) =>
    JSON.stringify({ ...s, toolbar: undefined, row: undefined, pill: undefined });

  // The reading edge belongs to the toolbar. Until the strip docks, the two
  // backgrounds stay transparent. The edge ramps to the same 65% as a single bar.
  const undocked = (s) => s.fill < 0.05 && near(s.stripFill, s.fill, 0.01) && !s.hasPrefix;
  const readingEdge = (s) => near(s.progress, 0.65, 0.01) && near(s.edge, 0.65, 0.01);
  // Content scrolling underneath fills both layers.
  await go('go-tabs');
  let s = await scrollTo(0);
  check(
    `${tag} toolbar + tabs, at rest: transparent without a scroll edge`,
    undocked(s) && s.edge < 0.05,
    state(s),
  );
  check(
    `${tag} toolbar + tabs, at rest: the strip is live at the toolbar's foot`,
    s.live && near(s.strip?.top, s.toolbar.bottom),
    state(s),
  );
  check(
    `${tag} toolbar + tabs: the stack holds the strip's height`,
    s.strip && near(parseFloat(s.held), s.strip.height),
    state(s),
  );
  s = await scrollTo(600);
  check(
    `${tag} toolbar + tabs, scrolled: the toolbar is filled, its edge gone`,
    s.fill > 0.95 && s.edge < 0.05,
    state(s),
  );
  check(`${tag} toolbar + tabs, scrolled: the strip is filled`, s.stripFill > 0.95, state(s));
  check(
    `${tag} toolbar + tabs, scrolled: the strip is held at the toolbar's foot`,
    s.strip && near(s.strip.top, s.toolbar.bottom),
    JSON.stringify(s),
  );
  check(
    `${tag} toolbar + tabs: the stack's height is the toolbar's foot and the strip (a row's scroll margin ${s.margin})`,
    s.strip && near(s.margin, s.toolbar.bottom + s.strip.height, 2),
    JSON.stringify(s),
  );
  check(
    `${tag} toolbar + tabs, scrolled: the pill hangs at the stack's foot`,
    s.pill && near(s.pill.top, s.strip.bottom),
    JSON.stringify(s),
  );

  // Folded (Home's logo tap) at rest: nothing is beneath, nothing is held.
  await scrollTo(0);
  await go('fold');
  s = await read();
  check(
    `${tag} tabs folded, at rest: the toolbar is transparent (Home's logo tap)`,
    s.fill < 0.05 && s.edge < 0.05,
    state(s),
  );
  check(`${tag} tabs folded: the stack holds nothing`, s.held === '' && !s.live, state(s));
  s = await scrollTo(600);
  check(
    `${tag} tabs folded, scrolled: the toolbar's edge, never the opaque fill`,
    s.fill < 0.05 && readingEdge(s),
    state(s),
  );
  check(
    `${tag} tabs folded: the stack's height is the toolbar's foot`,
    near(s.margin, s.toolbar.bottom, 2),
    JSON.stringify(s),
  );
  await go('fold');
  s = await read();
  check(
    `${tag} tabs unfolded again, scrolled: filled`,
    s.fill > 0.95 && s.stripFill > 0.95 && s.live,
    state(s),
  );

  // A pull the toolbar's own view draws: the stack's foot moves down and the content with it, then both come back.
  s = await scrollTo(0);
  const rest = s.row?.top ?? null;
  const restFoot = s.toolbar.bottom;
  // A trackpad's scroll up past the top, 6 events in one go (a pull ends once no wheel event has come for 160 ms), read in the next frame.
  await p.evaluate(async () => {
    const list = [...document.querySelectorAll('.bl-vlist')].find(
      (l) => l.getBoundingClientRect().height > 0,
    );
    for (let i = 0; i < 6; i++)
      list.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }));
    await new Promise((r) => requestAnimationFrame(() => r()));
  });
  const pulled = await read();
  const stretch = pulled.toolbar.bottom - restFoot;
  check(
    `${tag} a pull stretches the stack (${stretch.toFixed(1)})`,
    stretch > 4,
    JSON.stringify(pulled),
  );
  check(
    `${tag} a pull moves the content with the stack: its offset equals the stretch (${((pulled.row?.top ?? 0) - rest).toFixed(1)} for ${stretch.toFixed(1)})`,
    near((pulled.row?.top ?? 0) - rest, stretch),
    JSON.stringify(pulled),
  );
  await p.waitForTimeout(900);
  const back = await read();
  check(
    `${tag} the pull let go: the stack and the content are back (${((back.row?.top ?? 0) - rest).toFixed(1)})`,
    near(back.row?.top, rest) && near(back.toolbar.bottom, restFoot),
    JSON.stringify(back),
  );

  // The toolbar alone.
  await go('go-toolbar');
  s = await scrollTo(0);
  check(`${tag} toolbar only, at rest: transparent`, s.fill < 0.05 && s.edge < 0.05, state(s));
  s = await scrollTo(600);
  check(
    `${tag} toolbar only, scrolled: its edge, no opaque fill`,
    s.fill < 0.05 && readingEdge(s),
    state(s),
  );
  check(
    `${tag} toolbar only: the stack's height is the toolbar's foot`,
    near(s.margin, s.toolbar.bottom, 2),
    JSON.stringify(s),
  );

  // The toolbar, content above the strip, the strip and the composer.
  await go('go-content');
  s = await scrollTo(0);
  check(
    `${tag} toolbar + content + tabs, at rest: no extra fill over the content`,
    undocked(s) && s.edge < 0.05,
    state(s),
  );
  const under = s.strip.top - s.toolbar.bottom;
  s = await scrollTo(Math.max(30, under - 40));
  check(
    `${tag} toolbar + content + tabs, the content under the toolbar: its edge, the strip not held yet`,
    undocked(s) && readingEdge(s) && s.strip.top > s.toolbar.bottom,
    state(s),
  );
  s = await scrollTo(under + 400);
  check(
    `${tag} toolbar + content + tabs, the strip held: filled`,
    s.fill > 0.95 && s.edge < 0.05 && s.stripFill > 0.95,
    state(s),
  );

  // A sheet that holds a screen: the grabber is the first member of that screen's stack, inside its toolbar's box; the content starts under the whole.
  await go('open-sheet');
  await p.waitForTimeout(800);
  const sheet = await p.evaluate(() => {
    const panel = document.querySelector('.bl-dialog');
    const toolbar = panel?.querySelector(
      '.bl-sheet-content .bl-top-toolbar-screen > .bl-top-toolbar',
    );
    const grabber = panel?.querySelector('.bl-top-toolbar-grabber');
    const bare = panel?.querySelector(':scope > .bl-sheet-toolbar');
    const row = panel?.querySelector('.bl-sheet-content .bl-top-toolbar-viewport .bl-text');
    const box = (e) => {
      const r = e?.getBoundingClientRect();
      return r ? { top: r.top, bottom: r.bottom } : null;
    };
    const before = toolbar ? getComputedStyle(toolbar, '::before') : null;
    return {
      toolbar: box(toolbar),
      grabber: box(grabber),
      row: box(row),
      grabberInToolbar: !!toolbar && !!grabber && toolbar.contains(grabber),
      bareShown: !!bare && getComputedStyle(bare).display !== 'none',
      edgeTop: before ? before.top : null,
    };
  });
  check(
    `${tag} sheet: the grabber is in the screen toolbar's box, one chrome`,
    sheet.grabberInToolbar && !sheet.bareShown,
    JSON.stringify(sheet),
  );
  check(
    `${tag} sheet: the grabber is the chrome's top, the toolbar's edge layer from that top`,
    sheet.toolbar &&
      sheet.grabber &&
      near(sheet.grabber.top, sheet.toolbar.top) &&
      sheet.edgeTop === '0px',
    JSON.stringify(sheet),
  );
  check(
    `${tag} sheet: the content starts at the chrome's foot, so the fade starts there and never under the grabber`,
    sheet.toolbar && sheet.row && sheet.row.top >= sheet.toolbar.bottom - 1,
    JSON.stringify(sheet),
  );
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
