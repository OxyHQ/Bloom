/** @jest-environment jsdom */
// A progress bar a finger moves (`ProgressBar(value, max).onScrub { value in … }`, Clips' progress): a slider to a screen reader, it grows
// and shows its knob while pressed, previews the value under the finger, gives the value where it comes to rest on release, and keeps
// the press from reaching what is under it.

import { m$onScrub, mount, ProgressBar } from '../index';

function bar(value: number, max: number, onScrub: (v: number) => void) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount((() => m$onScrub(ProgressBar(value, max), onScrub)) as never, host);
  const e = host.querySelector<HTMLElement>('.bl-meter') as HTMLElement;
  e.getBoundingClientRect = () =>
    ({
      left: 0,
      width: 200,
      top: 0,
      height: 3,
      right: 200,
      bottom: 3,
      x: 0,
      y: 0,
      toJSON() {},
    }) as DOMRect;
  return { host, e, stop };
}

const pointer = (type: string, x: number) => {
  const event = new MouseEvent(type, { bubbles: true, clientX: x }) as MouseEvent & {
    pointerId: number;
  };
  Object.defineProperty(event, 'pointerId', { value: 1 });
  return event;
};

test('a press grows it and previews the value under the finger; the release gives the value where it came to rest', () => {
  const seen: number[] = [];
  const outer = jest.fn();
  const { host, e, stop } = bar(10, 60, (v) => seen.push(v));
  host.addEventListener('pointerdown', outer);
  expect(e.getAttribute('role')).toBe('slider');
  expect(e.classList.contains('bl-meter-scrub')).toBe(true);
  expect(e.querySelector('.bl-meter-knob')).not.toBeNull();
  e.dispatchEvent(pointer('pointerdown', 50));
  expect(e.hasAttribute('data-scrubbing')).toBe(true);
  expect(e.getAttribute('aria-valuenow')).toBe('15');
  expect(outer).not.toHaveBeenCalled();
  e.dispatchEvent(pointer('pointermove', 100));
  expect(e.getAttribute('aria-valuenow')).toBe('30');
  expect(seen).toEqual([]);
  e.dispatchEvent(pointer('pointerup', 100));
  expect(seen).toEqual([30]);
  expect(e.hasAttribute('data-scrubbing')).toBe(false);
  stop();
  host.remove();
});

test('the arrow keys move it a twentieth of its length, five at most', () => {
  const seen: number[] = [];
  const { host, e, stop } = bar(10, 60, (v) => seen.push(v));
  e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(seen).toEqual([13, 10]);
  stop();
  host.remove();
});
