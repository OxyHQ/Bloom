/** @jest-environment jsdom */
// A bottom toolbar keeps the caret of an editor in its screen above itself (`keepCaretClear`): typing at the foot of a long text scrolls the content until the
// caret line clears the bar, as the original's composer did; a caret already clear, or outside the screen, scrolls nothing. jsdom lays nothing out, so the
// boxes are given.

import { keepCaretClear } from '../modifiers';

function rect(top: number, bottom: number): DOMRect {
  return {
    top,
    bottom,
    height: bottom - top,
    left: 0,
    right: 100,
    width: 100,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

let caret = rect(0, 0);
const scrolled: number[] = [];

beforeAll(() => {
  Range.prototype.getClientRects = function () {
    return [caret] as unknown as DOMRectList;
  };
  Range.prototype.getBoundingClientRect = () => caret;
  globalThis.requestAnimationFrame = (fn: FrameRequestCallback) => {
    fn(0);
    return 0;
  };
  Object.defineProperty(document, 'scrollingElement', {
    value: document.documentElement,
    configurable: true,
  });
  document.documentElement.scrollBy = ((options: ScrollToOptions) =>
    scrolled.push(options.top ?? 0)) as typeof document.documentElement.scrollBy;
});

function screen(): { editor: HTMLElement; outside: HTMLElement; stop: () => void } {
  document.body.innerHTML = '';
  const viewport = document.createElement('div');
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.textContent = 'line 16 of a long quote';
  viewport.appendChild(editor);
  const toolbar = document.createElement('div');
  toolbar.getBoundingClientRect = () => rect(448, 520);
  const outside = document.createElement('div');
  outside.setAttribute('contenteditable', 'true');
  outside.textContent = 'elsewhere';
  document.body.append(viewport, toolbar, outside);
  return { editor, outside, stop: keepCaretClear(viewport, toolbar) };
}

function caretIn(node: HTMLElement, at: DOMRect): void {
  caret = at;
  const range = document.createRange();
  range.setStart(node.firstChild!, 3);
  range.collapse(true);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

beforeEach(() => {
  scrolled.length = 0;
});

it('scrolls a caret under the toolbar up until it clears the bar by 8', () => {
  const { editor, stop } = screen();
  caretIn(editor, rect(440, 466));
  expect(scrolled).toEqual([466 + 8 - 448]);
  stop();
});

it('leaves a caret already clear of the bar, and one outside its screen', () => {
  const { editor, outside, stop } = screen();
  caretIn(editor, rect(400, 426));
  caretIn(outside, rect(470, 496));
  expect(scrolled).toEqual([]);
  stop();
  caretIn(editor, rect(440, 466));
  expect(scrolled).toEqual([]);
});
