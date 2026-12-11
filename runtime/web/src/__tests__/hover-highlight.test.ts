/** @jest-environment jsdom */
// `.hoverHighlight` on a stack: the wash under a mouse, or while it is told to.

import { $signal, $r, VStack, m$hoverHighlight, mount } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.firstElementChild as HTMLElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('hoverHighlight', () => {
  it('washes a stack under the pointer, or while active says so', async () => {
    expect(draw(() => m$hoverHighlight(VStack())).classList.contains('bl-hover-wash')).toBe(true);
    dispose?.();
    host.remove();
    const [active, setActive] = $signal(false);
    const stack = draw(() =>
      m$hoverHighlight(
        VStack(),
        $r(() => active()),
      ),
    );
    expect(stack.classList.contains('bl-hover-wash')).toBe(false);
    expect(stack.hasAttribute('data-bl-washed')).toBe(false);
    setActive(true);
    await settle();
    expect(stack.hasAttribute('data-bl-washed')).toBe(true);
    dispose?.();
    host.remove();
    expect(draw(() => m$hoverHighlight(VStack(), null)).classList.contains('bl-hover-wash')).toBe(
      true,
    );
  });
});
