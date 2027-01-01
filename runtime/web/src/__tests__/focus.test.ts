/** @jest-environment jsdom */
// The D-pad's focus on the DOM (`focus.ts`, `docs/tv.mdx` §2): `.focusable()` a keyboard stop, `.focusSection()` coming back to the view
// it left, `.defaultFocus()` its first entry, and the remote's keys (`.onMoveCommand`, `.onPlayPauseCommand`, `.onExitCommand`) heard
// while the focus is in the view, which then keep them.

import {
  floatingFocus,
  focusedBinding,
  m$defaultFocus,
  m$focusable,
  m$focusScrollAnchor,
  m$focusSection,
  m$onExitCommand,
  m$onFocusChange,
  m$onMoveCommand,
  m$onPlayPauseCommand,
} from '../focus';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { $signal, root } from '../reactive';

const drawn: (() => void)[] = [];

/** `build` drawn in the page until the test ends. */
function draw<T>(build: () => T): T {
  let made!: T;
  drawn.push(
    root((stop) => {
      made = build();
      return stop;
    }),
  );
  return made;
}

function key(target: EventTarget, init: KeyboardEventInit & { key: string }): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function button(text: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  return b;
}

afterEach(() => {
  for (const dispose of drawn.splice(0)) dispose();
  document.body.replaceChildren();
});

test('.focusable() is a stop of the keyboard, .focusable(false) out of the order', async () => {
  const on = draw(() => m$focusable(document.createElement('div')));
  const off = draw(() => {
    const press = document.createElement('div');
    m$focusable(press, false);
    // A press after it makes the view a stop; the chain's `false` still takes it out.
    press.tabIndex = 0;
    return press;
  });
  expect(on.tabIndex).toBe(0);
  await Promise.resolve();
  expect(off.tabIndex).toBe(-1);
});

test('a section gives the focus back to the view it left, and its default the first time', () => {
  const outside = button('rail');
  const [a, b, c] = [button('a'), button('b'), button('c')];
  const row = draw(() => {
    const r = document.createElement('div');
    m$defaultFocus(b);
    r.append(a, b, c);
    return m$focusSection(r);
  });
  document.body.append(outside, row);
  outside.focus();
  // The first entry goes to the default view, whichever the move reached first.
  a.focus();
  expect(document.activeElement).toBe(b);
  c.focus();
  outside.focus();
  // Coming back, the view it left.
  a.focus();
  expect(document.activeElement).toBe(c);
});

test('a section that does not remember enters at its default view every time', () => {
  const outside = button('page');
  const [a, b, c] = [button('switch'), button('home'), button('search')];
  const rail = draw(() => {
    const r = document.createElement('div');
    m$defaultFocus(b);
    r.append(a, b, c);
    return m$focusSection(r, false);
  });
  document.body.append(outside, rail);
  outside.focus();
  c.focus();
  expect(document.activeElement).toBe(b);
  a.focus();
  outside.focus();
  // Coming back, the default view again, not the one it left.
  c.focus();
  expect(document.activeElement).toBe(b);
});

test('.onMoveCommand hears the arrows while the focus is inside, and keeps them', () => {
  const moves: string[] = [];
  const inner = button('card');
  const view = draw(() => {
    const v = document.createElement('div');
    v.append(inner);
    return m$onMoveCommand(v, (direction) => moves.push(direction));
  });
  document.body.append(view);
  const left = key(inner, { key: 'ArrowLeft' });
  key(inner, { key: 'ArrowDown' });
  const letter = key(inner, { key: 'a' });
  expect(moves).toEqual(['left', 'down']);
  expect(left.defaultPrevented).toBe(true);
  expect(letter.defaultPrevented).toBe(false);
});

test('.onPlayPauseCommand and .onExitCommand hear the remote', () => {
  const heard: string[] = [];
  const inner = button('player');
  const view = draw(() => {
    const v = document.createElement('div');
    v.append(inner);
    m$onPlayPauseCommand(v, () => heard.push('playPause'));
    return m$onExitCommand(v, () => heard.push('exit'));
  });
  document.body.append(view);
  key(inner, { key: 'MediaPlayPause' });
  key(inner, { key: 'Escape' });
  key(inner, { key: 'Enter' });
  expect(heard).toEqual(['playPause', 'exit']);
});

test('.onFocusChange hears the focus come into the view and leave it, not its moves inside', () => {
  const heard: boolean[] = [];
  const first = button('home');
  const second = button('search');
  const outside = button('page');
  const rail = draw(() => {
    const v = document.createElement('nav');
    v.append(first, second);
    return m$onFocusChange(v, (focused) => heard.push(focused));
  });
  document.body.append(rail, outside);
  first.focus();
  second.focus();
  outside.focus();
  expect(heard).toEqual([true, false]);
});

