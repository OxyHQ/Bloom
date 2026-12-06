/** @jest-environment jsdom */
// `.keyboardShortcut(…)` on the DOM (`shortcuts.ts`): the key and its exact modifiers, `.command` as Cmd or Ctrl by platform, text fields,
// a disabled or inert view, where a shortcut lives and dies with its view, and the one listener. Chromium drives the same checks against
// a real page (`crates/bloomc/scripts/command-palette-chrome.mjs`).
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { root } from '../reactive';
import { keyboardShortcut, shortcutState } from '../shortcuts';

function setPlatform(value: string): void {
  Object.defineProperty(window.navigator, 'platform', { value, configurable: true });
  Object.defineProperty(window.navigator, 'userAgentData', {
    value: undefined,
    configurable: true,
  });
}

/** What each test drew, let go after it (the registry is the document's). */
const drawn: (() => void)[] = [];

/** A button with a shortcut, drawn for as long as `dispose` is not called. */
function shortcut(key: string, flags: string[] = [], tag: 'button' | 'div' = 'button') {
  const element = document.createElement(tag);
  document.body.appendChild(element);
  const presses = jest.fn();
  element.addEventListener('click', presses);
  const dispose = root((stop) => {
    keyboardShortcut(element, key, flags);
    return stop;
  });
  drawn.push(dispose);
  return { element, presses, dispose };
}

function press(init: KeyboardEventInit & { key: string }, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  document.body.replaceChildren();
  setPlatform('MacIntel');
});
afterEach(() => {
  for (const dispose of drawn.splice(0)) dispose();
});

describe('the keys', () => {
  it('is Cmd on a Mac and Ctrl elsewhere for `.command`', () => {
    const s = shortcut('k', ['command']);
    press({ key: 'k', metaKey: true });
    expect(s.presses).toHaveBeenCalledTimes(1);
    press({ key: 'k', ctrlKey: true });
    expect(s.presses).toHaveBeenCalledTimes(1);
    s.dispose();
    setPlatform('Linux x86_64');
    const pc = shortcut('k', ['command']);
    press({ key: 'k', ctrlKey: true });
    expect(pc.presses).toHaveBeenCalledTimes(1);
    press({ key: 'k', metaKey: true });
    expect(pc.presses).toHaveBeenCalledTimes(1);
    pc.dispose();
  });

  it('holds the modifiers exactly', () => {
    const s = shortcut('/', ['command']);
    press({ key: '/', metaKey: true, shiftKey: false });
    expect(s.presses).toHaveBeenCalledTimes(1);
    press({ key: '/', metaKey: true, altKey: true });
    press({ key: '/', metaKey: true, ctrlKey: true });
    press({ key: '/' });
    expect(s.presses).toHaveBeenCalledTimes(1);
    s.dispose();
    const shifted = shortcut('p', ['command', 'shift']);
    press({ key: 'P', metaKey: true, shiftKey: true });
    press({ key: 'p', metaKey: true });
    expect(shifted.presses).toHaveBeenCalledTimes(1);
    shifted.dispose();
  });

  it('takes a character that needs Shift with its shift, and reads named keys and capitals', () => {
    const question = shortcut('?');
    press({ key: '?', shiftKey: true });
    expect(question.presses).toHaveBeenCalledTimes(1);
    const escape = shortcut('esc');
    press({ key: 'Escape' });
    expect(escape.presses).toHaveBeenCalledTimes(1);
    const arrow = shortcut('up', ['option']);
    press({ key: 'ArrowUp', altKey: true });
    expect(arrow.presses).toHaveBeenCalledTimes(1);
    const letter = shortcut('K', ['control']);
    press({ key: 'k', ctrlKey: true });
    expect(letter.presses).toHaveBeenCalledTimes(1);
  });

  it("prevents the browser's own key for what it handled, and only that", () => {
    shortcut('k', ['command']);
    expect(press({ key: 'k', metaKey: true }).defaultPrevented).toBe(true);
    expect(press({ key: 'j', metaKey: true }).defaultPrevented).toBe(false);
  });

  it("never fires for a held key or an IME's composition", () => {
    const s = shortcut('k', ['command']);
    press({ key: 'k', metaKey: true, repeat: true });
    press({ key: 'k', metaKey: true, isComposing: true });
    expect(s.presses).not.toHaveBeenCalled();
  });
});

