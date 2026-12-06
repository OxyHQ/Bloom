// Renders one page in one state and extracts every visible element: box, own text, computed style,
// markup class and (in a build that keeps function names) the React components that own it.
//
//   import { launch, extractPage } from './extract.mjs'
//
// Playwright is not a dependency of the codemod: it is read from PARITY_PLAYWRIGHT (a path inside
// a project that has `playwright-core`, default: the Gemies checkout) and the browser from
// PARITY_CHROME (default: puppeteer's chrome-headless-shell).
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLAYWRIGHT_FROM =
  process.env.PARITY_PLAYWRIGHT ?? '/Users/nate/Developer/OxyHQ/Gemies/package.json';
const CHROME =
  process.env.PARITY_CHROME ??
  globSync(
    `${process.env.HOME}/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
  )[0];

/** The computed properties compared; each one is a visible difference when it changes. */
export const STYLE_PROPS = [
  'color',
  'backgroundColor',
  'backgroundImage',
  'fontSize',
  'fontWeight',
  'fontFamily',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'textDecorationLine',
  'textTransform',
  'textOverflow',
  'whiteSpace',
  'fontVariantNumeric',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderTopStyle',
  'borderRightStyle',
  'borderBottomStyle',
  'borderLeftStyle',
  'opacity',
  'boxShadow',
  'display',
  'position',
  'flexDirection',
  'flexWrap',
  'flexGrow',
  'flexShrink',
  'alignItems',
  'alignSelf',
  'justifyContent',
  'gap',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'overflowX',
  'overflowY',
  'zIndex',
  'cursor',
  'objectFit',
  'visibility',
  'pointerEvents',
  'filter',
  'backdropFilter',
  'transform',
];

/**
 * A recorded network answers a page of another origin only if its CORS headers name that origin
 * (a response recorded from http://localhost:4325 allows 4325 and the browser refuses it on 4326):
 * the HAR is copied with each `access-control-allow-origin` that names a localhost origin set to
 * the page's. Copies are cached in the temporary directory.
 */
export function harFor(harFile, origin) {
  const key = `${harFile}|${origin}`.replace(/[^\w]+/g, '_').slice(-120);
  const dir = join(tmpdir(), 'bloom-parity-har', key);
  const out = `${dir}.zip`;
  if (existsSync(out)) return out;
  mkdirSync(dir, { recursive: true });
  execFileSync('unzip', ['-q', '-o', harFile, '-d', dir]);
  const file = join(dir, 'har.har');
  const har = JSON.parse(readFileSync(file, 'utf8'));
  for (const entry of har.log.entries)
    for (const h of entry.response.headers)
      if (
        h.name.toLowerCase() === 'access-control-allow-origin' &&
        /^http:\/\/localhost:\d+$/.test(h.value)
      )
        h.value = origin;
  writeFileSync(file, JSON.stringify(har));
  execFileSync('zip', ['-q', '-r', out, '.'], { cwd: dir });
  return out;
}

export async function launch() {
  const { chromium } = createRequire(PLAYWRIGHT_FROM)('playwright-core');
  return chromium.launch({ executablePath: CHROME });
}

/**
 * state: { url, width, height, theme, harFile, harMode ('record'|'replay'), hover, wait, now, shot }
 * Returns { els, palette, url, scrollW, scrollH, state }.
 */
export async function extractPage(browser, state) {
  const {
    url,
    width = 1280,
    height = 900,
    theme = 'light',
    harFile,
    harMode,
    hover,
    wait = '.',
    now = '2026-12-06T12:00:00Z',
    shot,
  } = state;
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme,
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
  });
  const page = await ctx.newPage();
  // The page's own clock is frozen so a relative time ("5m ago") reads the same on both sides.
  await page.clock.install({ time: new Date(now) });
  await page.clock.setFixedTime(new Date(now));
  const net = /api\.|localhost:4322|cloud\.oxy/;
  if (harMode === 'record') await page.routeFromHAR(harFile, { update: true, url: net });
  else if (harMode === 'replay')
    await page.routeFromHAR(harFor(harFile, new URL(url).origin), {
      update: false,
      url: net,
      notFound: 'abort',
    });
  // A slow machine must not read as a deviation: the page gets a long load and one retry.
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
      break;
    } catch (error) {
      if (attempt > 0) throw error;
    }
  }
  const ready = new RegExp(wait);
  await page
    .waitForFunction(
      (s) => new RegExp(s).test(document.body.innerText) && /@\w+/.test(document.body.innerText),
      ready.source,
      { timeout: 40000 },
    )
    .catch(() => {});
  await page.waitForTimeout(2500);
  // Until the page stops changing: same number of elements and same height for 1.5 s (a list that
  // renders a beat later must not read as a deviation of the build that drew it first).
  await page
    .waitForFunction(
      () => {
        const sig = `${document.getElementsByTagName('*').length}:${document.documentElement.scrollHeight}`;
        const w = window;
        if (w.__paritySig !== sig) {
          w.__paritySig = sig;
          w.__paritySince = performance.now();
        }
        return performance.now() - w.__paritySince > 1500;
      },
      null,
      { timeout: 30000, polling: 250 },
    )
    .catch(() => {});
  await page.addStyleTag({
    content:
      '*{animation:none!important;transition:none!important;caret-color:transparent!important}',
  });
  await page.waitForTimeout(300);
  if (hover) {
    await page
      .locator(hover)
      .first()
      .hover({ timeout: 5000 })
      .catch((e) => console.error(`hover failed: ${e.message.split('\n')[0]}`));
    await page.waitForTimeout(400);
  }
  const data = await page.evaluate((props) => {
    const names = [];
    const nameId = new Map();
    const intern = (n) => {
      if (!nameId.has(n)) {
        nameId.set(n, names.length);
        names.push(n);
      }
      return nameId.get(n);
    };
    const ownersOf = (el) => {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
      if (!key) return [];
      const out = [];
      for (let f = el[key]; f; f = f.return) {
        const t = f.type;
        const fn =
          typeof t === 'function' ? t : t && typeof t === 'object' ? (t.render ?? t.type) : null;
        const name = typeof fn === 'function' ? fn.displayName || fn.name : t && t.displayName;
        if (name && !out.includes(intern(name))) out.push(intern(name));
        if (out.length >= 24) break;
      }
      return out;
    };
    const els = [];
    const walk = (el, depth, parent) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      const own = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      const idx = els.length;
      const rec = {
        i: idx,
        p: parent,
        d: depth,
        tag: el.tagName.toLowerCase(),
        x: r.x + scrollX,
        y: r.y + scrollY,
        w: r.width,
        h: r.height,
        text: own,
      };
      if (own) {
        const rg = document.createRange();
        let u = null;
        for (const n of el.childNodes) {
          if (n.nodeType !== 3 || !n.textContent.trim()) continue;
          rg.selectNodeContents(n);
          for (const q of rg.getClientRects()) {
            if (!q.width) continue;
            u = u
              ? {
                  l: Math.min(u.l, q.left),
                  t: Math.min(u.t, q.top),
                  r: Math.max(u.r, q.right),
                  b: Math.max(u.b, q.bottom),
                }
              : { l: q.left, t: q.top, r: q.right, b: q.bottom };
          }
        }
        if (u) rec.tr = { x: u.l + scrollX, y: u.t + scrollY, w: u.r - u.l, h: u.b - u.t };
      }
      rec.s = {};
      for (const k of props) rec.s[k] = cs[k];
      if (el.tagName === 'IMG') rec.src = el.currentSrc || el.src;
      for (const a of ['role', 'aria-label', 'data-testid', 'href'])
        if (el.getAttribute(a)) (rec.a ??= {})[a] = el.getAttribute(a);
      const cls = el.getAttribute('class');
      if (cls) rec.cls = cls;
      const o = ownersOf(el);
      if (o.length) rec.o = o;
      els.push(rec);
      for (const c of el.children)
        if (!['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT'].includes(c.tagName))
          walk(c, depth + 1, idx);
    };
    walk(document.body, 0, -1);
    return {
      els,
      names,
      url: location.href,
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
    };
  }, STYLE_PROPS);
  data.state = { ...state, harFile: undefined, shot: undefined };
  if (shot) await page.screenshot({ path: shot });
  await ctx.close();
  return data;
}

export function save(file, data) {
  writeFileSync(file, JSON.stringify(data));
}
