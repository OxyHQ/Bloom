/** @jest-environment jsdom */
// `RadioIndicator` on the DOM (Mention's Like style): a picture with no role, its three layers (the surface on the material, the
// accent's gradient, the dot), selected as its value says and following it, 16 across or its size's side.

import { $signal, m$size, mount, RadioIndicator } from '../index';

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

describe('RadioIndicator', () => {
  it('draws its three layers, hidden from assistive technology, and follows its value', async () => {
    const [on, setOn] = $signal(false);
    const { host, dispose } = mounted(() => RadioIndicator(on));
    const mark = host.querySelector('.bl-radio') as HTMLElement;
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(mark.hasAttribute('role')).toBe(false);
    expect([...mark.children].map((c) => c.className)).toEqual([
      'bl-radio-surface bl-material',
      'bl-radio-marked',
      'bl-radio-dot',
    ]);
    expect(mark.hasAttribute('data-selected')).toBe(false);
    setOn(true);
    await Promise.resolve();
    expect(mark.hasAttribute('data-selected')).toBe(true);
    dispose();
  });

  it("takes its size's side", () => {
    const { host, dispose } = mounted(() => m$size(RadioIndicator(true), 'sm'));
    expect(
      (host.querySelector('.bl-radio') as HTMLElement).style.getPropertyValue('--bl-radio-size'),
    ).toBe('14px');
    dispose();
  });
});
