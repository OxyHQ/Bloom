#!/usr/bin/env node
// A dialog's declarative chrome in Chrome (ADR 0004), on the bench screen that presents one from
// `.title`, `.message` and `.buttons` (Confirm), built both ways: the React path (Bloom's
// `Dialog.web.tsx`, `DialogContent`'s title, description and `ActionRow`) and the DOM renderer.
//
// - **Parity, open:** light and dark, the panel's box; each text (the title, the message, the
//   content) by its text: its box, size, weight, line height and colour; each action by its name:
//   its box, its label's type, and its paint at its middle and its start; where focus lands.
// - **Behaviour, both builds:** real input only (`page.mouse`, `page.keyboard`):
//   - a closing action closes the dialog and its work runs once it has closed;
//   - an action with `shouldCloseOnPress: false` runs and the dialog stays;
//   - Escape closes it; focus is back on the opener; Tab stays in the panel.
//
//   node verify-confirm.mjs --react <dir> --dom <dir> [--opener "Delete draft"] [--px 1]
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
const OPENER = arg('opener', 'Delete draft');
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

const ACTIONS = ['Delete', 'Keep editing', 'Save a copy'];
const TEXTS = [
  'Delete this draft?',
  "This can't be undone.",
  'Your draft and its attachments are removed from every device.',
];

/** The opener's centre. */
const opener = (page) =>
  page.evaluate((name) => {
    const t = [...document.querySelectorAll('button,[role=button]')].find(
      (e) => e.getAttribute('aria-label') === name,
    );
    const r = t.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, OPENER);

/** The open dialog as the person sees it. */
const snapshot = (page) =>
  page.evaluate(
    (ACTIONS, TEXTS) => {
      const dialog = document.querySelector('[role=dialog]');
      if (!dialog) return null;
      const box = (e) => {
        const r = e.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
      };
      const leaf = (root, text) =>
        [...root.querySelectorAll('*')].find(
          (n) =>
            n.textContent.trim() === text &&
            ![...n.children].some((c) => c.textContent.trim() === text),
        );
      const type = (e) => {
        const cs = getComputedStyle(e);
        return [cs.fontSize, cs.fontWeight, cs.lineHeight, cs.letterSpacing, cs.color];
      };
      const texts = TEXTS.map((t) => {
        const e = leaf(dialog, t);
        return e ? { text: t, box: box(e), type: type(e) } : { text: t, missing: true };
      });
      const actions = ACTIONS.map((name) => {
        const b = [...dialog.querySelectorAll('button,[role=button]')].find(
          (e) => e.getAttribute('aria-label') === name,
        );
        if (!b) return { name, missing: true };
        const label = leaf(b, name);
        return {
          name,
          box: box(b),
          label: label ? box(label) : null,
          type: label ? type(label) : null,
          disabled: b.disabled === true || b.getAttribute('aria-disabled') === 'true',
        };
      });
      const active = document.activeElement;
      return {
        box: box(dialog),
        texts,
        actions,
        focused:
          active?.getAttribute('aria-label') ?? active?.getAttribute('role') ?? active?.tagName,
        labelledBy: dialog.getAttribute('aria-labelledby')
          ? document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent
          : null,
        describedBy: dialog.getAttribute('aria-describedby')
          ? document.getElementById(dialog.getAttribute('aria-describedby'))?.textContent
          : null,
      };
    },
    ACTIONS,
    TEXTS,
  );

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
    const [x, y] = await opener(page);
    await page.mouse.click(x, y);
    await settle(700);
    await page.mouse.move(0, 0);
    await settle(300);
    const s = await snapshot(page);
    if (s) {
      // Off the labels: each action's start (8px in, mid height) and the panel's padding.
      const points = s.actions
        .filter((a) => !a.missing)
        .map((a) => [a.box[0] + 8, a.box[1] + a.box[3] / 2]);
      points.push([s.box[0] + 6, s.box[1] + s.box[3] / 2]);
      s.paint = await pixels(page, points);
    }
    seen[which] = s;
    await page.close();
    server.close();
  }
  const { react, dom } = seen;
  check(`${scheme}: the dialog opens on a press, both builds`, !!react && !!dom);
  if (!react || !dom) continue;
  check(
    `${scheme}: the panel's box`,
    near(react.box, dom.box),
    `react=${react.box} dom=${dom.box}`,
  );
  react.texts.forEach((t, i) => {
    const d = dom.texts[i];
    check(`${scheme}: "${t.text}" is drawn, both builds`, !t.missing && !d.missing);
    if (t.missing || d.missing) return;
    check(`${scheme}: "${t.text}" box`, near(t.box, d.box), `react=${t.box} dom=${d.box}`);
    check(
      `${scheme}: "${t.text}" type`,
      t.type.join() === d.type.join(),
      `react=${t.type} dom=${d.type}`,
    );
  });
  react.actions.forEach((a, i) => {
    const d = dom.actions[i];
    check(`${scheme}: "${a.name}" is a button, both builds`, !a.missing && !d.missing);
    if (a.missing || d.missing) return;
    check(`${scheme}: "${a.name}" box`, near(a.box, d.box), `react=${a.box} dom=${d.box}`);
    // The label's text where it is: its centre and height (which element carries the label's 4px
    // padding differs: react-native-web's Text, the DOM's label span).
    const centre = (b) => b && [b[0] + b[2] / 2, b[1] + b[3] / 2, b[3]];
    check(
      `${scheme}: "${a.name}" label`,
      near(centre(a.label), centre(d.label)),
      `react=${centre(a.label)} dom=${centre(d.label)}`,
    );
    check(
      `${scheme}: "${a.name}" type`,
      a.type?.join() === d.type?.join(),
      `react=${a.type} dom=${d.type}`,
    );
  });
  react.paint.forEach((p, i) =>
    check(
      `${scheme}: paint, ${ACTIONS[i] ?? 'the panel'}`,
      near(p, dom.paint[i]),
      `react=${p} dom=${dom.paint[i]}`,
    ),
  );
  check(
    `${scheme}: focus on open`,
    react.focused === dom.focused,
    `react=${react.focused} dom=${dom.focused}`,
  );
  check(
    `${scheme}: named by its title, described by its message`,
    react.labelledBy === dom.labelledBy && react.describedBy === dom.describedBy,
    `react=${react.labelledBy}|${react.describedBy} dom=${dom.labelledBy}|${dom.describedBy}`,
  );
}

