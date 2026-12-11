/** @jest-environment jsdom */
// `.selectable` on a `Text`: selected and copied wherever it sits, or kept out of a selection (a code line's number).

import { $signal, $r, Text, m$selectable, mount } from '../index';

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

describe('Text .selectable', () => {
  it('is left to the page until it is said, then text or none, following its value', async () => {
    expect(draw(() => Text('plain')).style.getPropertyValue('user-select')).toBe('');
    dispose?.();
    host.remove();
    expect(draw(() => m$selectable(Text('req_01'))).style.getPropertyValue('user-select')).toBe(
      'text',
    );
    dispose?.();
    host.remove();
    const [on, setOn] = $signal(false);
    const number = draw(() =>
      m$selectable(
        Text('12'),
        $r(() => on()),
      ),
    );
    expect(number.style.getPropertyValue('user-select')).toBe('none');
    setOn(true);
    await settle();
    expect(number.style.getPropertyValue('user-select')).toBe('text');
  });
});
