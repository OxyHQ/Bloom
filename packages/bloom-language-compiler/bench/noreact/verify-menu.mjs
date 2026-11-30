#!/usr/bin/env node
// A menu in Chrome (ADR 0004), on the bench screen with a `Menu` (Menus), built both ways: the
// React path (Bloom's `DropdownMenu.web.tsx` in a `FloatingPanel`) and the DOM renderer
// (`menu.ts` in `floating.ts`).
//
// - **Parity, open:** light and dark, the panel's box; each row's box, role, name and state
//   (`aria-checked`, `aria-disabled`), its label's type and colour; each section title's and each
//   line's box; and the paint, as pixels: the panel's padding, a plain row's end, the checked
//   row's end, a line, a row's glyph and the radio dot. `parity.mjs` sees the closed screen only.
// - **Behaviour, both builds:** real input only (`page.mouse`, `page.keyboard`):
//   - a press on the trigger opens it, leaving focus on the trigger, and a second press closes it;
//   - Enter on the trigger opens it into the first row, ArrowUp into the last;
//   - ArrowDown and ArrowUp move between enabled rows (a disabled one is skipped) and wrap; Home
//     and End jump;
//   - Enter chooses a row: it runs, the menu closes and focus is back on the trigger;
//   - a checked row toggles, a section's choice moves its selection, a `.keepOpen()` row keeps the
//     menu open, a disabled row does nothing;
//   - Escape closes it, focus on the trigger; a press outside closes it and reaches nothing under
//     it; Tab closes it, focus on the trigger.
//
//   node verify-menu.mjs --react <dir> --dom <dir> [--trigger More] [--px 1]
//   (exit 1 on any failure)

import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const builds = { react: resolve(arg('react')), dom: resolve(arg('dom')) };
const TRIGGER = arg('trigger', 'More');
const PX = Number(arg('px', '1'));
const puppeteer = (() => {
  for (const c of ['puppeteer-core', join(homedir(), 'Oxy/Bloom/node_modules/puppeteer-core')]) {
    try {
      return require(c);
    } catch {}
  }
  throw new Error('puppeteer-core not found');
})();
const { PNG } = require(join(homedir(), 'Oxy/Bloom/node_modules/pngjs'));
const chromeRoot = join(homedir(), '.cache/puppeteer/chrome');
const chrome =
  process.env.CHROME_PATH ??
  join(chromeRoot, readdirSync(chromeRoot).sort().at(-1), 'chrome-linux64/chrome');

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures.push(name);
};
const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox'],
});

async function open(which, scheme) {
  const server = await serve({ '': builds[which] });
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await settle(800);
  return { page, server };
}

