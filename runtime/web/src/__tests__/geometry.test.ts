/** @jest-environment jsdom */
// `.onLayout` on the DOM: the frame the runtime measured, handed over as React Native's `LayoutChangeEvent`, once per change.
import { m$onLayout, mount, Text } from '../index';

test('hands the view’s frame over after each layout that changes it', () => {
  let report: ((width: number, height: number) => void) | undefined;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      report = (width, height) =>
        callback(
          [{ borderBoxSize: [{ inlineSize: width, blockSize: height }] } as never],
          this as never,
        );
    }
    observe() {}
    disconnect() {}
  };
  const seen: number[] = [];
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    (() =>
      m$onLayout(Text('Where should I start?'), (e) =>
        seen.push(e.nativeEvent.layout.width),
      )) as never,
    host,
  );
  report?.(171.5, 20);
  report?.(171.5, 20);
  report?.(96, 20);
  expect(seen).toEqual([171.5, 96]);
  dispose();
  host.remove();
});
