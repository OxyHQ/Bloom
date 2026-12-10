/**
 * @jest-environment jsdom
 */
// `bloom dev web`'s problems panel (`crates/bloomc/src/dom/dev/logbox.ts`): a pill in a corner that
// leaves the app usable, a list on demand with filters, a search, Copy all and the keyboard, the same
// message once with a count, and the compiler's entries gone when the next save compiles. jsdom has
// no layout: where it sits, and how it fits a phone and a desktop, is checked on a real browser.

import { keys } from '../crates/bloomc/src/dom/dev/keys';
import {
  codeOnly,
  consoleText,
  createLogBox,
  type LogBox,
  parseStack,
  type Problem,
} from '../crates/bloomc/src/dom/dev/logbox';

const problem = (over: Partial<Problem> = {}): Problem => ({
  file: 'Sources/App/Home.bloom',
  line: 12,
  column: 7,
  code: 'B0504',
  severity: 'error',
  message: 'a builder line is a view',
  frame:
    'error[B0504]: a builder line is a view\n --> Sources/App/Home.bloom:12:7\n  |\n12 |   count += 1\n  |   ^^^^^^^^^^ not a view\n  |\nhelp: do this in a handler\n  = docs: https://example.test/spec#72',
  help: 'do this in a handler',
  docs: 'https://example.test/spec#72',
  ...over,
});

let box: LogBox;
let opened: string[];
let copied: string[];

const make = (extra: Partial<Parameters<typeof createLogBox>[0]> = {}) =>
  createLogBox({
    openInEditor: (origin) => void opened.push(origin),
    copy: async (text) => void copied.push(text),
    ...extra,
  });

beforeEach(() => {
  sessionStorage.clear();
  opened = [];
  copied = [];
  box = make();
});

afterEach(() => box.destroy());

const root = () => box.host.shadowRoot as ShadowRoot;
const q = <T extends Element = HTMLElement>(selector: string, at: ParentNode = root()): T => {
  const found = at.querySelector(selector);
  if (!found) throw new Error(`no ${selector}`);
  return found as unknown as T;
};
const pill = () => q<HTMLButtonElement>('.pill');
const panel = () => q('.panel');
const items = () => [...root().querySelectorAll<HTMLElement>('.entry')];
const nth = (i: number) => {
  const item = items()[i];
  if (!item) throw new Error(`no entry ${i}`);
  return item;
};
const byText = (text: string) => {
  const found = [...root().querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === text,
  );
  if (!found) throw new Error(`no button ${text}`);
  return found;
};
const active = () => root().activeElement as HTMLElement;
const key = (init: KeyboardEventInit, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true, ...init }));

test('with nothing to say it shows nothing, and nothing covers the page', () => {
  box.flush();
  expect(pill().hidden).toBe(true);
  expect(panel().hidden).toBe(true);
});

test('it blocks the page only with its pill (collapsed) or its panel (open): the host and its box take no press', () => {
  box.setCompile([problem()], []);
  box.flush();
  // the host's own box (the gap, the said status line, any room it takes) passes presses to the page
  expect(box.host.style.pointerEvents).toBe('none');
  const sheet = [...root().querySelectorAll('style')].map((s) => s.textContent).join('\n');
  expect(sheet).toMatch(/\.pill, \.panel \{ pointer-events: auto; \}/);
  expect(sheet).toMatch(/\.status \{[^}]*pointer-events: none;/);
  // no other part of it takes presses back
  const rules = [
    ...sheet
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/([^{}]+)\{([^}]*pointer-events:\s*auto[^}]*)\}/g),
  ].map(([, s]) => s!.trim());
  expect(rules).toEqual(['.pill, .panel']);
  // collapsed: the pill is the one part shown; open: the panel
  expect(pill().hidden).toBe(false);
  expect(panel().hidden).toBe(true);
  pill().click();
  expect(pill().hidden).toBe(true);
  expect(panel().hidden).toBe(false);
});

// jsdom has no PointerEvent: a pointerdown is a plain event of that type.
const press = () => new Event('pointerdown', { bubbles: true, composed: true });
const atWidth = (width: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });

