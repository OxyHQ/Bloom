/** @jest-environment jsdom */
import React, { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { Button } from '../button/Button.web';
import { PlacementBoundaryContext } from '../overlay/placement-boundary';
import { resetOverlayStack } from '../overlay/stack';
import { Popover, PopoverContent, PopoverTrigger } from '../popover/Popover.web';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rect = (left: number, top: number, right: number, bottom: number) =>
  ({
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
  }) as DOMRect;

// jsdom lays nothing out, so each node answers with the box it would have in a
// two-panel desktop layout: the reader's panel is the right-hand 400px, and the
// trigger sits at that panel's left edge.
const BOXES: Record<string, DOMRect | undefined> = {
  panel: rect(600, 0, 1000, 500),
  narrow: rect(600, 0, 700, 500),
  trigger: rect(610, 100, 640, 140),
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetOverlayStack();
  Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    // The anchor is the wrapper `TriggerSlot` puts around the trigger: the one
    // node that holds the trigger button and is not the surface.
    const isAnchor =
      !this.matches('[role="dialog"]') && this.firstElementChild?.tagName === 'BUTTON';
    const key = this.getAttribute('data-box') ?? (isAnchor ? 'trigger' : null);
    return (key && BOXES[key]) || rect(0, 0, 0, 0);
  });
  // The surface itself: 200x100, whatever it renders.
  jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetOverlayStack();
  jest.restoreAllMocks();
});

function Fixture({ boundary }: { boundary: 'panel' | 'narrow' | null }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const body = (
    <Popover open onOpenChange={() => {}}>
      <PopoverTrigger asChild>
        <Button>Open</Button>
      </PopoverTrigger>
      <PopoverContent label="Menu" align="end">
        <Button>Item</Button>
      </PopoverContent>
    </Popover>
  );
  return boundary ? (
    <div ref={panelRef} data-box={boundary}>
      <PlacementBoundaryContext.Provider value={panelRef}>{body}</PlacementBoundaryContext.Provider>
    </div>
  ) : (
    body
  );
}

function surfaceLeft(boundary: 'panel' | 'narrow' | null): number {
  act(() => {
    root.render(
      <BloomThemeProvider mode="light">
        <Fixture boundary={boundary} />
      </BloomThemeProvider>,
    );
  });
  const surface = document.querySelector<HTMLElement>('[role="dialog"]');
  expect(surface).not.toBeNull();
  return parseFloat(surface!.style.left);
}

describe('FloatingPanel inside a panel', () => {
  it('without a panel, fits the viewport: the surface hangs over the left neighbour', () => {
    expect(surfaceLeft(null)).toBe(440);
  });

  it('stays inside its panel while it fits there', () => {
    expect(surfaceLeft('panel')).toBe(608);
  });

  it('falls back to the viewport when the panel is too narrow for it', () => {
    expect(surfaceLeft('narrow')).toBe(440);
  });
  it('keeps the desktop menu attached to its trigger when only a scrollbar narrows the viewport', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const trigger = BOXES.trigger;
    const visual = Object.assign(new EventTarget(), {
      offsetTop: 0,
      offsetLeft: 0,
      width: 985,
      height: 500,
      scale: 1,
    });
    jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(985);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visual });
    BOXES.trigger = rect(610, 800, 640, 840);
    try {
      surfaceLeft(null);
      const surface = document.querySelector<HTMLElement>('[role="dialog"]');
      // A historical anchored menu scrolls away with a distant trigger instead of sticking
      // to the screen edge. The 15px scrollbar is not evidence of an on-screen keyboard.
      expect(parseFloat(surface!.style.top)).toBeGreaterThan(window.innerHeight);
    } finally {
      BOXES.trigger = trigger;
      if (original) Object.defineProperty(window, 'visualViewport', original);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });

  it('keeps an open surface above the IME when only the visual viewport moves', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const visual = Object.assign(new EventTarget(), {
      offsetTop: 60,
      offsetLeft: 550,
      width: 400,
      height: 180,
      scale: 1,
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visual });
    try {
      const registration = jest.spyOn(visual, 'addEventListener');
      surfaceLeft('panel');
      expect(registration).toHaveBeenCalledWith('scroll', expect.any(Function));
      const menu = document.querySelector<HTMLElement>('[role="dialog"]');
      if (!menu) throw new Error('missing menu');
      expect(parseFloat(menu.style.top)).toBeGreaterThanOrEqual(68);
      expect(parseFloat(menu.style.top) + 100).toBeLessThanOrEqual(232);
      expect(parseFloat(menu.style.maxHeight)).toBe(164);
      await act(async () => {
        visual.offsetTop = 260;
        visual.height = 75;
        visual.dispatchEvent(new Event('scroll'));
        visual.dispatchEvent(new Event('resize'));
        // useFrameThrottle coalesces native resize and scroll into one browser frame.
        await new Promise((resolve) => setTimeout(resolve, 45));
      });
      expect(parseFloat(menu.style.top)).toBe(268);
      expect(parseFloat(menu.style.maxHeight)).toBe(59);
      expect(parseFloat(menu.style.left)).toBeGreaterThanOrEqual(558);
    } finally {
      if (original) Object.defineProperty(window, 'visualViewport', original);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });
});
