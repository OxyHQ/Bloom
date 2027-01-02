/** @jest-environment jsdom */
import { act } from 'react';
import { makeMutable } from 'react-native-reanimated';
import { createRoot, type Root } from 'react-dom/client';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SuggestionStack, type SuggestionStackProps } from '../suggestion-stack/index.web';
import { ScreenViewportContext, type ScreenViewportValue } from '../screen/context';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
let mockReduced = false;
jest.mock('../hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => mockReduced,
}));

const recent = 'Recent';
const items = ['one', 'two'].map((id) => ({
  id,
  icon: '★',
  title: id,
  body: `Read ${id}`,
  actionLabel: `Use ${id}`,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let parent: HTMLDivElement;
let root: Root;
let screen: ScreenViewportValue;
let resize: (() => void) | undefined;
let height = 600;
let position = 320;

function node(selector: string) {
  const element = parent.querySelector<HTMLElement>(selector);
  if (!element) throw Error(`Missing ${selector}`);
  return element;
}
function mount(overrides: Partial<SuggestionStackProps> = {}) {
  const choose = jest.fn();
  const read = jest.fn();
  act(() =>
    root.render(
      <BloomThemeProvider mode="light" fonts={false}>
        <ScreenViewportContext.Provider value={screen}>
          <SuggestionStack
            greeting="Welcome"
            items={items}
            onSelect={choose}
            style={[{ opacity: 0.9 }, { opacity: 1 }]}
            onReadingChange={read}
            {...overrides}
          />
        </ScreenViewportContext.Provider>
      </BloomThemeProvider>,
    ),
  );
  const deck = node('.bl-suggestion-deck');
  const scroller = overrides.embedded ? deck : parent;
  const move = (top: number) => {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event('scroll'));
    scroller.dispatchEvent(new Event('scrollend'));
  };
  const scrollTo = jest.fn(({ top }: { top: number; behavior: ScrollBehavior }) => move(top));
  Object.assign(scroller, { scrollTo });
  return { deck, scroller, move, scrollTo, read, choose };
}
const initialObserver = globalThis.ResizeObserver;
beforeEach(() => {
  height = 600;
  position = 320;
  mockReduced = false;
  parent = document.createElement('div');
  document.body.appendChild(parent);
  root = createRoot(parent);
  screen = {
    kind: 'element',
    scrollRef: { current: parent },
    active: true,
    scrollTo: jest.fn(),
    metrics: {
      scrollY: makeMutable(0),
      contentHeight: makeMutable(1000),
      viewportHeight: makeMutable(height),
    },
  };
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height);
  jest.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('bl-suggestion-stage') ? position : 0;
  });
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const owner = this.closest('[data-bloom-suggestion-scroll]');
    const y = this.classList.contains('bl-suggestion-stage')
      ? // Painted while a sheet is translating in. Snap points use layout coordinates.
        position + 92 - (owner?.scrollTop || 0)
      : 0;
    return new DOMRect(0, y, 300, 100);
  });
  globalThis.ResizeObserver = class {
    constructor(cb: ResizeObserverCallback) {
      resize = () => cb([], this);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(() => {
  act(() => root.unmount());
  parent.remove();
  globalThis.ResizeObserver = initialObserver;
  resize = undefined;
  jest.restoreAllMocks();
});

it('borrows just its own Screen, hands focus to the chosen action and leaves it with the editor on fold', () => {
  const editor = document.createElement('input');
  document.body.appendChild(editor);
  const onSelect = jest.fn(() => editor.focus());
  const { deck, scrollTo } = mount({ onSelect, footer: <button type="button">{recent}</button> });
  const cover = node('.bl-suggestion-summary');
  const detail = node('.bl-suggestion-detail');
  expect(deck.style.opacity).toBe('1');
  expect(parent.hasAttribute('data-bloom-suggestion-scroll')).toBe(true);
  expect(document.documentElement.hasAttribute('data-bloom-suggestion-scroll')).toBe(false);
  expect(cover.getAttribute('aria-expanded')).toBe('false');
  expect(detail.hasAttribute('inert')).toBe(true);
  expect(node('.bl-suggestion-footer').hasAttribute('inert')).toBe(true);
  act(() => cover.click());
  expect(scrollTo).toHaveBeenCalledWith({ top: 304, behavior: 'smooth' });
  expect(cover.hasAttribute('inert')).toBe(true);
  expect(cover.getAttribute('aria-expanded')).toBe('true');
  expect(detail.hasAttribute('inert')).toBe(false);
  expect(node('.bl-suggestion-footer').hasAttribute('inert')).toBe(false);
  const action = node('[aria-label="Use one"]');
  expect(document.activeElement).toBe(action);
  act(() => action.click());
  expect(onSelect.mock.calls).toEqual([['one']]);
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
  expect(document.activeElement).toBe(editor);
  expect(cover.hasAttribute('inert')).toBe(false);
  editor.remove();
});

it('keeps embedded gestures inside the sheet, passes ordinary reading to the browser, and tracks its first edge', () => {
  mockReduced = true;
  const { deck, scrollTo, move, read } = mount({ embedded: true });
  expect(parent.hasAttribute('data-bloom-suggestion-scroll')).toBe(false);
  expect(deck.hasAttribute('data-bloom-suggestion-scroll')).toBe(true);
  const wheel = (deltaY: number, ctrlKey = false) => {
    const event = new WheelEvent('wheel', { deltaY, ctrlKey, cancelable: true });
    act(() => {
      deck.dispatchEvent(event);
    });
    return event.defaultPrevented;
  };
  expect(wheel(6, true)).toBe(false);
  expect(wheel(6)).toBe(true);
  expect(scrollTo).toHaveBeenCalledWith({ top: 304, behavior: 'instant' });
  expect(wheel(6)).toBe(false);
  act(() => {
    move(320);
    move(400);
    move(450);
    move(304);
  });
  expect(read.mock.calls).toEqual([[true], [false]]);
  expect(wheel(-6)).toBe(true);
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  expect(parent.scrollTop).toBe(0);
});

it('exposes a single read-only detail without invoking custom actions, even through a disabled renderer', () => {
  const { choose } = mount({
    actionDisabled: true,
    items: items.slice(0, 1),
    renderDetail: (item, select, state) => (
      <button type="button" data-disabled={state?.actionDisabled} onClick={select}>
        {item.title}
      </button>
    ),
  });
  const action = node('.bl-suggestion-detail button');
  act(() => action.click());
  act(() => node('.bl-suggestion-summary').click());
  expect(node('.bl-suggestion-detail').hasAttribute('inert')).toBe(false);
  expect(action.dataset.disabled).toBe('true');
  act(() => action.click());
  expect(choose).not.toHaveBeenCalled();
});

it('offers a single action directly unless a footer follows it', () => {
  const { choose, scrollTo } = mount({ items: items.slice(0, 1) });
  expect(node('.bl-suggestion-summary').hasAttribute('aria-expanded')).toBe(false);
  act(() => node('.bl-suggestion-summary').click());
  expect(choose).toHaveBeenCalledWith('one');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  const follow = mount({
    items: items.slice(0, 1),
    footer: <button type="button">{recent}</button>,
  });
  act(() => node('.bl-suggestion-summary').click());
  expect(follow.choose).not.toHaveBeenCalled();
  expect(node('.bl-suggestion-footer').hasAttribute('inert')).toBe(false);
});

it('anchors reading through a keyboard resize and releases its scroll owner with the last card', () => {
  const { scroller, move, deck, read } = mount({ embedded: true });
  act(() => move(440));
  expect(deck.hasAttribute('data-compact')).toBe(false);
  height = 170;
  position = 160;
  act(() => resize?.());
  expect(deck.hasAttribute('data-compact')).toBe(true);
  expect(scroller.scrollTop).toBe(280);
  mount({ embedded: true, items: [] });
  expect(scroller.hasAttribute('data-bloom-suggestion-scroll')).toBe(false);
  expect(node('.bl-suggestion-heading').hasAttribute('inert')).toBe(false);
  expect(read).toHaveBeenLastCalledWith(false);
});

it('does not adjust twice when a viewport resumes at its new snap after a keyboard resize', () => {
  const { scroller, move } = mount({ embedded: true });
  act(() => move(304));
  for (const [size, top] of [
    [170, 160],
    [600, 320],
  ] as const) {
    height = size;
    position = top;
    act(() => move(top - 16));
    act(() => resize?.());
    expect(scroller.scrollTop).toBe(top - 16);
  }
});

it('reaches the first action if the last scrollable pixel falls short of the nominal snap', () => {
  const { scroller, scrollTo } = mount({ embedded: true });
  Object.defineProperty(scroller, 'scrollHeight', { value: height + 302 });
  act(() => node('.bl-suggestion-summary').click());
  expect(scrollTo).toHaveBeenCalledWith({ top: 302, behavior: 'smooth' });
  expect(document.activeElement).toBe(node('[aria-label="Use one"]'));
});
