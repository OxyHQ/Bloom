// Extract every painted/visible element of a page region: bbox, text, computed style.
// node extract.mjs <url> <out.json> [--width 1280] [--har record|replay <file>] [--theme light|dark] [--wait <regex>]
import { createRequire } from 'node:module';
import { globSync, writeFileSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const argv = process.argv.slice(2);
const [url, out] = argv;
const opt = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : d;
};
const width = Number(opt('--width', '1280'));
const height = Number(opt('--height', '900'));
const harMode = opt('--har', null);
const harFile = harMode ? argv[argv.indexOf('--har') + 2] : null;
const theme = opt('--theme', 'light');
const wait = new RegExp(opt('--wait', 'For You|Trending'));
const b = await chromium.launch({ executablePath: exe });
const ctx = await b.newContext({
  viewport: { width, height },
  colorScheme: theme,
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
if (harMode === 'record')
  await page.routeFromHAR(harFile, { update: true, url: /api\.|localhost:4322|cloud\.oxy/ });
if (harMode === 'replay')
  await page.routeFromHAR(harFile, {
    update: false,
    url: /api\.|localhost:4322|cloud\.oxy/,
    notFound: 'fallback',
  });
await page.goto(url);
await page
  .waitForFunction(
    (s) => new RegExp(s).test(document.body.innerText) && /@\w+/.test(document.body.innerText),
    wait.source,
    { timeout: 40000 },
  )
  .catch(() => {});
await page.waitForTimeout(2500);
await page.addStyleTag({
  content:
    '*{animation:none!important;transition:none!important;caret-color:transparent!important}',
});
await page.waitForTimeout(300);
const hover = opt('--hover', null);
if (hover) {
  await page
    .locator(hover)
    .first()
    .hover({ timeout: 5000 })
    .catch((e) => console.log('hover failed', e.message.split('\n')[0]));
  await page.waitForTimeout(400);
}
const data = await page.evaluate(() => {
  const props = [
    'color',
    'backgroundColor',
    'fontSize',
    'fontWeight',
    'fontFamily',
    'lineHeight',
    'letterSpacing',
    'fontStyle',
    'textDecorationLine',
    'textTransform',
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
    'opacity',
    'boxShadow',
    'display',
    'flexDirection',
    'alignItems',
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
    'overflow',
    'cursor',
    'fontVariantNumeric',
    'backgroundImage',
    'objectFit',
    'flexGrow',
    'flexShrink',
    'flexBasis',
    'alignSelf',
    'width',
    'height',
    'minWidth',
    'maxWidth',
    'minHeight',
    'maxHeight',
    'position',
    'top',
    'right',
    'bottom',
    'left',
    'zIndex',
    'textAlign',
    'whiteSpace',
    'textOverflow',
    'webkitLineClamp',
    'fill',
    'stroke',
    'pointerEvents',
    'flexWrap',
    'rowGap',
    'columnGap',
  ];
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
    const raw = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join('');
    const rec = {
      raw: /^pre/.test(cs.whiteSpace) ? raw : undefined,
      i: idx,
      p: parent,
      d: depth,
      tag: el.tagName.toLowerCase(),
      x: r.x + scrollX,
      y: r.y + scrollY,
      w: r.width,
      h: r.height,
      text: own,
      nch: el.children.length,
    };
    if (own) {
      const rg = document.createRange();
      let u = null;
      for (const n of el.childNodes)
        if (n.nodeType === 3 && n.textContent.trim()) {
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
    if (el.tagName.toLowerCase() === 'svg') {
      rec.svg = (el.outerHTML || '').length;
      rec.svgHtml = el.outerHTML;
    }
    if (el.getAttribute && el.getAttribute('data-testid'))
      rec.testid = el.getAttribute('data-testid');
    if (el.getAttribute && el.getAttribute('aria-label')) rec.aria = el.getAttribute('aria-label');
    if (el.getAttribute && el.getAttribute('role')) rec.role = el.getAttribute('role');
    els.push(rec);
    for (const c of el.children) walk(c, depth + 1, idx);
  };
  walk(document.body, 0, -1);
  const names = new Set();
  const addVars = (rules) => {
    for (const r of rules) {
      if (r.style) for (const n of r.style) if (n.startsWith('--')) names.add(n);
      if (r.cssRules)
        try {
          addVars(r.cssRules);
        } catch {}
    }
  };
  for (const ss of document.styleSheets) {
    try {
      addVars(ss.cssRules);
    } catch {}
  }
  for (const n of getComputedStyle(document.documentElement)) if (n.startsWith('--')) names.add(n);
  const probe = document.createElement('div');
  document.body.appendChild(probe);
  const palette = {};
  for (const n of names) {
    probe.style.color = '';
    probe.style.color = `var(${n})`;
    const c = getComputedStyle(probe).color;
    if (probe.style.color) palette[n] = c;
  }
  probe.remove();
  return {
    palette,
    els,
    url: location.href,
    scrollW: document.documentElement.scrollWidth,
    scrollH: document.documentElement.scrollHeight,
  };
});
writeFileSync(out, JSON.stringify(data));
console.log(`${out}: ${data.els.length} elements`);
if (opt('--shot', null)) await page.screenshot({ path: opt('--shot') });
await ctx.close();
await b.close();