// ---- behaviour, both builds -----------------------------------------------------------------
for (const which of ['react', 'dom']) {
  const { page, server } = await open(which, 'light');
  const is = async () => !!(await page.$('[role=dialog]'));
  const result = () =>
    page.evaluate(() =>
      document.querySelector('[data-testid="confirm-result"]')?.textContent?.trim(),
    );
  const focusedName = () =>
    page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName,
    );
  const pressAction = async (name) => {
    const at = await page.evaluate((name) => {
      const b = [
        ...document.querySelectorAll('[role=dialog] button,[role=dialog] [role=button]'),
      ].find((e) => e.getAttribute('aria-label') === name);
      const r = b.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }, name);
    await page.mouse.click(at[0], at[1]);
  };
  const [x, y] = await opener(page);

  await page.mouse.click(x, y);
  await settle(600);
  check(`${which}: a press opens it`, await is());
  await pressAction('Save a copy');
  await settle(400);
  check(
    `${which}: shouldCloseOnPress false runs and stays open`,
    (await is()) && (await result()) === 'Last: copy',
    `${await result()}`,
  );
  await pressAction('Delete');
  await settle(40);
  const during = await result();
  await settle(500);
  check(`${which}: a closing action closes it`, !(await is()));
  check(
    `${which}: its work runs once the dialog has closed`,
    during === 'Last: copy' && (await result()) === 'Last: delete',
    `during=${during} after=${await result()}`,
  );
  check(
    `${which}: focus is back on the opener`,
    (await focusedName()) === OPENER,
    `focused=${await focusedName()}`,
  );

  await page.mouse.click(x, y);
  await settle(600);
  await pressAction('Keep editing');
  await settle(600);
  check(
    `${which}: the cancel action closes it and runs`,
    !(await is()) && (await result()) === 'Last: keep',
    `${await result()}`,
  );

  await page.mouse.click(x, y);
  await settle(600);
  const inside = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    await settle(80);
    inside.push(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
  }
  check(`${which}: Tab stays in the panel`, inside.every(Boolean), `${inside}`);
  await page.keyboard.press('Escape');
  await settle(600);
  check(
    `${which}: Escape closes it, and runs no action`,
    !(await is()) && (await result()) === 'Last: keep',
    `${await result()}`,
  );
  check(
    `${which}: focus is back on the opener after Escape`,
    (await focusedName()) === OPENER,
    `focused=${await focusedName()}`,
  );
  await page.close();
  server.close();
}

await browser.close();
console.log(failures.length ? `${failures.length} failure(s)` : 'all passed');
process.exit(failures.length ? 1 : 0);