/** The trigger's centre. */
const trigger = (page) =>
  page.evaluate((name) => {
    const t = [...document.querySelectorAll('button,[role=button]')].find(
      (e) => e.getAttribute('aria-label') === name,
    );
    t.scrollIntoView({ block: 'center' });
    const r = t.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, TRIGGER);

const ROWS = '[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio]';

/** The open menu as the person sees it. */
const snapshot = (page) =>
  page.evaluate((ROWS) => {
    const menu = document.querySelector('[role=menu]');
    if (!menu) return null;
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    };
    const leaf = (e, text) =>
      [...e.querySelectorAll('*')].find(
        (n) => n.childElementCount === 0 && n.textContent.trim() === text,
      ) ?? e;
    const rows = [...menu.querySelectorAll(ROWS)].map((row) => {
      const name = row.getAttribute('aria-label') ?? row.textContent.trim();
      const cs = getComputedStyle(leaf(row, row.textContent.trim()));
      const glyph = row.querySelector('svg:not([width="16"])');
      // A row's mark: in the row, or beside it (React's `IndicatorGutter` wraps the row).
      const wrap = row.parentElement;
      const own = wrap.childElementCount === 2 && !wrap.hasAttribute('role') ? wrap : row;
      const dot = [...own.querySelectorAll('div,span')].find((n) => {
        const r = n.getBoundingClientRect();
        return (
          Math.round(r.width) === 8 &&
          Math.round(r.height) === 8 &&
          getComputedStyle(n).visibility !== 'hidden' &&
          getComputedStyle(n.parentElement).visibility !== 'hidden'
        );
      });
      return {
        name,
        role: row.getAttribute('role'),
        checked: row.getAttribute('aria-checked'),
        disabled: row.getAttribute('aria-disabled') === 'true',
        box: box(row),
        type: [cs.fontSize, cs.fontWeight, cs.lineHeight, cs.letterSpacing, cs.color],
        glyph: glyph ? box(glyph) : null,
        dot: dot ? box(dot) : null,
      };
    });
    // Section titles: a leaf text in the panel that is no row's.
    const titles = [...menu.querySelectorAll('*')]
      .filter(
        (n) =>
          n.childElementCount === 0 &&
          n.textContent.trim() !== '' &&
          !n.closest(ROWS) &&
          n.getBoundingClientRect().height > 0,
      )
      .map((n) => {
        const cs = getComputedStyle(n);
        return {
          name: n.textContent.trim(),
          box: box(n.parentElement.getAttribute('role') === 'group' ? n : n),
          type: [cs.fontSize, cs.fontWeight, cs.lineHeight, cs.letterSpacing, cs.color],
        };
      });
    // The lines: what a person sees as a 1px rule across the panel (an element or a pseudo-element).
    const lines = [];
    for (const n of menu.querySelectorAll('*')) {
      const r = n.getBoundingClientRect();
      if (Math.round(r.height) === 1 && r.width > 100) lines.push(box(n));
      const before = getComputedStyle(n, '::before');
      if (before.content !== 'none' && before.height === '1px') {
        const top = r.y + Number.parseFloat(before.top);
        const left = r.x + Number.parseFloat(before.left);
        const width = r.width - Number.parseFloat(before.left) - Number.parseFloat(before.right);
        lines.push([left, top, width, 1].map((v) => Math.round(v * 10) / 10));
      }
    }
    lines.sort((a, b) => a[1] - b[1]);
    const active = document.activeElement;
    return {
      box: box(menu),
      rows,
      titles,
      lines,
      focused: active?.getAttribute('aria-label') ?? active?.textContent?.trim(),
    };
  }, ROWS);

async function pixels(page, points) {
  const png = PNG.sync.read(await page.screenshot());
  return points.map(([x, y]) => {
    const i = (Math.round(y) * png.width + Math.round(x)) * 4;
    return [png.data[i], png.data[i + 1], png.data[i + 2]];
  });
}

const near = (a, b, px = PX) =>
  !!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= px);

