/** @jest-environment jsdom */
// `Sparkline(…).activeIndex($index)`: the pointer picks the nearest point, the line marks it, and leaving clears it.

import { $signal, Sparkline, m$activeIndex, mount } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

function pointer(type: string, clientX: number): Event {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { clientX, pointerType: 'mouse' });
  return event;
}

describe('Sparkline activeIndex', () => {
  it('sets the point under the pointer and marks it; leaving clears it', async () => {
    const [index, setIndex] = $signal<number | null>(null);
    host = document.createElement('div');
    document.body.appendChild(host);
    dispose = mount(
      (() =>
        m$activeIndex(Sparkline([1, 4, 2, 8, 5], { width: 100, height: 20 }), [
          index,
          setIndex,
        ] as never)) as never,
      host,
    );
    await settle();
    const line = host.querySelector('.bl-sparkline') as HTMLElement;
    const svg = line.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 20 }) as DOMRect;
    line.dispatchEvent(pointer('pointermove', 74));
    expect(index()).toBe(3);
    await settle();
    const dot = svg.querySelector('circle') as SVGCircleElement;
    expect(dot.style.display).toBe('');
    line.dispatchEvent(pointer('pointerleave', 74));
    expect(index()).toBe(null);
    await settle();
    expect(dot.style.display).toBe('none');
  });
});
