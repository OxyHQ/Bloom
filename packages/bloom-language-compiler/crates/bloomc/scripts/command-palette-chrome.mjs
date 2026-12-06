#!/usr/bin/env node
// `.keyboardShortcut(…)` and `Command` on the DOM build, in a real browser: Cmd+K (Ctrl+K off a Mac) opens the palette even from a text
// field, Cmd+/ and Cmd+, are shortcuts of the screen, a bare key is a text field's own, a global shortcut works over the palette, a
// disabled view takes none; the palette filters, drives its list with the keyboard, runs a command and closes, closes with Escape and a
// press on its backdrop, and names its parts for assistive technology. Builds `crates/native/tests/command-palette` for the DOM, serves it
// and drives it with playwright-core.
//
//   BLOOM=path/to/bloom CHROME_PATH=path/to/chrome PLAYWRIGHT_CORE=path/to/playwright-core \
//     node crates/bloomc/scripts/command-palette-chrome.mjs
//
// Not part of `cargo test`: it needs Chrome.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cpSync, createReadStream, existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const chrome =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bloom = process.env.BLOOM ?? 'bloom';
const playwright = [
  process.env.PLAYWRIGHT_CORE,
  join(homedir(), 'Developer/OxyHQ/Gemies/node_modules/playwright-core'),
]
  .filter(Boolean)
  .map((path) => {
    try {
      return createRequire(import.meta.url)(path);
    } catch {}
  })
  .find(Boolean);
