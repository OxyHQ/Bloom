#!/usr/bin/env node
// A select's list in Chrome (ADR 0004), on a bench screen with a `SettingsSelect` (DeckSettings),
// built both ways: the React path (Bloom's `Select.web.tsx` in a `FloatingPanel`) and the DOM
// renderer (`listbox.ts`).
//
// - **Parity, open:** light and dark, the list's box, each option's box, name and state, its text
//   (size, weight, line height, colour) and the paint, as pixels, inside the panel, on the chosen
//   row and on another row. `parity.mjs` sees the closed screen only.
// - **Behaviour, both builds:** real input only (`page.mouse`, `page.keyboard`):
//   - a press on the trigger opens and toggles it closed;
//   - ArrowDown on the trigger opens it with focus on the chosen option;
//   - ArrowDown and ArrowUp step, End and Home jump;
//   - Enter chooses, closes and returns focus to the trigger;
//   - Escape closes it, and so does a press outside it (which reaches what is under it);
//   - Tab closes it and hands focus back to the trigger, after a press opened it too.
//
//   node verify-listbox.mjs --react <dir> --dom <dir> [--trigger "Sort replies"] [--px 1]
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
const TRIGGER = arg('trigger', 'Sort replies');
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

/** The open list as the person sees it. */
const snapshot = (page) =>
  page.evaluate(() => {
    const list = document.querySelector('[role=listbox]');
    if (!list) return null;
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    };
    const options = [...list.querySelectorAll('[role=option]')].map((o) => {
      const text = [...o.querySelectorAll('*')].find(
        (e) => e.childElementCount === 0 && e.textContent.trim() === o.textContent.trim(),
      );
      const cs = getComputedStyle(text ?? o);
      return {
        name: o.getAttribute('aria-label') ?? o.textContent.trim(),
        selected: o.getAttribute('aria-selected'),
        box: box(o),
        type: [cs.fontSize, cs.fontWeight, cs.lineHeight, cs.color],
      };
    });
    return { box: box(list), options, focused: document.activeElement?.getAttribute('aria-label') };
  });

async function pixels(page, points) {
  const png = PNG.sync.read(await page.screenshot());
  return points.map(([x, y]) => {
    const i = (Math.round(y) * png.width + Math.round(x)) * 4;
    return [png.data[i], png.data[i + 1], png.data[i + 2]];
  });
}

// ---- parity, open -------------------------------------------------------------------------
for (const scheme of ['light', 'dark']) {
  const seen = {};
  for (const which of ['react', 'dom']) {
    const { page, server } = await open(which, scheme);
    const [x, y] = await trigger(page);
    await page.mouse.click(x, y);
    await settle(500);
    const s = await snapshot(page);
    if (s) {
      const chosen = s.options.find((o) => o.selected === 'true') ?? s.options[0];
      const other = s.options.find((o) => o !== chosen) ?? chosen;
      // Off the text: the panel's padding, the chosen row's end, another row's end.
      const at = [
        [s.box[0] + 3, s.box[1] + s.box[3] / 2],
        [chosen.box[0] + chosen.box[2] - 4, chosen.box[1] + 3],
        [other.box[0] + other.box[2] - 4, other.box[1] + 3],
      ];
      await page.mouse.move(0, 0);
      await settle(300);
      s.paint = await pixels(page, at);
    }
    seen[which] = s;
    await page.close();
    server.close();
  }
  const { react, dom } = seen;
  check(`${scheme}: the list opens on a press, both builds`, !!react && !!dom);
  if (!react || !dom) continue;
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= PX);
  check(`${scheme}: the list's box`, near(react.box, dom.box), `react=${react.box} dom=${dom.box}`);
  check(
    `${scheme}: the options`,
    react.options.length === dom.options.length &&
      react.options.every(
        (o, i) => o.name === dom.options[i].name && o.selected === dom.options[i].selected,
      ),
    `react=${react.options.map((o) => o.name + (o.selected === 'true' ? '*' : ''))} dom=${dom.options.map((o) => o.name + (o.selected === 'true' ? '*' : ''))}`,
  );
  react.options.forEach((o, i) => {
    const d = dom.options[i];
    if (!d) return;
    check(`${scheme}: "${o.name}" box`, near(o.box, d.box), `react=${o.box} dom=${d.box}`);
    check(
      `${scheme}: "${o.name}" type`,
      o.type.join() === d.type.join(),
      `react=${o.type} dom=${d.type}`,
    );
  });
  const names = ['the panel', 'the chosen row', 'another row'];
  react.paint.forEach((p, i) =>
    check(`${scheme}: paint, ${names[i]}`, near(p, dom.paint[i]), `react=${p} dom=${dom.paint[i]}`),
  );
}

