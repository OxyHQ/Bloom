/** @jest-environment jsdom */
// `.hitSlop` on the DOM (Mention's gaps): a press that reaches past a view's bounds, per physical side, laid on
// a pseudo-element so layout and paint stay as they were.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { m$hitSlop, m$onPress, mount, Text, VStack } from '../index';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

describe('hitSlop', () => {
  it('grows every side by a token, as negative insets of the pseudo-element', () => {
    const { host, dispose } = mounted(() => m$hitSlop(VStack(Text('x')), 'md'));
    const e = host.querySelector('.bl-hit') as HTMLElement;
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(e.style.getPropertyValue(`--bl-hit-${side}`)).toBe('-8px');
    }
    dispose();
  });

  it('takes a side, and a later one of a side replaces the earlier', () => {
    const { host, dispose } = mounted(() =>
      m$hitSlop(m$hitSlop(m$hitSlop(VStack(Text('x')), 'lg'), 'top', '5'), 'horizontal', 'none'),
    );
    const e = host.querySelector('.bl-hit') as HTMLElement;
    expect(e.style.getPropertyValue('--bl-hit-top')).toBe('-5px');
    expect(e.style.getPropertyValue('--bl-hit-bottom')).toBe('-12px');
    expect(e.style.getPropertyValue('--bl-hit-left')).toBe('0px');
    expect(e.style.getPropertyValue('--bl-hit-right')).toBe('0px');
    dispose();
  });

  it('still presses', () => {
    const pressed = jest.fn();
    const { host, dispose } = mounted(() => m$hitSlop(m$onPress(VStack(Text('x')), pressed), 'sm'));
    (host.querySelector('.bl-hit') as HTMLElement).click();
    expect(pressed).toHaveBeenCalledTimes(1);
    dispose();
  });
});
