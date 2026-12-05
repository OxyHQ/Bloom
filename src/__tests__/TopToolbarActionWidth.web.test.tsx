/** @jest-environment jsdom */
import { act, useRef, type ComponentRef } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { createToolbarActionsHost, ToolbarActionsHostContext } from '../top-toolbar/context';
import {
  protectedTitleBox,
  remainingActionWidth,
  useTopToolbarActionWidth,
} from '../top-toolbar/action-space';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

it('reserves the title and the other actions without observing or feeding back its own width', () => {
  jest.useFakeTimers();
  const oldObserver = globalThis.ResizeObserver;
  const watched = new Set<Element>();
  globalThis.ResizeObserver = class {
    observe(node: Element) {
      watched.add(node);
    }
    disconnect() {
      watched.clear();
    }
    unobserve(node: Element) {
      watched.delete(node);
    }
  } as typeof ResizeObserver;
  const host = createToolbarActionsHost();
  host.geometry.gap = 8;
  host.geometry.titlePadding = 4;
  let controlWidth = 80,
    peersWidth = 68,
    panelRight = 360,
    titleWidth = 62;
  const bounds = jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const rect =
        this.id === 'title'
          ? { x: 14, width: titleWidth }
          : this.id === 'actions'
            ? { x: panelRight - peersWidth - controlWidth, width: peersWidth + controlWidth }
            : { x: 0, width: controlWidth };
      return rect as DOMRect;
    });
  const widths: (number | undefined)[] = [];
  function Action() {
    const ref = useRef<ComponentRef<typeof View>>(null);
    widths.push(useTopToolbarActionWidth(ref));
    return <View ref={ref} nativeID="control" />;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <ToolbarActionsHostContext.Provider value={host}>
          <View nativeID="title" ref={host.geometry.title} />
          <View nativeID="actions" ref={host.geometry.actions}>
            <View nativeID="before" />
            <Action />
            <View nativeID="after" />
          </View>
        </ToolbarActionsHostContext.Provider>,
      ),
    );
    act(() => jest.advanceTimersByTime(20));
    expect(widths).toEqual([undefined, 204]);
    expect([...watched].map((el) => el.id).sort()).toEqual(['after', 'before', 'title']);
    for (controlWidth = 90; controlWidth < 200; controlWidth += 10) {
      act(() => {
        host.invalidateLayout();
        jest.advanceTimersByTime(20);
      });
    }
    expect(widths).toEqual([undefined, 204]);
    peersWidth += 40;
    act(() => {
      host.invalidateLayout();
      jest.advanceTimersByTime(20);
    });
    expect(widths[widths.length - 1]).toBe(164);
    // Yoga/flex lays out the old action width before the responsive action can shrink.
    // Reserving the already-truncated title would leave it squeezed permanently.
    panelRight -= 54;
    titleWidth = 18;
    act(() => {
      host.invalidateLayout();
      jest.advanceTimersByTime(20);
    });
    expect(widths[widths.length - 1]).toBe(110);
    titleWidth = 62;
    controlWidth = 110;
    act(() => {
      host.invalidateLayout();
      jest.advanceTimersByTime(20);
    });
    expect(widths[widths.length - 1]).toBe(110);
    panelRight += 54;
    act(() => {
      host.invalidateLayout();
      jest.advanceTimersByTime(20);
    });
    expect(widths[widths.length - 1]).toBe(164);
  } finally {
    act(() => root.unmount());
    container.remove();
    bounds.mockRestore();
    globalThis.ResizeObserver = oldObserver;
    jest.useRealTimers();
  }
});

it('uses the protected edge of centred and right-to-left titles, including overlap', () => {
  const width = 78;
  expect(
    remainingActionWidth(
      { x: 300, width },
      { x: 290, width: 170 },
      { x: 180, width: 100 },
      8,
      false,
    ),
  ).toBe(80);
  expect(
    remainingActionWidth({ x: 45, width }, { x: 20, width: 170 }, { x: 200, width: 100 }, 8, true),
  ).toBe(80);
  expect(
    remainingActionWidth({ x: 0, width }, { x: 20, width: 170 }, { x: 80, width: 150 }, 8, false),
  ).toBe(0);
});

it('reserves natural title width and centre even when the old action displaced the title on resize', () => {
  const bar = { x: 120, width: 360 };
  expect(protectedTitleBox({ x: 174, width: 58 }, 100, false, bar)).toEqual({ x: 250, width: 100 });
  expect(protectedTitleBox({ x: 360, width: 58 }, 100, true, bar)).toEqual({ x: 250, width: 100 });
  expect(protectedTitleBox({ x: 452, width: 12 }, 100, true)).toEqual({ x: 364, width: 100 });
});

it('reserves the title when a large action still pushes the row beyond the resized panel', () => {
  // The 285px panel has 12px of end padding. The temporarily oversized row
  // reaches 304px, so reclaim its extra 31px as well as the title's room.
  expect(
    remainingActionWidth(
      { x: 20, width: 240 },
      { x: 20, width: 284 },
      { x: 16, width: 49 },
      12,
      false,
      273,
    ),
  ).toBe(152);
  expect(
    remainingActionWidth(
      { x: 25, width: 240 },
      { x: -19, width: 284 },
      { x: 220, width: 49 },
      12,
      true,
      12,
    ),
  ).toBe(152);
  // Measuring again once the action has reached its cap gives the exact same budget.
  expect(
    remainingActionWidth(
      { x: 77, width: 152 },
      { x: 77, width: 196 },
      { x: 16, width: 49 },
      12,
      false,
      273,
    ),
  ).toBe(152);
});