test('a new error never opens the list: the pill pulses; a tap on the pill opens it, a press outside or Esc puts it away', () => {
  atWidth(412);
  try {
    box.setCompile([problem()], []);
    box.flush();
    box.report('runtime', 'error', new Error('second'));
    box.flush();
    expect(box.expanded).toBe(false);
    expect(panel().hidden).toBe(true);
    expect(pill().classList.contains('pulse')).toBe(true);
    // the app could not start: on a phone it still only pulses
    box.announce();
    expect(box.expanded).toBe(false);
    // a tap on the pill opens it, and a press on the pill is not a press outside
    pill().dispatchEvent(press());
    pill().click();
    expect(box.expanded).toBe(true);
    // a press on the page puts it away
    document.body.dispatchEvent(press());
    expect(box.expanded).toBe(false);
    // a press inside the panel does not
    pill().click();
    panel().dispatchEvent(press());
    expect(box.expanded).toBe(true);
    key({ key: 'Escape' });
    expect(box.expanded).toBe(false);
  } finally {
    atWidth(1024);
  }
  // a wider window opens the list when the app could not start: there is nothing else to see
  box.announce();
  expect(box.expanded).toBe(true);
});

test('a compile error is a pill with its counts alone, the list closed: no message is drawn over the app', () => {
  box.setCompile([problem()], [problem({ code: 'B0106', severity: 'warning', message: 'unused' })]);
  box.flush();
  expect(box.host.isConnected).toBe(true);
  expect(pill().hidden).toBe(false);
  expect(panel().hidden).toBe(true);
  expect(q('.count.error', pill()).textContent).toBe('1');
  expect(q('.count.warning', pill()).textContent).toBe('1');
  expect(pill().textContent).toBe('11');
  expect(pill().textContent).not.toContain('a builder line is a view');
  expect(pill().getAttribute('aria-label')).toBe('Bloom: 1 error and 1 warning. Show the problems');
});

test('the pill stands aside while the app shows a menu, a popover, a sheet or a dialog, and comes back when it is gone', () => {
  jest.useFakeTimers();
  try {
    box.setCompile([], [problem({ severity: 'warning', message: 'a button made by hand' })]);
    box.flush();
    expect(pill().hidden).toBe(false);
    // jsdom has no layout: a shown panel is one with a box
    const menu = document.createElement('div');
    menu.className = 'bl-floating';
    menu.getClientRects = () => [new DOMRect(0, 0, 200, 120)] as unknown as DOMRectList;
    document.body.append(menu);
    window.dispatchEvent(new Event('pointerup'));
    jest.advanceTimersByTime(400);
    box.flush();
    expect(pill().hidden).toBe(true);
    // leaving: its exit is not in front any more
    menu.classList.add('bl-floating-out');
    window.dispatchEvent(new Event('pointerup'));
    jest.advanceTimersByTime(400);
    box.flush();
    expect(pill().hidden).toBe(false);
    // a sheet or a dialog (aria-modal) kept built while closed has no box: it hides nothing
    menu.remove();
    const sheet = document.createElement('div');
    sheet.setAttribute('aria-modal', 'true');
    document.body.append(sheet);
    window.dispatchEvent(new Event('keyup'));
    jest.advanceTimersByTime(400);
    box.flush();
    expect(pill().hidden).toBe(false);
    sheet.getClientRects = () => [new DOMRect(0, 0, 412, 600)] as unknown as DOMRectList;
    window.dispatchEvent(new Event('keyup'));
    jest.advanceTimersByTime(400);
    box.flush();
    expect(pill().hidden).toBe(true);
    sheet.remove();
  } finally {
    jest.useRealTimers();
  }
});

test('a status line is said, never drawn over the page', () => {
  box.say('Updated 2 views · 31 ms');
  const status = q('.status');
  expect(status.getAttribute('role')).toBe('status');
  expect(status.textContent).toBe('Updated 2 views · 31 ms');
  const sheet = [...root().querySelectorAll('style')].map((s) => s.textContent).join('\n');
  expect(sheet).toMatch(/\.status \{[^}]*clip-path: inset\(50%\)/);
  expect(pill().hidden).toBe(true);
});