// ---- parity, open -------------------------------------------------------------------------
for (const scheme of ['light', 'dark']) {
  const seen = {};
  for (const which of ['react', 'dom']) {
    const { page, server } = await open(which, scheme);
    const [x, y] = await trigger(page);
    await page.mouse.click(x, y);
    await settle(500);
    await page.mouse.move(0, 0);
    await settle(300);
    const s = await snapshot(page);
    if (s) {
      const plain = s.rows.find((r) => r.role === 'menuitem' && !r.disabled);
      const checked = s.rows.find((r) => r.checked === 'true');
      const glyph = s.rows.find((r) => r.glyph)?.glyph;
      const dot = s.rows.find((r) => r.dot)?.dot;
      const line = s.lines[0];
      // Off the text: the panel's padding, a row's end, the checked row's end, a line's middle,
      // a glyph's centre and the dot's centre.
      const points = [
        [s.box[0] + 3, s.box[1] + s.box[3] / 2],
        [plain.box[0] + plain.box[2] - 4, plain.box[1] + 3],
        [checked.box[0] + checked.box[2] - 4, checked.box[1] + 3],
        line ? [line[0] + line[2] / 2, line[1] + 0.2] : [0, 0],
        glyph ? [glyph[0] + glyph[2] / 2, glyph[1] + glyph[3] / 2] : [0, 0],
        dot ? [dot[0] + dot[2] / 2, dot[1] + dot[3] / 2] : [0, 0],
      ];
      s.paint = await pixels(page, points);
    }
    seen[which] = s;
    await page.close();
    server.close();
  }
  const { react, dom } = seen;
  check(`${scheme}: the menu opens on a press, both builds`, !!react && !!dom);
  if (!react || !dom) continue;
  check(
    `${scheme}: the panel's box`,
    near(react.box, dom.box),
    `react=${react.box} dom=${dom.box}`,
  );
  const describe = (r) =>
    `${r.name}:${r.role}${r.checked ? `=${r.checked}` : ''}${r.disabled ? '(disabled)' : ''}`;
  check(
    `${scheme}: the rows, their roles and states`,
    react.rows.map(describe).join() === dom.rows.map(describe).join(),
    `react=${react.rows.map(describe)} dom=${dom.rows.map(describe)}`,
  );
  react.rows.forEach((r, i) => {
    const d = dom.rows[i];
    if (!d) return;
    check(`${scheme}: "${r.name}" box`, near(r.box, d.box), `react=${r.box} dom=${d.box}`);
    check(
      `${scheme}: "${r.name}" type`,
      r.type.join() === d.type.join(),
      `react=${r.type} dom=${d.type}`,
    );
    if (r.glyph || d.glyph)
      check(
        `${scheme}: "${r.name}" glyph`,
        near(r.glyph, d.glyph),
        `react=${r.glyph} dom=${d.glyph}`,
      );
    if (r.dot || d.dot)
      check(`${scheme}: "${r.name}" dot`, near(r.dot, d.dot), `react=${r.dot} dom=${d.dot}`);
  });
  check(
    `${scheme}: the section titles`,
    react.titles.length === dom.titles.length &&
      react.titles.every(
        (t, i) =>
          t.name === dom.titles[i].name &&
          near(t.box, dom.titles[i].box) &&
          t.type.join() === dom.titles[i].type.join(),
      ),
    `react=${JSON.stringify(react.titles)} dom=${JSON.stringify(dom.titles)}`,
  );
  check(
    `${scheme}: the lines`,
    react.lines.length === dom.lines.length && react.lines.every((l, i) => near(l, dom.lines[i])),
    `react=${JSON.stringify(react.lines)} dom=${JSON.stringify(dom.lines)}`,
  );
  const names = ['the panel', 'a row', 'the checked row', 'a line', 'a glyph', 'the dot'];
  react.paint.forEach((p, i) =>
    check(`${scheme}: paint, ${names[i]}`, near(p, dom.paint[i]), `react=${p} dom=${dom.paint[i]}`),
  );
}

