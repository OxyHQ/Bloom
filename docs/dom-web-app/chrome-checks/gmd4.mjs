// bun gmd4.mjs : Markdown in a narrow and a wide column with a long paragraph, a long URL, a 200-character code line and a wide table
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) fails.push(name);
};
for (const w of [390, 1280]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto('http://localhost:4394/');
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const sc = document.querySelector('.bl-scroll');
    const blocks = [...document.querySelectorAll('.bl-md')].map((md) => {
      const col = md.parentElement.getBoundingClientRect();
      const code = md.querySelector('.bl-md-codescroll');
      const table = md.querySelector('.bl-md-tablescroll');
      const mdr = md.getBoundingClientRect();
      const p = md.querySelector('.bl-md-p');
      return {
        colRight: Math.round(col.right),
        mdRight: Math.round(mdr.right),
        mdW: Math.round(mdr.width),
        code: code
          ? [
              code.scrollWidth,
              code.clientWidth,
              getComputedStyle(code).overflowX,
              Math.round(code.getBoundingClientRect().right),
            ]
          : null,
        table: table ? [table.scrollWidth, table.clientWidth] : null,
        pRight: p ? Math.round(p.getBoundingClientRect().right) : null,
      };
    });
    return {
      page: [document.documentElement.scrollWidth, innerWidth],
      scroll: [sc.scrollWidth, sc.clientWidth],
      blocks,
    };
  });
  console.log(w, JSON.stringify(r));
  check(
    `${w}: the page and the column do not scroll sideways`,
    r.page[0] <= r.page[1] && r.scroll[0] <= r.scroll[1],
    JSON.stringify(r.page) + JSON.stringify(r.scroll),
  );
  r.blocks.forEach((blk, i) => {
    check(
      `${w} #${i}: text and the code box end inside the column`,
      blk.mdRight <= blk.colRight + 1 &&
        blk.pRight <= blk.colRight + 1 &&
        (!blk.code || blk.code[3] <= blk.colRight + 1),
      JSON.stringify(blk),
    );
    check(
      `${w} #${i}: the code line scrolls inside its box`,
      blk.code && blk.code[0] > blk.code[1] && blk.code[2] === 'auto',
      JSON.stringify(blk.code),
    );
    if (blk.table)
      check(
        `${w} #${i}: the table scrolls inside its box`,
        blk.table[0] >= blk.table[1],
        JSON.stringify(blk.table),
      );
  });
  const only = r.blocks[1];
  check(
    `${w}: a code block alone in a shrink-wrapped box keeps a width worth reading`,
    only.mdW >= Math.min(280, only.colRight - 16) - 24,
    JSON.stringify(only),
  );
  await p.screenshot({ path: `/tmp/gshots/wa4/md-${w}.png`, fullPage: true });
  await p.close();
}
await b.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
console.log('markdown overflow: all good');
