// bun gaudit.mjs <width> [--fail]: sizes of every control on the app's screens, grouped by size token
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const w = Number(process.argv[2] ?? 1280);
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage({
  viewport: { width: w, height: w < 600 ? 844 : 800 },
  hasTouch: w < 600,
  isMobile: false,
});
await p.addInitScript(() =>
  localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
);
const rows = [];
const routes = ['/', '/settings', '/gemies', '/settings/general', '/notifications'];
for (const route of routes) {
  await p.goto('http://localhost:4317' + route);
  await p.waitForTimeout(1600);
  if (route === '/') {
    await p.click('textarea').catch(() => {});
    await p.waitForTimeout(500);
  }
  const open = w < 600;
  if (open) {
    await p.click('button[aria-label="Open navigation"]', { force: true }).catch(() => {});
    await p.waitForTimeout(600);
  }
  rows.push(
    ...(await p.evaluate((route) => {
      const out = [];
      const token = (e) => {
        const cl = [...e.classList];
        const size =
          cl.find((c) => /^bl-button-(xs|sm|md|lg|xl)$/.test(c))?.slice(10) ??
          cl.find((c) => /^bl-tf-(xs|sm|md|lg)$/.test(c))?.slice(6) ??
          cl.find((c) => /^bl-chip-(sm|md|lg|xl|2xl)$/.test(c))?.slice(8) ??
          (e.matches('.bl-avatar')
            ? `${e.style.getPropertyValue('--bl-avatar') || getComputedStyle(e).getPropertyValue('--bl-avatar').trim()}`
            : undefined);
        return size;
      };
      const kind = (e) => {
        if (e.matches('.bl-button'))
          return `button ${[...e.classList].find((c) => /^bl-button-(solid|subtle|plain|outline|glass|glassProminent|ghost)/.test(c))?.slice(10) ?? ''} ${[...e.classList].find((c) => c.startsWith('bl-shape-'))?.slice(9) ?? 'rect'}`;
        if (e.matches('.bl-tf')) return 'field';
        if (e.matches('.bl-chip')) return 'chip';
        if (e.matches('.bl-avatar')) return 'avatar';
        if (e.matches('.bl-badge')) return 'badge';
        if (e.matches('.bl-bottom-tab')) return 'tab';
        return 'other';
      };
      for (const e of document.querySelectorAll(
        '.bl-button, .bl-tf, .bl-chip, .bl-avatar, .bl-badge, .bl-bottom-tab',
      )) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (
          e.closest('.bl-chat-nav') &&
          !e.closest('.bl-chat-nav').parentElement.dataset.open &&
          window.innerWidth < 768
        )
          continue;
        const label = e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 14);
        out.push({
          route,
          kind: kind(e),
          token: token(e) ?? '-',
          label,
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
          where:
            (e.closest('.bl-composer')
              ? e.closest('.bl-focus-composer')
                ? 'pill-composer'
                : 'chat-composer'
              : null) ??
            (e.closest('.bl-chat-nav')
              ? 'sidebar'
              : e.closest('.bl-top-toolbar')
                ? 'toolbar'
                : e.closest('.bl-bottom-bar')
                  ? 'tabbar'
                  : 'content'),
        });
      }
      return out;
    }, route)),
  );
}
await b.close();
const groups = new Map();
for (const r of rows) {
  // A role is its own row of the scale: the messenger bar, the pill, floating chrome and content do not share a line.
  const key = `${r.kind} | ${r.kind === 'avatar' ? `h${r.h}` : r.token}${/composer$|toolbar|tabbar/.test(r.where) ? ' | ' + r.where : ''}`;
  if (!groups.has(key)) groups.set(key, new Map());
  const g = groups.get(key);
  const k = `${r.h}`;
  if (!g.has(k)) g.set(k, new Set());
  g.get(k).add(`${r.where}:${r.label}(${r.w})`);
}
console.log(`=== ${w}px`);
let bad = 0;
for (const [key, g] of [...groups].sort()) {
  const hs = [...g.keys()];
  if (hs.length > 1) bad++;
  console.log(
    `${hs.length > 1 ? 'DIFF ' : '     '}${key}: ` +
      [...g].map(([h, who]) => `h=${h} [${[...who].slice(0, 4).join('; ')}]`).join('  ||  '),
  );
}
if (process.argv.includes('--fail') && bad) {
  console.log(`${bad} token groups with differing heights`);
  process.exit(1);
}