// ---- behaviour, both builds -----------------------------------------------------------------
for (const which of ['react', 'dom']) {
  const { page, server } = await open(which, 'light');
  const is = async () => !!(await page.$('[role=menu]'));
  const focusedName = () =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ??
        document.activeElement?.textContent?.trim(),
    );
  const result = () =>
    page.evaluate(() => document.querySelector('[data-testid="menu-result"]')?.textContent?.trim());
  const focusTrigger = () =>
    page.evaluate((name) => {
      [...document.querySelectorAll('button,[role=button]')]
        .find((e) => e.getAttribute('aria-label') === name)
        .focus();
    }, TRIGGER);
  const press = async (key, ms = 150) => {
    await page.keyboard.press(key);
    await settle(ms);
  };
  const [x, y] = await trigger(page);

  await page.mouse.click(x, y);
  await settle();
  check(`${which}: a press opens it`, await is());
  check(`${which}: a pointer open leaves focus on the trigger`, (await focusedName()) === TRIGGER);
  await page.mouse.click(x, y);
  await settle();
  check(`${which}: a press on its trigger closes it`, !(await is()));

  await focusTrigger();
  await press('Enter', 400);
  check(
    `${which}: Enter opens it into the first row`,
    (await is()) && (await focusedName()) === 'Copy link',
    `focused=${await focusedName()}`,
  );
  await press('ArrowDown');
  await press('ArrowDown');
  await press('ArrowDown');
  check(
    `${which}: ArrowDown skips a disabled row`,
    (await focusedName()) === 'Best',
    `focused=${await focusedName()}`,
  );
  await press('End');
  check(
    `${which}: End goes to the last row`,
    (await focusedName()) === 'Delete',
    `focused=${await focusedName()}`,
  );
  await press('ArrowDown');
  check(
    `${which}: ArrowDown wraps to the first`,
    (await focusedName()) === 'Copy link',
    `focused=${await focusedName()}`,
  );
  await press('ArrowUp');
  check(
    `${which}: ArrowUp wraps to the last`,
    (await focusedName()) === 'Delete',
    `focused=${await focusedName()}`,
  );
  await press('Home');
  check(
    `${which}: Home goes to the first row`,
    (await focusedName()) === 'Copy link',
    `focused=${await focusedName()}`,
  );
  await press('Enter', 400);
  check(
    `${which}: Enter chooses and closes`,
    !(await is()) && (await result())?.startsWith('Last: copy'),
    `${await result()}`,
  );
  check(
    `${which}: focus is back on the trigger`,
    (await focusedName()) === TRIGGER,
    `focused=${await focusedName()}`,
  );

  await press('ArrowUp', 400);
  check(
    `${which}: ArrowUp opens it into the last row`,
    (await is()) && (await focusedName()) === 'Delete',
    `focused=${await focusedName()}`,
  );
  await press('Escape', 400);
  check(
    `${which}: Escape closes it, focus on the trigger`,
    !(await is()) && (await focusedName()) === TRIGGER,
    `focused=${await focusedName()}`,
  );

  /** A press on the row named `name` in the open menu. */
  const pressRow = async (name) => {
    const at = await page.evaluate(
      (name, ROWS) => {
        const row = [...document.querySelectorAll(ROWS)].find(
          (r) => (r.getAttribute('aria-label') ?? r.textContent.trim()) === name,
        );
        const r = row.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      },
      name,
      ROWS,
    );
    await page.mouse.click(at[0], at[1]);
    await settle();
  };
  const checkedOf = (name) =>
    page.evaluate(
      (name, ROWS) =>
        [...document.querySelectorAll(ROWS)]
          .find((r) => (r.getAttribute('aria-label') ?? r.textContent.trim()) === name)
          ?.getAttribute('aria-checked'),
      name,
      ROWS,
    );

  await page.mouse.click(x, y);
  await settle();
  await pressRow('Pinned');
  check(
    `${which}: a checked row toggles and closes`,
    !(await is()) && (await result())?.endsWith('pinned: true'),
    `${await result()}`,
  );
  await page.mouse.click(x, y);
  await settle();
  check(`${which}: the checked row is checked now`, (await checkedOf('Pinned')) === 'true');
  await pressRow('Newest');
  check(
    `${which}: a choice sets the selection`,
    (await result())?.includes('sort: newest'),
    `${await result()}`,
  );
  await page.mouse.click(x, y);
  await settle();
  check(
    `${which}: the choice is checked, the one before is not`,
    (await checkedOf('Newest')) === 'true' && (await checkedOf('Best')) === 'false',
  );
  await pressRow('Archived');
  check(
    `${which}: a disabled row does nothing`,
    (await is()) && (await result())?.startsWith('Last: copy'),
    `${await result()}`,
  );
  await pressRow('Keep open');
  check(
    `${which}: a keepOpen row runs and keeps the menu open`,
    (await is()) && (await result())?.startsWith('Last: kept'),
    `${await result()}`,
  );

  // A press outside: it closes the menu and reaches nothing under it (the result line).
  const under = await page.evaluate(() => {
    const r = document.querySelector('[data-testid="menu-result"]').getBoundingClientRect();
    return [r.x + 4, r.y + r.height / 2];
  });
  const before = await result();
  await page.mouse.click(5, 5);
  await settle();
  check(`${which}: a press outside closes it`, !(await is()));
  await page.mouse.click(x, y);
  await settle();
  await page.mouse.click(under[0], under[1]);
  await settle();
  check(
    `${which}: the press outside reaches nothing under it`,
    !(await is()) && (await result()) === before,
  );

  await focusTrigger();
  await press('Enter', 400);
  await press('Tab', 400);
  check(
    `${which}: Tab closes it, focus on the trigger`,
    !(await is()) && (await focusedName()) === TRIGGER,
    `focused=${await focusedName()}`,
  );
  await page.close();
  server.close();
}

await browser.close();
console.log(failures.length ? `${failures.length} failure(s)` : 'all passed');
process.exit(failures.length ? 1 : 0);