if (!playwright)
  throw new Error('playwright-core not found (set PLAYWRIGHT_CORE to its directory)');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const build = (fixture, prefix) => {
  const root = mkdtempSync(join(tmpdir(), prefix));
  cpSync(join(here, '../../native/tests', fixture), root, { recursive: true });
  const result = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error(`bloom build web failed for ${fixture}`);
  return join(root, '.bloom/dist/web');
};
const dist = build('command-palette', 'command-palette-web-');
const plain = build('toast', 'command-palette-none-');
const entry = readFileSync(join(plain, 'entry.js'), 'utf8');
check(
  !entry.includes('bl-command') &&
    !entry.includes('aria-activedescendant') &&
    !readFileSync(join(plain, 'bloom.css'), 'utf8').includes('.bl-command'),
  'a page with no palette carries none of its code or rules',
);
check(!entry.includes('pagedown'), 'a page that declares no shortcut carries none of the engine');
check(
  readFileSync(join(dist, 'bloom.css'), 'utf8').includes('.bl-command-item'),
  'a page with a palette carries its rules',
);

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};
const server = await new Promise((done) => {
  const s = createServer((request, response) => {
    const base = resolve(dist);
    const path = resolve(
      base,
      `.${request.url === '/' ? '/index.html' : request.url.split('?')[0]}`,
    );
    if (!path.startsWith(base + sep) || !existsSync(path) || !statSync(path).isFile())
      return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  });
  s.listen(0, () => done(s));
});
const url = `http://localhost:${server.address().port}/`;
const browser = await playwright.chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox'],
});
try {
  for (const platform of ['MacIntel', 'Linux x86_64']) {
    const mac = platform === 'MacIntel';
    const mod = mac ? 'Meta' : 'Control';
    const other = mac ? 'Control' : 'Meta';
    const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
    await context.addInitScript((value) => {
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => value });
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined });
    }, platform);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForSelector('button');
    const text = (needle) => page.getByText(needle, { exact: true }).count();
    const palette = () => page.locator('.bl-command').count();
    const last = () => page.evaluate(() => document.body.innerText.match(/last (.*)/)?.[1] ?? null);
    const count = () =>
      page.evaluate(() => Number(document.body.innerText.match(/count (\d+)/)?.[1]));
    const tag = `[${mac ? 'Mac' : 'PC'}]`;

    // --- Shortcuts of the screen.
    await page.keyboard.press(`${mod}+/`);
    check((await count()) === 1, `${tag} ${mod}+/ presses its button`);
    await page.keyboard.press(`${mod}+,`);
    check((await last()) === 'settings', `${tag} ${mod}+, presses its button`);
    await page.keyboard.press(`${other}+/`);
    check((await count()) === 1, `${tag} ${other}+/ is not the shortcut on this platform`);
    await page.keyboard.press(`${mod}+Shift+/`);
    check(
      (await count()) === 1,
      `${tag} a shortcut is held exactly (an extra Shift is another key)`,
    );
    await page.keyboard.press('j');
    check((await last()) === 'j', `${tag} a bare key is a shortcut too`);
    await page.keyboard.press(`${mod}+o`);
    check((await last()) === 'j', `${tag} a disabled view takes no shortcut`);

    // Text fields keep their keys, unless the shortcut asks for them.
    await page.locator('input').first().focus();
    await page.keyboard.press('j');
    check(
      (await last()) === 'j' && (await page.locator('input').first().inputValue()) === 'j',
      `${tag} a bare key typed in a field is the field's`,
    );
    await page.keyboard.press(`${mod}+/`);
    check((await count()) === 1, `${tag} a shortcut does not fire in a field unless it says so`);
    await page.keyboard.press(`${mod}+k`);
    await page.waitForSelector('.bl-command');
    check(
      (await palette()) === 1,
      `${tag} ${mod}+K opens the palette, from a text field too (.textFields)`,
    );

    // --- The palette.
    const info = await page.evaluate(() => {
      const panel = document.querySelector('.bl-command');
      const input = panel.querySelector('input');
      const list = panel.querySelector('[role=listbox]');
      return {
        dialog: panel.getAttribute('role'),
        modal: panel.getAttribute('aria-modal'),
        name: panel.getAttribute('aria-label'),
        combobox: input.getAttribute('role'),
        controls: input.getAttribute('aria-controls') === list.id,
        focused: document.activeElement === input,
        options: [...list.querySelectorAll('[role=option]')].map((o) => o.textContent),
        groups: [...list.querySelectorAll('[role=group]')].length,
        active: document.getElementById(input.getAttribute('aria-activedescendant'))?.textContent,
        status: panel.querySelector('[role=status]').textContent,
        page:
          document.querySelector('#root').closest('[inert]') !== null ||
          document.querySelector('#root')?.hasAttribute('inert'),
      };
    });
    check(
      info.dialog === 'dialog' && info.modal === 'true' && info.name === 'Command palette',
      `${tag} a named modal dialog (${JSON.stringify([info.dialog, info.name])})`,
    );
    check(
      info.combobox === 'combobox' && info.controls && info.focused,
      `${tag} the field is a combobox that controls the list, and has the focus`,
    );
    check(
      info.options.length === 4 && info.groups === 1,
      `${tag} four commands, one group (${info.options.join(' | ')})`,
    );
    check(
      info.active?.startsWith('Open settings'),
      `${tag} the first command that can run is active (${info.active})`,
    );
    check(info.status === '4 results', `${tag} a polite status counts them (${info.status})`);
    check(info.page, `${tag} the page under it is inert`);

    // Keyboard.
    await page.keyboard.press('ArrowDown');
    const second = await page.evaluate(() => document.querySelector('[data-active]')?.textContent);
    check(second?.startsWith('New gemie'), `${tag} ArrowDown moves to the next (${second})`);
    await page.keyboard.press('ArrowDown');
    const third = await page.evaluate(() => document.querySelector('[data-active]')?.textContent);
    check(third === 'Sign out', `${tag} and goes on (${third})`);
    await page.keyboard.press('ArrowDown');
    const wrapped = await page.evaluate(() => document.querySelector('[data-active]')?.textContent);
    check(
      wrapped?.startsWith('Open settings'),
      `${tag} the disabled command is skipped and the list wraps (${wrapped})`,
    );
    await page.keyboard.press('ArrowUp');
    check(
      (await page.evaluate(() => document.querySelector('[data-active]')?.textContent)) ===
        'Sign out',
      `${tag} ArrowUp goes back, wrapping the other way`,
    );
    await page.keyboard.press('End');
    await page.keyboard.press('Home');
    check(
      (await page.evaluate(() => document.querySelector('[data-active]')?.textContent))?.startsWith(
        'Open settings',
      ),
      `${tag} Home and End jump`,
    );

    // Search: the subtitle, a keyword, the group title going with its last command, and the empty state.
    await page.keyboard.type('add');
    const byKeyword = await page.evaluate(() =>
      [...document.querySelectorAll('.bl-command-item:not([hidden])')].map((o) => o.textContent),
    );
    check(
      byKeyword.length === 1 && byKeyword[0].startsWith('New gemie'),
      `${tag} a keyword matches ("add": ${byKeyword.join(' | ')})`,
    );
    check(
      (await page.evaluate(() => document.querySelector('.bl-command-status').textContent)) ===
        '1 result',
      `${tag} the status follows (1 result)`,
    );
    await page.locator('.bl-command input').fill('create');
    check(
      (await page.locator('.bl-command-item:not([hidden])').count()) === 1,
      `${tag} the subtitle matches too`,
    );
    await page.locator('.bl-command input').fill('sign');
    check(
      (await page.locator('.bl-command-group:not([hidden])').count()) === 0 &&
        (await page.locator('.bl-command-item:not([hidden])').count()) === 1,
      `${tag} a group with no match goes with its commands`,
    );
    await page.locator('.bl-command input').fill('zzz');
    const empty = await page.evaluate(() => ({
      shown: !document.querySelector('.bl-command-empty').hidden,
      text: document.querySelector('.bl-command-empty').textContent,
      list: getComputedStyle(document.querySelector('.bl-command-list')).display,
    }));
    check(
      empty.shown && empty.text === 'No results found.' && empty.list === 'none',
      `${tag} nothing matching says so (${JSON.stringify(empty)})`,
    );
    await page.keyboard.press('Enter');
    check((await palette()) === 1, `${tag} Enter with nothing active runs nothing`);

    // A global shortcut works over the palette; a screen's does not (the page is inert).
    await page.keyboard.press(`${mod}+g`);
    await page.waitForTimeout(50);
    check((await last()) === 'global', `${tag} a global shortcut works over the palette`);
    await page.keyboard.press(`${mod}+,`);
    check(
      (await last()) === 'global',
      `${tag} a screen's shortcut waits while the palette is open`,
    );

    // Escape closes it, and the focus goes back.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    check((await palette()) === 0, `${tag} Escape closes the palette`);
    check(
      (await page.evaluate(() => document.activeElement?.tagName)) !== 'BODY',
      `${tag} and the focus goes back to the page`,
    );

    // Reopening starts over; Enter runs the active command, which closes first.
    await page.keyboard.press(`${mod}+k`);
    await page.waitForSelector('.bl-command');
    check(
      (await page.locator('.bl-command input').inputValue()) === '',
      `${tag} it opens with nothing typed`,
    );
    await page.keyboard.type('gemie');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    check(
      (await last()) === 'new gemie' && (await palette()) === 0,
      `${tag} Enter runs the command and the palette closes (${await last()})`,
    );

    // A press on a command runs it; hovering moves the active row; a disabled one does nothing.
    await page.keyboard.press(`${mod}+k`);
    await page.waitForSelector('.bl-command');
    await page.getByText('Locked', { exact: true }).click({ force: true });
    check(
      (await palette()) === 1 && (await last()) === 'new gemie',
      `${tag} a disabled command does nothing`,
    );
    await page.getByText('Sign out', { exact: true }).hover();
    check(
      (await page.evaluate(() => document.querySelector('[data-active]')?.textContent)) ===
        'Sign out',
      `${tag} the pointer moves the active command`,
    );
    await page.getByText('Sign out', { exact: true }).click();
    await page.waitForTimeout(400);
    check(
      (await last()) === 'sign out' && (await palette()) === 0,
      `${tag} a press runs a command and closes`,
    );

    // The backdrop closes it.
    await page.keyboard.press(`${mod}+k`);
    await page.waitForSelector('.bl-command');
    await page.locator('.bl-dialog-backdrop').click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(400);
    check((await palette()) === 0, `${tag} a press on the backdrop closes it`);

    // After the palette, the screen's shortcuts are back; and the page is live again.
    await page.keyboard.press(`${mod}+/`);
    check((await count()) === 2, `${tag} the screen's shortcuts are live again`);
    check(errors.length === 0, `${tag} no page errors (${errors.join('; ')})`);
    await context.close();
    void text;
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