test('a focus-only action survives entering a floating menu, a submenu and returning', () => {
  const heard: boolean[] = [];
  const trigger = button('options');
  const menu = document.createElement('div');
  const sub = document.createElement('div');
  const first = button('first');
  const second = button('more');
  const nested = button('nested');
  const outside = button('page');
  const row = draw(() => {
    const v = document.createElement('div');
    v.append(trigger);
    return m$onFocusChange(v, (focused) => heard.push(focused));
  });
  menu.append(first, second);
  sub.append(nested);
  document.body.append(row, menu, sub, outside);
  floatingFocus(menu, trigger);
  floatingFocus(sub, second);
  trigger.focus();
  first.focus();
  second.focus();
  nested.focus();
  second.focus();
  trigger.focus();
  expect(heard).toEqual([true]);
  first.focus();
  outside.focus();
  expect(heard).toEqual([true, false]);
  floatingFocus(menu, null);
  trigger.focus();
  first.focus();
  expect(heard).toEqual([true, false, true, false]);
});

test('.defaultFocus() takes no focus where a pointer drives the page', () => {
  const b = draw(() => m$defaultFocus(button('first')));
  document.body.append(b);
  expect(document.activeElement).toBe(document.body);
});

test('.focused($on) on any view: the focus writes it, and setting it focuses the view', async () => {
  const [on, setOn] = $signal(false);
  const [other, setOther] = $signal(false);
  const first = draw(() => focusedBinding(button('first'), [on, setOn]));
  const row = draw(() => {
    const box = document.createElement('div');
    box.append(button('inside'));
    return focusedBinding(box, [other, setOther]);
  });
  document.body.append(first, row);
  first.focus();
  expect(on()).toBe(true);
  // Into a view that is not a stop itself: its first stop inside.
  setOther(true);
  await new Promise((done) => setTimeout(done, 20));
  expect(document.activeElement?.textContent).toBe('inside');
  expect(on()).toBe(false);
  expect(other()).toBe(true);
  // Back to the first view by its binding.
  setOn(true);
  await new Promise((done) => setTimeout(done, 20));
  expect(document.activeElement).toBe(first);
  expect(other()).toBe(false);
});

describe('.focusScrollAnchor()', () => {
  function region(anchor: 'third' | 'center' | 'bottom') {
    const scroll = draw(() => {
      const e = document.createElement('div');
      e.append(button('row'));
      document.body.append(e);
      return m$focusScrollAnchor(e, anchor);
    });
    const row = scroll.firstElementChild as HTMLButtonElement;
    const calls: ScrollIntoViewOptions[] = [];
    row.scrollIntoView = ((options: ScrollIntoViewOptions) => calls.push(options)) as never;
    return { scroll, row, calls };
  }

  /** `row`'s focus, from a key or from a pointer (`:focus-visible`). */
  function focusFrom(row: HTMLElement, key: boolean) {
    const matches = row.matches.bind(row);
    row.matches = (selector: string) => (selector === ':focus-visible' ? key : matches(selector));
    row.focus();
  }

  test("a key's focus aligns the view to the anchor's edge, its room the CSS's from the spec's tv", () => {
    const bottom = region('bottom');
    expect(bottom.scroll.dataset.focusScrollAnchor).toBe('bottom');
    // The least scroll with 5 % of the screen as room at either edge; a third: its top 30 % down.
    expect(bottom.scroll.style.getPropertyValue('--bl-focus-anchor-end')).toBe('5vh');
    expect(bottom.scroll.style.getPropertyValue('--bl-focus-anchor-start')).toBe('5vh');
    focusFrom(bottom.row, true);
    expect(bottom.calls).toEqual([{ block: 'nearest', inline: 'nearest' }]);

    const center = region('center');
    focusFrom(center.row, true);
    expect(center.calls).toEqual([{ block: 'center', inline: 'nearest' }]);

    const third = region('third');
    expect(third.scroll.style.getPropertyValue('--bl-focus-anchor-start')).toBe('30vh');
    focusFrom(third.row, true);
    expect(third.calls).toEqual([{ block: 'start', inline: 'nearest' }]);
  });

  test("a pointer's focus moves nothing", () => {
    const { row, calls } = region('bottom');
    focusFrom(row, false);
    expect(calls).toEqual([]);
  });

  test('the CSS keeps the room on a focused view inside an anchored scroll', () => {
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(
      '[data-focus-scroll-anchor] :focus-visible { scroll-margin-block: var(--bl-focus-anchor-start, 0px) var(--bl-focus-anchor-end, 0px); }',
    );
  });
});