test('a click opens the list: code, message, where, the frame, the help and the docs', () => {
  box.setCompile([problem()], []);
  box.flush();
  pill().click();
  expect(box.expanded).toBe(true);
  expect(panel().hidden).toBe(false);
  expect(pill().hidden).toBe(true);
  const entry = nth(0);
  expect(q('.code', entry).textContent).toBe('B0504');
  expect(q('.message', entry).textContent).toBe('a builder line is a view');
  expect(q('.where', entry).textContent).toBe('Sources/App/Home.bloom:12:7');
  expect(q('.time', entry).textContent).toMatch(/^\d\d:\d\d:\d\d$/);
  // The frame keeps the code and its caret; the heading, the help and the docs are shown on their own.
  expect(q('pre', entry).textContent).toBe('12 |   count += 1\n  |   ^^^^^^^^^^ not a view');
  expect(q('.help', entry).textContent).toBe('help: do this in a handler');
  expect(q<HTMLAnchorElement>('.docs', entry).href).toBe('https://example.test/spec#72');
  q<HTMLButtonElement>('.where', entry).click();
  expect(opened).toEqual(['Sources/App/Home.bloom:12:7']);
  // A compiler entry leaves when the code is fixed, not by hand.
  expect([...entry.querySelectorAll('.entry-actions button')].map((b) => b.textContent)).toEqual([
    'Open in editor',
    'Copy',
  ]);
});

test('Esc minimizes and Alt+Shift+E toggles', () => {
  box.setCompile([problem()], []);
  box.flush();
  key({ altKey: true, shiftKey: true, code: 'KeyE' });
  expect(box.expanded).toBe(true);
  key({ key: 'Escape' });
  expect(box.expanded).toBe(false);
  expect(pill().hidden).toBe(false);
  key({ altKey: true, shiftKey: true, code: 'KeyE' });
  key({ altKey: true, shiftKey: true, code: 'KeyE' });
  expect(box.expanded).toBe(false);
});

test('the same message again is one entry with a count: a loop never floods it', () => {
  const told: number[] = [];
  box.destroy();
  box = make({ onNew: (e) => void told.push(e.count) });
  for (let i = 0; i < 1000; i += 1) box.report('console', 'warning', ['render took %dms', 5]);
  box.report('console', 'error', ['other']);
  box.expand();
  expect(box.entries().map((e) => [e.title, e.message, e.count])).toEqual([
    ['console.error', 'other', 1],
    ['console.warn', 'render took 5ms', 1000],
  ]);
  expect(items()).toHaveLength(2);
  expect(q('.repeat').textContent).toBe('×1000');
  // The terminal hears it once, then at 10, 100 and 1000 repeats.
  expect(told).toEqual([1, 10, 100, 1000, 1]);
});

test('filters with their counts, a search, and logs that never reach the pill', () => {
  box.setCompile(
    [problem()],
    [problem({ code: 'B0106', severity: 'warning', message: 'unused x' })],
  );
  box.report('runtime', 'error', new TypeError('x is undefined'));
  box.report('console', 'info', ['loaded', 3], 'console.log');
  box.flush();
  expect(q('.count.error', pill()).textContent).toBe('2');
  box.expand();
  const counts = () =>
    [...root().querySelectorAll('.filter')].map((b) => b.getAttribute('aria-label'));
  expect(counts()).toEqual(['All: 4', 'Errors: 2', 'Warnings: 1', 'Logs: 1']);
  q<HTMLButtonElement>('.filter:nth-child(3)').click();
  expect(items().map((e) => q('.message', e).textContent)).toEqual(['unused x']);
  q<HTMLButtonElement>('.filter:nth-child(4)').click();
  expect(items().map((e) => q('.message', e).textContent)).toEqual(['loaded 3']);
  q<HTMLButtonElement>('.filter:nth-child(1)').click();
  const search = q<HTMLInputElement>('input[type=search]');
  search.value = 'UNDEFINED';
  search.dispatchEvent(new Event('input'));
  box.flush();
  expect(items().map((e) => q('.message', e).textContent)).toEqual(['x is undefined']);
  search.value = 'nothing like it';
  search.dispatchEvent(new Event('input'));
  box.flush();
  expect(q('.empty').textContent).toBe('Nothing matches the filter.');
});

