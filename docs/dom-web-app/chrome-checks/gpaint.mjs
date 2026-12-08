// node docs/dom-web-app/chrome-checks/gpaint.mjs : the painted colour and the box of what the DOM runtime draws for a colour token at an opacity and a text line, measured in Chromium.
// `.background("primary/10")` is the role's colour at 10% (its alpha is in the painted colour, over nothing); `.underline()` is a real text-decoration; a frame is the box it says.
// The runtime is bundled by bun from `packages/bloom-language/src/dom` (no compiler needed) with the page's stylesheet.
import { execFileSync } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const dom = join(root, 'packages/bloom-language/src/dom');
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const work = mkdtempSync(join(tmpdir(), 'gpaint-'));
writeFileSync(
  join(work, 'entry.ts'),
  `import { HStack, Text, VStack, m$background, m$frame, m$underline, mount } from ${JSON.stringify(join(dom, 'index.ts'))};
mount(() =>
  VStack(
    m$background(m$frame(Text('a'), { width: '40', height: '40' }), 'primary/10'),
    m$background(m$frame(Text('b'), { width: '40', height: '40' }), 'primary'),
    m$background(m$frame(Text('c'), { width: '40', height: '40' }), 'primary/50'),
    m$underline(Text('link')),
  ) as never, document.getElementById('root')!);
`,
);
execFileSync(
  'bun',
  ['build', join(work, 'entry.ts'), '--outfile', join(work, 'entry.js'), '--target', 'browser'],
  { stdio: 'inherit' },
);
const css = readFileSync(join(dom, 'styles.generated.ts'), 'utf8');
const sheet = css.slice(css.indexOf('String.raw`') + 'String.raw`'.length, css.lastIndexOf('`'));
writeFileSync(
  join(work, 'index.html'),
  `<!doctype html><meta charset="utf-8"><style>${sheet}</style><div id="root"></div><script src="entry.js"></script>`,
);

const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
for (const scheme of ['light', 'dark']) {
  const p = await (
    await b.newContext({ viewport: { width: 400, height: 300 }, colorScheme: scheme })
  ).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('file://' + join(work, 'index.html'));
  await p.waitForTimeout(300);
  const read = await p.evaluate(() => {
    const paint = (text) => {
      const e = [...document.querySelectorAll('#root *')].find(
        (n) => n.textContent === text && getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)',
      );
      if (!e)
        return {
          bg: 'none',
          w: 0,
          h: 0,
          html: document.getElementById('root').innerHTML.slice(0, 600),
        };
      const box = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return { bg: s.backgroundColor, w: Math.round(box.width), h: Math.round(box.height) };
    };
    const link = [...document.querySelectorAll('#root *')].find(
      (n) => n.textContent === 'link' && n.children.length === 0,
    );
    return {
      a: paint('a'),
      b: paint('b'),
      c: paint('c'),
      underline: link ? getComputedStyle(link).textDecorationLine : null,
    };
  });
  const alpha = (css) => {
    const m = css.match(/rgba?\(([^)]+)\)|color\(srgb ([^)]+)\)/);
    if (!m) return null;
    const parts = (m[1] ?? m[2]).split(/[ ,/]+/).filter(Boolean);
    return parts.length > 3 ? Number(parts[3]) : 1;
  };
  check(`${scheme}: "primary" is painted opaque`, alpha(read.b.bg) === 1, read.b.bg);
  check(
    `${scheme}: "primary/10" is painted at 10% (${read.a.bg})`,
    Math.abs((alpha(read.a.bg) ?? -1) - 0.1) < 0.01,
    read.a.bg,
  );
  check(
    `${scheme}: "primary/50" is painted at 50% (${read.c.bg})`,
    Math.abs((alpha(read.c.bg) ?? -1) - 0.5) < 0.01,
    read.c.bg,
  );
  check(
    `${scheme}: the box is the frame (40 x 40)`,
    read.a.w === 40 && read.a.h === 40,
    JSON.stringify(read.a),
  );
  check(
    `${scheme}: .underline() is a text-decoration`,
    read.underline === 'underline',
    String(read.underline),
  );
  check(`${scheme}: no page error`, errors.length === 0, errors.join('|'));
}
await b.close();
process.exit(bad ? 1 : 0);
