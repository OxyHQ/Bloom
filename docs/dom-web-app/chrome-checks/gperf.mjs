// bun gperf.mjs [label] : layout reads, observer callbacks and long tasks per interaction on the served app (the web's "no measuring" principle)
import { createRequire } from 'node:module';
import { globSync, writeFileSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const label = process.argv[2] ?? 'run';
const b = await chromium.launch({ executablePath: exe });
const INSTRUMENT = () => {
  const c = (window.__perf = {
    gbcr: 0,
    gcs: 0,
    reads: 0,
    ro: 0,
    raf: 0,
    mo: 0,
    long: [],
    scrollEvents: 0,
  });
  const g = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    c.gbcr++;
    return g.call(this);
  };
  const gs = window.getComputedStyle;
  window.getComputedStyle = function (...a) {
    c.gcs++;
    return gs.apply(this, a);
  };
  for (const [proto, names] of [
    [HTMLElement.prototype, ['offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft']],
    [Element.prototype, ['clientWidth', 'clientHeight', 'scrollHeight', 'scrollWidth']],
  ])
    for (const n of names) {
      const d = Object.getOwnPropertyDescriptor(proto, n);
      if (d?.get)
        Object.defineProperty(proto, n, {
          ...d,
          get() {
            c.reads++;
            return d.get.call(this);
          },
        });
    }
  const RO = window.ResizeObserver;
  window.ResizeObserver = class extends RO {
    constructor(cb) {
      super((...a) => {
        c.ro++;
        return cb(...a);
      });
    }
  };
  const MO = window.MutationObserver;
  window.MutationObserver = class extends MO {
    constructor(cb) {
      super((...a) => {
        c.mo++;
        return cb(...a);
      });
    }
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) =>
    raf((t) => {
      c.raf++;
      return f(t);
    });
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) c.long.push(Math.round(e.duration));
    }).observe({ entryTypes: ['longtask'] });
  } catch {}
};
const snap = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__perf)));
const reset = (p) =>
  p.evaluate(() => {
    const c = window.__perf;
    c.gbcr = c.gcs = c.reads = c.ro = c.raf = c.mo = 0;
    c.long = [];
  });
const diff = async (p, name, act) => {
  await p.waitForTimeout(600);
  await reset(p);
  await act();
  await p.waitForTimeout(900);
  const s = await snap(p);
  const row = {
    scenario: name,
    gBCR: s.gbcr,
    getComputedStyle: s.gcs,
    layoutReads: s.reads,
    roCallbacks: s.ro,
    moCallbacks: s.mo,
    rafCallbacks: s.raf,
    longTasks: s.long.length,
    longestMs: Math.max(0, ...s.long),
  };
  console.log(JSON.stringify(row));
  return row;
};
const rows = [];
const open = async (w, route) => {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, colorScheme: 'dark' });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true');
  });
  await p.addInitScript(INSTRUMENT);
  await p.goto('http://localhost:4317' + route);
  await p.waitForTimeout(3000);
  return { p, ctx };
};
{
  // a conversation: scroll the list, hover rows
  const { p, ctx } = await open(1280, '/@pepe');
  rows.push(await diff(p, 'idle conversation (1.5s)', () => p.waitForTimeout(600)));
  rows.push(
    await diff(p, 'scroll the list 20 wheel steps', async () => {
      await p.mouse.move(760, 400);
      for (let i = 0; i < 20; i++) {
        await p.mouse.wheel(0, -60);
        await p.waitForTimeout(16);
      }
    }),
  );
  rows.push(
    await diff(p, 'hover 6 rows of the thread', async () => {
      for (let i = 0; i < 6; i++) {
        await p.mouse.move(600 + i * 20, 250 + i * 60);
        await p.waitForTimeout(40);
      }
    }),
  );
  rows.push(
    await diff(p, 'fold and unfold the sidebar', async () => {
      await p.click('button[aria-label="Collapse sidebar"]');
      await p.waitForTimeout(500);
      await p.click('.bl-top-toolbar-leading button');
    }),
  );
  rows.push(
    await diff(p, 'open the title (gemie page)', async () => {
      const r = await p.evaluate(() => {
        const bar = [...document.querySelectorAll('.bl-chat-pane .bl-top-toolbar')].find(
          (t) => !t.hasAttribute('data-empty') && t.getBoundingClientRect().height > 0,
        );
        const rc = bar.querySelector('.bl-top-toolbar-title').getBoundingClientRect();
        return [rc.x + rc.width / 2, rc.y + 30];
      });
      await p.mouse.click(r[0], r[1]);
    }),
  );
  await ctx.close();
}
{
  // the home: the deck and the composer
  const { p, ctx } = await open(1280, '/');
  rows.push(
    await diff(p, 'open the deck (click the cover)', () =>
      p.evaluate(() => document.querySelector('.bl-suggestion-summary').click()),
    ),
  );
  await ctx.close();
}
{
  const { p, ctx } = await open(1280, '/');
  rows.push(
    await diff(p, 'focus the composer, open the mode menu, choose', async () => {
      await p.click('textarea');
      await p.waitForTimeout(400);
      await p.click('.bl-focus-composer button[aria-label^="Power"]');
      await p.waitForTimeout(500);
      await p
        .getByRole('menuitem', { name: 'Medium' })
        .or(p.getByRole('menuitemradio', { name: 'Medium' }))
        .first()
        .click()
        .catch(() => {});
    }),
  );
  await ctx.close();
}
{
  const { p, ctx } = await open(390, '/@pepe');
  rows.push(
    await diff(p, '390: open the reveal drawer', () =>
      p.click(
        '.bl-chat-pane .bl-top-toolbar-leading button:not([aria-label="Back"]) >> visible=true',
      ),
    ),
  );
  await ctx.close();
}
writeFileSync(`/tmp/gperf-${label}.json`, JSON.stringify(rows, null, 1));
await b.close();