test('Copy all is every entry as Markdown, with its place, frame and stack', async () => {
  box.setBuild({ label: 'Built', time: Date.now(), files: 12, errors: 1 });
  box.setCompile([problem()], []);
  const error = new Error('boom');
  error.stack = `Error: boom\n    at f (${location.origin}/@m/A.bloom?v=1:2:3)`;
  box.report('runtime', 'error', error);
  box.expand();
  expect(q('.build').textContent).toMatch(/^Built \d\d:\d\d:\d\d · 12 modules · 1 error$/);
  byText('Copy all').click();
  await Promise.resolve();
  const text = copied[0] ?? '';
  expect(text).toContain('## Bloom dev: 2 errors, 0 warnings');
  expect(text).toContain('Last build: Built at');
  expect(text).toContain(
    '### Compile error [B0504]\n\na builder line is a view\n\nat `Sources/App/Home.bloom:12:7`',
  );
  expect(text).toContain('```\n12 |   count += 1\n  |   ^^^^^^^^^^ not a view\n```');
  expect(text).toContain('help: do this in a handler');
  expect(text).toContain('### Uncaught error\n\nboom');
  expect(text).toContain('at f (A.bloom (generated 2:3))');
});

test('Clear takes every page entry, Dismiss all the ones shown, and a successful save keeps the logs', () => {
  box.report('runtime', 'error', new TypeError('x is undefined'));
  box.report('rejection', 'error', 'offline');
  box.report('console', 'info', ['hello'], 'console.log');
  box.expand();
  expect(items().map((e) => q('.badge', e).textContent)).toEqual([
    'Unhandled rejection',
    'Uncaught TypeError',
    'console.log',
  ]);
  q<HTMLButtonElement>('.entry-actions button:last-child', nth(0)).click();
  box.flush();
  expect(box.entries().map((e) => e.message)).toEqual(['x is undefined', 'hello']);
  box.clearPage();
  box.flush();
  expect(box.entries().map((e) => e.message)).toEqual(['hello']);
  box.report('runtime', 'error', new Error('again'));
  box.setFilter('errors');
  byText('Dismiss all').click();
  box.flush();
  expect(box.entries().map((e) => e.message)).toEqual(['hello']);
  byText('Clear').click();
  box.flush();
  expect(box.entries()).toEqual([]);
});

test('the next save that compiles takes the errors away', () => {
  box.setCompile([problem()], []);
  box.report('update', 'error', new Error('boom'), 'The update could not be applied');
  box.flush();
  expect(q('.count.error', pill()).textContent).toBe('2');
  box.setCompile([], []);
  box.clearPage();
  box.flush();
  expect(box.entries()).toEqual([]);
  expect(pill().hidden).toBe(true);
});

test('Pause logs drops the console, not the errors', () => {
  box.expand();
  byText('Pause logs').click();
  expect(box.paused).toBe(true);
  box.report('console', 'error', ['dropped']);
  box.report('runtime', 'error', new Error('kept'));
  box.flush();
  expect(box.entries().map((e) => e.message)).toEqual(['kept']);
  expect(byText('Logs paused').getAttribute('aria-pressed')).toBe('true');
});

test('the keyboard: ↓ and ↑ between entries, Enter shows the stack, c copies', async () => {
  const error = new Error('first');
  error.stack = `Error: first\n    at f (${location.origin}/@m/@rt/core.ts?v=1:2:3)`;
  box.report('runtime', 'error', error);
  box.report('runtime', 'error', new Error('second'));
  box.expand();
  const search = q<HTMLInputElement>('input[type=search]');
  search.focus();
  key({ key: 'ArrowDown' }, search);
  expect(active().getAttribute('aria-label')).toBe('Uncaught error: second');
  key({ key: 'ArrowDown' }, active());
  expect(active().getAttribute('aria-label')).toBe('Uncaught error: first');
  key({ key: 'Enter' }, active());
  // The stack opens with Bloom's runtime frames hidden, a click away.
  expect(q('.stack-toggle', nth(1)).getAttribute('aria-expanded')).toBe('true');
  expect(nth(1).querySelectorAll('.stack li')).toHaveLength(0);
  // The focus stays on the entry across a redraw.
  expect(active().getAttribute('aria-label')).toBe('Uncaught error: first');
  q<HTMLButtonElement>('.frames', nth(1)).click();
  expect([...nth(1).querySelectorAll('.stack li')].map((l) => l.textContent)).toEqual([
    'f · @rt/core.ts (generated 2:3)',
  ]);
  nth(1).focus();
  key({ key: 'ArrowUp' }, active());
  key({ key: 'c' }, active());
  await Promise.resolve();
  expect(copied[0]).toContain('### Uncaught error\n\nsecond');
});

