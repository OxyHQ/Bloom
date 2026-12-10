/** @jest-environment jsdom */
// The renderer of the glass that bends (`glass.ts`, `glass-engine.ts`: Liquid Glass UI's): a canvas inside the island, drawn when something
// changed and never on a frame of its own. Once drawn the island drops its CSS look (`data-bl-glass-ready`); at rest it asks for no frame;
// a scroll asks for one frame (the page's picture read shifted), not a loop. jsdom has no WebGL2: the GPU is a stub that answers anything.

import { Button, Icon, m$shape, m$style } from '../index';

/** An object that answers every call: a WebGL2 or 2D context that draws nothing. */
function stub(extra: Record<string, unknown>): unknown {
  return new Proxy(extra, {
    get(target, key) {
      if (key in target) return target[key as string];
      if (typeof key === 'string' && /^[A-Z_0-9]+$/.test(key)) return 1;
      return () => ({});
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  });
}

const gl = stub({ getProgramParameter: () => true, getShaderParameter: () => true });
const matrix = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
const flat = () =>
  stub({
    getTransform: () => matrix,
    getImageData: () => ({ data: new Uint8ClampedArray(4).fill(255) }),
    measureText: () => ({ width: 10, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }),
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    canvas: { width: 0, height: 0 },
  });

const watched: Element[] = [];
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  proto.getContext = function (this: HTMLCanvasElement, type: string) {
    if (type === 'webgl2') return gl;
    const ctx = flat() as { canvas: unknown };
    ctx.canvas = this;
    return ctx;
  };
  proto.toDataURL = () => 'data:image/png;base64,';
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    cb: IntersectionObserverCallback;
    constructor(cb: IntersectionObserverCallback) {
      this.cb = cb;
    }
    observe(target: Element) {
      watched.push(target);
      queueMicrotask(() =>
        this.cb(
          [{ target, isIntersecting: true } as unknown as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        ),
      );
    }
    disconnect() {}
  };
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = (
    window as unknown as { IntersectionObserver: unknown }
  ).IntersectionObserver;
  const ro = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (window as unknown as { ResizeObserver: unknown }).ResizeObserver = ro;
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ro;
  (document as unknown as { elementsFromPoint: unknown }).elementsFromPoint = () => [];
});

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 300));

test('the glass is drawn into its canvas once, then rests; a scroll asks for one frame, not a loop', async () => {
  const button = m$shape(m$style(Button(Icon('')), 'glass'), 'circle');
  Object.defineProperty(button, 'offsetWidth', { value: 44 });
  Object.defineProperty(button, 'offsetHeight', { value: 44 });
  document.body.append(button);
  await settle();
  // Drawn: the canvas is inside the island, and the island's own look has given way.
  expect(button.querySelector(':scope > canvas.bl-glass-canvas')).not.toBeNull();
  expect(button.hasAttribute('data-bl-glass-ready')).toBe(true);
  expect(button.hasAttribute('data-bl-refract')).toBe(true);
  const frames = jest.spyOn(window, 'requestAnimationFrame');
  await settle();
  await settle();
  expect(frames).not.toHaveBeenCalled();
  // A scroll: one frame to read the picture where the page now is; then nothing more.
  document.dispatchEvent(new Event('scroll'));
  await settle();
  const afterScroll = frames.mock.calls.length;
  expect(afterScroll).toBeGreaterThanOrEqual(1);
  expect(afterScroll).toBeLessThanOrEqual(3);
  frames.mockClear();
  await settle();
  await settle();
  expect(frames).not.toHaveBeenCalled();
  frames.mockRestore();
});

test('no glass any more: the canvas goes and the island gets its own look back', async () => {
  const { glass } = await import('../glass');
  const button = m$shape(m$style(Button(Icon('')), 'glass'), 'circle');
  Object.defineProperty(button, 'offsetWidth', { value: 44 });
  Object.defineProperty(button, 'offsetHeight', { value: 44 });
  document.body.append(button);
  await settle();
  expect(button.querySelector('canvas.bl-glass-canvas')).not.toBeNull();
  glass(button, false);
  expect(button.querySelector('canvas.bl-glass-canvas')).toBeNull();
  expect(button.hasAttribute('data-bl-glass-ready')).toBe(false);
  expect(button.classList.contains('bl-glass')).toBe(false);
});