describe('where it is live', () => {
  it('leaves a text field its keys unless the shortcut says `.textFields`', () => {
    const plain = shortcut('j');
    const asked = shortcut('k', ['command', 'textFields']);
    for (const tag of ['input', 'textarea'] as const) {
      const field = document.createElement(tag);
      document.body.appendChild(field);
      press({ key: 'j' }, field);
      press({ key: 'k', metaKey: true }, field);
    }
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    document.body.appendChild(editable);
    press({ key: 'j' }, editable);
    expect(plain.presses).not.toHaveBeenCalled();
    expect(asked.presses).toHaveBeenCalledTimes(2);
    // A checkbox is no text field.
    const box = document.createElement('input');
    box.type = 'checkbox';
    document.body.appendChild(box);
    press({ key: 'j' }, box);
    expect(plain.presses).toHaveBeenCalledTimes(1);
  });

  it('does not press a disabled view', () => {
    const s = shortcut('k', ['command']);
    (s.element as HTMLButtonElement).disabled = true;
    press({ key: 'k', metaKey: true });
    (s.element as HTMLButtonElement).disabled = false;
    s.element.setAttribute('aria-disabled', 'true');
    press({ key: 'k', metaKey: true });
    expect(s.presses).not.toHaveBeenCalled();
    s.element.setAttribute('aria-disabled', 'false');
    press({ key: 'k', metaKey: true });
    expect(s.presses).toHaveBeenCalledTimes(1);
  });

  it('waits while a modal makes the page inert, unless it is global', () => {
    const page = document.createElement('main');
    document.body.appendChild(page);
    const screen = shortcut('k', ['command']);
    const pinned = shortcut('g', ['command', 'global']);
    page.append(screen.element, pinned.element);
    page.setAttribute('inert', '');
    press({ key: 'k', metaKey: true });
    press({ key: 'g', metaKey: true });
    expect(screen.presses).not.toHaveBeenCalled();
    expect(pinned.presses).toHaveBeenCalledTimes(1);
    page.removeAttribute('inert');
    press({ key: 'k', metaKey: true });
    expect(screen.presses).toHaveBeenCalledTimes(1);
  });

  it('tries the newest shortcut first, and the next when the newest cannot press', () => {
    const older = shortcut('k', ['command']);
    const newer = shortcut('k', ['command']);
    press({ key: 'k', metaKey: true });
    expect(newer.presses).toHaveBeenCalledTimes(1);
    expect(older.presses).not.toHaveBeenCalled();
    (newer.element as HTMLButtonElement).disabled = true;
    press({ key: 'k', metaKey: true });
    expect(older.presses).toHaveBeenCalledTimes(1);
  });
});

describe('with the view', () => {
  it('adds one listener with the first shortcut and removes it with the last', () => {
    const add = jest.spyOn(document, 'addEventListener');
    const remove = jest.spyOn(document, 'removeEventListener');
    expect(shortcutState()).toEqual({ live: 0, listening: false });
    const a = shortcut('a');
    const b = shortcut('b');
    expect(shortcutState()).toEqual({ live: 2, listening: true });
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
    // The capture phase: a text field stops its keys before they bubble.
    expect(add.mock.calls.find(([type]) => type === 'keydown')?.[2]).toBe(true);
    a.dispose();
    expect(shortcutState()).toEqual({ live: 1, listening: true });
    b.dispose();
    expect(shortcutState()).toEqual({ live: 0, listening: false });
    expect(remove.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
    add.mockRestore();
    remove.mockRestore();
  });

  it('stops pressing a view that went away, and one that left the document', () => {
    const gone = shortcut('k', ['command']);
    gone.dispose();
    press({ key: 'k', metaKey: true });
    expect(gone.presses).not.toHaveBeenCalled();
    const removed = shortcut('j');
    removed.element.remove();
    press({ key: 'j' });
    expect(removed.presses).not.toHaveBeenCalled();
  });

  it('reads a key or a flag that changes when a key is pressed', () => {
    const element = document.createElement('button');
    document.body.appendChild(element);
    const presses = jest.fn();
    element.addEventListener('click', presses);
    let key = 'a';
    let flag = 'command';
    const read = <T>(f: () => T) => Object.assign(f, { $r: true as const });
    drawn.push(
      root((stop) => {
        keyboardShortcut(element, read(() => key) as never, [read(() => flag) as never]);
        return stop;
      }),
    );
    press({ key: 'a', metaKey: true });
    key = 'b';
    press({ key: 'a', metaKey: true });
    press({ key: 'b', metaKey: true });
    flag = 'control';
    press({ key: 'b', metaKey: true });
    press({ key: 'b', ctrlKey: true });
    expect(presses).toHaveBeenCalledTimes(3);
  });
});
