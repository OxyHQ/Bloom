/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { longestWrappedLine, WebFittedText } from '../WebFittedText';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rect = (x: number, y: number, width: number, height = 16) => ({
  left: x,
  right: x + width,
  top: y,
  bottom: y + height,
});

it('measures each whole line across inline links, emphasis and RTL fragments', () => {
  expect(
    longestWrappedLine([
      rect(150, 20, 50),
      rect(170, 0, 30),
      rect(68, 1, 100, 14),
      rect(68, 1, 100, 14),
    ]),
  ).toBe(132);
  expect(longestWrappedLine([rect(10, 0, 30), rect(42, 0, 10)])).toBeUndefined();
  expect(longestWrappedLine([rect(0, 0, 0)])).toBeUndefined();
});

it('fits a rendered paragraph before paint, accounts for padding and restores natural width on reflow', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const boxes = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  const measuredAt: string[] = [];
  let fragments = [rect(0, 0, 82.4), rect(82.4, 0, 4), rect(0, 20, 31)];
  let scheduled: FrameRequestCallback | undefined;
  const request = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    scheduled = callback;
    return 1;
  });
  let visualWidth = 200;
  const bounds = jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(() => ({ width: visualWidth }) as DOMRect);
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value(this: Range) {
      const paragraph = this.commonAncestorContainer as HTMLElement;
      if (paragraph.nodeType === Node.TEXT_NODE) {
        return [this.startOffset === 0 ? rect(0, 0, 82.4) : rect(0, 20, 31)];
      }
      measuredAt.push(paragraph.style.width);
      return fragments;
    },
  });
  const copy = 'Two words';
  const render = async (constraint: number) => {
    act(() =>
      root.render(
        <WebFittedText constraintWidth={constraint} style={{ paddingHorizontal: 3 }}>
          {copy}
        </WebFittedText>,
      ),
    );
    await Promise.resolve();
    expect(scheduled).toBeUndefined();
    return (container.firstElementChild as HTMLElement).style.width;
  };
  try {
    expect(await render(200)).toBe('89px');
    fragments = [rect(0, 0, 114)];
    expect(await render(400)).toBe('');
    expect(measuredAt).toEqual(['', '']);
    // Layout is 200px wide but the incoming bubble is painted at half scale.
    // The second line must retain the same words after the transform finishes.
    const el = container.firstElementChild as HTMLElement;
    el.classList.add('arrival-width');
    const sheet = document.createElement('style');
    sheet.textContent = '.arrival-width { width: 200px; box-sizing: border-box; }';
    document.head.appendChild(sheet);
    try {
      fragments = [rect(0, 0, 82.4), rect(0, 20, 31)];
      visualWidth = 100;
      expect(await render(201)).toBe('171px');
    } finally {
      sheet.remove();
    }
  } finally {
    act(() => root.unmount());
    container.remove();
    request.mockRestore();
    bounds.mockRestore();
    if (boxes) Object.defineProperty(Range.prototype, 'getClientRects', boxes);
    else Reflect.deleteProperty(Range.prototype, 'getClientRects');
  }
});
