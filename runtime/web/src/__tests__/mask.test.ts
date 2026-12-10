/** @jest-environment jsdom */
// `.mask(LinearGradient(…))` on the DOM: the gradient as the view's `mask-image`, sized and placed by the gradient's own frame
// and offset, so an `.animation()` in scope plays it (`nodes.css`).

import { $r, $signal, LinearGradient, m$frame, m$mask, m$offset, mount, Text } from '../index';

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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('.mask', () => {
  it('masks the view with a gradient of stops at their locations, placed by its frame and offset', async () => {
    const [shift, setShift] = $signal(-400);
    const view = draw(() =>
      m$mask(
        Text('Where should I start?'),
        m$offset(
          m$frame(
            LinearGradient(
              [
                { color: 'black', location: 0.34 },
                { color: 'transparent', location: 0.66 },
              ],
              'leading',
              'trailing',
            ),
            { width: 600 },
          ),
          $r(() => ({ x: shift() })),
        ),
      ),
    );
    await settle();
    expect(view.style.getPropertyValue('mask-image')).toBe(
      'linear-gradient(90deg, #000 34%, transparent 66%)',
    );
    expect(view.style.getPropertyValue('mask-size')).toBe('600px 100%');
    expect(view.style.getPropertyValue('mask-position')).toBe('-400px 0px');
    expect(view.style.getPropertyValue('mask-repeat')).toBe('no-repeat');
    setShift(0);
    await settle();
    expect(view.style.getPropertyValue('mask-position')).toBe('0px 0px');
  });
});