test('a reload keeps the filter and the pause, and starts with the pill alone even if the list was open', () => {
  box.expand();
  box.setFilter('warnings');
  box.setPaused(true);
  box.destroy();
  box = make();
  box.setCompile([problem()], []);
  box.flush();
  // every load starts collapsed: a sheet left open on a phone took the page's taps after each reload
  expect(box.expanded).toBe(false);
  expect(pill().hidden).toBe(false);
  expect(panel().hidden).toBe(true);
  expect(JSON.parse(sessionStorage.getItem('bloom-dev:logbox') ?? '{}')).not.toHaveProperty(
    'expanded',
  );
  expect(box.paused).toBe(true);
  expect(q('.filter[aria-pressed=true]').textContent).toContain('Warnings');
  // No storage at all: it starts closed, as it always does.
  const getItem = Storage.prototype.getItem;
  Storage.prototype.getItem = () => {
    throw new Error('blocked');
  };
  try {
    box.destroy();
    box = make();
    expect(box.expanded).toBe(false);
  } finally {
    Storage.prototype.getItem = getItem;
  }
});

test('a stack line is read back to its source, which becomes the entry`s origin', async () => {
  box.destroy();
  const asked: string[] = [];
  box = make({
    resolve: async (line) => {
      asked.push(`${line.module}:${line.line}:${line.column}`);
      return line.module === 'Sources/App/Home.bloom'
        ? { file: 'Sources/App/Home.bloom', line: 9, column: 5, frame: '> 9 | Text(x)' }
        : null;
    },
  });
  const error = new Error('x is undefined');
  error.stack = [
    'Error: x is undefined',
    `    at body (${location.origin}/@m/Sources/App/Home.bloom?v=ab.3:120:15)`,
    `    at build (${location.origin}/@m/@rt/core.ts?v=ab.0:40:2)`,
  ].join('\n');
  box.report('runtime', 'error', error);
  await new Promise((r) => setTimeout(r, 0));
  box.expand();
  // The runtime's own lines are not asked about.
  expect(asked).toEqual(['Sources/App/Home.bloom:120:15']);
  expect(q('.where', nth(0)).textContent).toBe('Sources/App/Home.bloom:9:5');
  expect(q('pre', nth(0)).textContent).toBe('> 9 | Text(x)');
  q<HTMLButtonElement>('.stack-toggle', nth(0)).click();
  expect([...nth(0).querySelectorAll('.stack li')].map((l) => l.textContent)).toEqual([
    'body · Sources/App/Home.bloom:9:5',
  ]);
  q<HTMLButtonElement>('.stack button', nth(0)).click();
  expect(opened).toEqual(['Sources/App/Home.bloom:9:5']);
});

test('stacks of V8, Firefox and Safari', () => {
  const o = 'http://localhost:4317';
  expect(
    parseStack(`Error: a\n    at f (${o}/@m/A.bloom?v=1:2:3)\n    at ${o}/x.js:4:5`, o),
  ).toEqual([
    { name: 'f', url: `${o}/@m/A.bloom?v=1`, line: 2, column: 3, module: 'A.bloom' },
    { name: '', url: `${o}/x.js`, line: 4, column: 5, module: null },
  ]);
  expect(parseStack(`f@${o}/@m/Sources/B%20C.bloom?v=1:7:8`, o)[0]).toMatchObject({
    name: 'f',
    line: 7,
    column: 8,
    module: 'Sources/B C.bloom',
  });
});

test('console words and frames', () => {
  expect(consoleText(['%s has %d items %c!', 'list', 3, 'color: red'])).toBe('list has 3 items !');
  expect(consoleText(['a', { b: 1 }, new Error('c')])).toBe('a {"b":1} c');
  expect(codeOnly('warning[B1]: m\n --> a:1:1\n |\n1 | x\n | ^')).toBe('1 | x\n | ^');
});

test('shortcut labels follow the system: ⌥⇧E and ⌥-click on a Mac, Alt+Shift+E elsewhere', () => {
  expect(keys('Alt+Shift+E', true)).toBe('⌥⇧E');
  expect(keys('Alt+click', true)).toBe('⌥-click');
  expect(keys('Mod+K', true)).toBe('⌘K');
  expect(keys('Alt+Shift+E', false)).toBe('Alt+Shift+E');
  expect(keys('Alt+click', false)).toBe('Alt+click');
  expect(keys('Mod+K', false)).toBe('Ctrl+K');
});
