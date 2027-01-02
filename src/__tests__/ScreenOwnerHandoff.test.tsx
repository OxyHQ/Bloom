/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useScreenViewportBinding } from '../screen/use-screen-viewport';
import type { ScreenContextValue } from '../screen/context';
import { takeScrollOwnerHandoff } from '../scroll/owner-handoff';

const originalOS = Platform.OS;
beforeAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' }));
afterAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS }));

function setup(initialDocument = true, key?: string, sameHost?: { current: HTMLDivElement }) {
  const element = document.createElement('div');
  const scrollRef = sameHost ?? { current: element };
  scrollRef.current = element;
  const value = (initial: unknown) => ({ value: initial });
  const screen = {
    active: true,
    scrollY: value(0),
    collapseProgress: value(0),
    collapseTarget: value(0),
    activeScrollerId: value(null),
  } as ScreenContextValue;
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
  const writeWindow = jest.spyOn(window, 'scrollTo').mockImplementation(((
    options: ScrollToOptions | number,
  ) => {
    window.scrollY = typeof options === 'object' ? (options.top ?? 0) : 0;
  }) as typeof window.scrollTo);
  const hook = renderHook<
    ReturnType<typeof useScreenViewportBinding>,
    { documentFlow: boolean; active: boolean }
  >(
    ({ documentFlow, active }) =>
      useScreenViewportBinding(
        { ...screen, active },
        true,
        documentFlow,
        0,
        {
          active,
          scrollRef,
        },
        key,
      ),
    { initialProps: { documentFlow: initialDocument, active: true } },
  );
  const scrollDocument = (offset: number) =>
    act(() => {
      window.scrollY = offset;
      window.dispatchEvent(new Event('scroll'));
    });
  const scrollElement = (offset: number) =>
    act(() => {
      element.scrollTop = offset;
      element.dispatchEvent(new Event('scroll'));
    });
  return { ...hook, element, scrollRef, writeWindow, scrollDocument, scrollElement };
}
afterEach(() => jest.restoreAllMocks());

it('transfers scroll and the measured list only within a matching remounted panel', () => {
  const first = setup(false, 'viewer:home');
  first.scrollElement(832);
  const restoration = first.result.current.value?.listRestoration;
  expect(restoration?.id).toBe('viewer:home');
  first.unmount();
  const second = setup(false, 'viewer:home', first.scrollRef);
  expect(second.element.scrollTop).toBe(832);
  expect(second.result.current.value?.listRestoration).toBe(restoration);
  second.unmount();
  const third = setup(true, 'viewer:home', first.scrollRef);
  expect(window.scrollY).toBe(832);
  expect(third.result.current.value?.listRestoration).toBe(restoration);
  third.unmount();
  const other = setup(false, 'other:home', first.scrollRef);
  expect(other.element.scrollTop).toBe(0);
  expect(other.result.current.value?.listRestoration).not.toBe(restoration);
});

it('drops the handoff on blur and never transfers a reading position between hosts', () => {
  const first = setup(false, 'home');
  first.scrollElement(704);
  const other = setup(false, 'home');
  expect(other.element.scrollTop).toBe(0);
  other.unmount();
  first.rerender({ documentFlow: false, active: false });
  first.unmount();
  const next = setup(false, 'home', first.scrollRef);
  expect(next.element.scrollTop).toBe(0);
});

it('transfers the last live offset through document/element changes even after browser clamping', () => {
  const tree = setup();
  tree.scrollDocument(250);
  // The newly bounded layout has already collapsed the outgoing document.
  window.scrollY = 0;
  tree.rerender({ documentFlow: false, active: true });
  expect(tree.element.scrollTop).toBe(250);
  tree.scrollElement(420);
  // Removing overflow can similarly clear the former element owner.
  tree.element.scrollTop = 0;
  tree.rerender({ documentFlow: true, active: true });
  expect(tree.writeWindow).toHaveBeenLastCalledWith({ top: 420, behavior: 'instant' });
  expect(window.scrollY).toBe(420);
  expect(tree.result.current.value.metrics.scrollY.value).toBe(420);
});

it('does not transfer offsets from inactive retained screens or reset on initial mount', () => {
  const tree = setup(false);
  expect(tree.writeWindow).not.toHaveBeenCalled();
  tree.scrollElement(300);
  tree.rerender({ documentFlow: false, active: false });
  tree.rerender({ documentFlow: true, active: false });
  tree.rerender({ documentFlow: true, active: true });
  expect(tree.writeWindow).not.toHaveBeenCalled();
});

it('preserves a pending offset when the owner reverses before its content can scroll', () => {
  const tree = setup();
  tree.scrollDocument(508);
  Object.defineProperty(tree.element, 'scrollTop', {
    configurable: true,
    get: () => 0,
    set: () => {},
  });
  window.scrollY = 0;
  tree.rerender({ documentFlow: false, active: true });
  // The router consumes the handoff before a virtual list has finished binding.
  expect(takeScrollOwnerHandoff(tree.element)).toBe(508);
  act(() => tree.element.dispatchEvent(new Event('scroll')));
  tree.rerender({ documentFlow: true, active: true });
  expect(window.scrollY).toBe(508);
});

it('lets explicit user input replace a pending offset before a rapid reverse', () => {
  const tree = setup();
  tree.scrollDocument(508);
  Object.defineProperty(tree.element, 'scrollTop', {
    configurable: true,
    get: () => 0,
    set: () => {},
  });
  window.scrollY = 0;
  tree.rerender({ documentFlow: false, active: true });
  expect(takeScrollOwnerHandoff(tree.element)).toBe(508);
  act(() => tree.element.dispatchEvent(new Event('wheel')));
  tree.rerender({ documentFlow: true, active: true });
  expect(window.scrollY).toBe(0);
});

it('accepts browser rounding before recording subsequent scrolling', () => {
  const tree = setup();
  tree.scrollDocument(508.6);
  let offset = 0;
  Object.defineProperty(tree.element, 'scrollTop', {
    configurable: true,
    get: () => offset,
    set: (value: number) => {
      offset = Math.floor(value);
    },
  });
  window.scrollY = 0;
  tree.rerender({ documentFlow: false, active: true });
  expect(takeScrollOwnerHandoff(tree.element)).toBe(508.6);
  tree.scrollElement(600);
  tree.rerender({ documentFlow: true, active: true });
  expect(window.scrollY).toBe(600);
});