// ---- behaviour, both builds -----------------------------------------------------------------
for (const which of ['react', 'dom']) {
  const { page, server } = await open(which, 'light');
  const is = async () => !!(await page.$('[role=listbox]'));
  const focusedName = () =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent,
    );
  const [x, y] = await trigger(page);
  await page.mouse.click(x, y);
  await settle();
  check(`${which}: a press opens it`, await is());
  await page.mouse.click(x, y);
  await settle();
  check(`${which}: a press on its trigger closes it`, !(await is()));
  // Keyboard: focus the trigger (a press opened and closed it, so it is focused), then ArrowDown.
  await page.evaluate((name) => {
    [...document.querySelectorAll('button,[role=button]')]
      .find((e) => e.getAttribute('aria-label') === name)
      .focus();
  }, TRIGGER);
  await page.keyboard.press('ArrowDown');
  await settle();
  const s = await snapshot(page);
  const chosen = s?.options.find((o) => o.selected === 'true');
  check(
    `${which}: ArrowDown opens it on the chosen option`,
    !!s && s.focused === chosen?.name,
    `focused=${s?.focused}`,
  );
  await page.keyboard.press('End');
  await settle(150);
  const last = s?.options.at(-1)?.name;
  check(`${which}: End goes to the last option`, (await focusedName()) === last);
  await page.keyboard.press('Home');
  await settle(150);
  check(`${which}: Home goes to the first option`, (await focusedName()) === s?.options[0]?.name);
  await page.keyboard.press('ArrowDown');
  await settle(150);
  const second = s?.options[1]?.name;
  check(`${which}: ArrowDown steps`, (await focusedName()) === second);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await settle(150);
  check(`${which}: ArrowUp stops at the first`, (await focusedName()) === s?.options[0]?.name);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await settle();
  check(`${which}: Enter chooses and closes`, !(await is()));
  check(`${which}: focus is back on the trigger`, (await focusedName()) === TRIGGER);
  await page.mouse.click(x, y);
  await settle();
  const after = await snapshot(page);
  check(
    `${which}: the choice is the chosen option now`,
    after?.options.find((o) => o.selected === 'true')?.name === second,
    `chosen=${after?.options.find((o) => o.selected === 'true')?.name}`,
  );
  await page.keyboard.press('Escape');
  await settle();
  check(`${which}: Escape closes it`, !(await is()));
  await page.mouse.click(x, y);
  await settle();
  await page.mouse.click(5, 5);
  await settle();
  check(`${which}: a press outside closes it`, !(await is()));
  await page.evaluate((name) => {
    [...document.querySelectorAll('button,[role=button]')]
      .find((e) => e.getAttribute('aria-label') === name)
      .focus();
  }, TRIGGER);
  await page.keyboard.press('ArrowDown');
  await settle();
  await page.keyboard.press('Tab');
  await settle();
  check(
    `${which}: Tab closes it, focus on the trigger`,
    !(await is()) && (await focusedName()) === TRIGGER,
  );
  // Tab right after a press opened it: focus is still on the trigger, not in the list.
  await page.mouse.click(x, y);
  await settle();
  const opened = await is();
  await page.keyboard.press('Tab');
  await settle();
  const tabbed = `opened=${opened} open after Tab=${await is()} focused=${await focusedName()}`;
  const closedOnTrigger = opened && !(await is()) && (await focusedName()) === TRIGGER;
  // The DOM's own check. Bloom's React `Select` lets this Tab move focus behind its open list
  // (Bloom's bug, not this bench's): reported, not failed, as the React path is the baseline.
  if (which === 'dom')
    check(
      `dom: Tab after a press opened it closes it, focus on the trigger`,
      closedOnTrigger,
      tabbed,
    );
  else console.log(`info react: Tab after a press opened it: ${tabbed}`);
  // Put the choice back for the next run.
  await page.close();
  server.close();
}

await browser.close();
console.log(failures.length ? `${failures.length} failure(s)` : 'all passed');
process.exit(failures.length ? 1 : 0);
