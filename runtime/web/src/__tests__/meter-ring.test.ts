/** @jest-environment jsdom */
// `MeterRing` / `ProgressRing` on the DOM (Mention's composer count): the ring's geometry from `.size` and `.thickness`, the arc's
// share of the circle, its reading, and no role when decorative. And a `TextEditor` given a background of its own: no field chrome.

import {
  $signal,
  m$background,
  m$decorative,
  m$size,
  m$thickness,
  m$valueText,
  MeterRing,
  mount,
  ProgressRing,
  TextEditor,
} from '../index';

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

describe('MeterRing', () => {
  it('draws the share as an arc of a ring of its size and thickness, read as a share', () => {
    const { host, dispose } = mounted(() =>
      m$valueText(m$thickness(m$size(MeterRing(5, 20), 'xl'), '2xs'), '5 of 20 characters'),
    );
    const ring = host.querySelector('.bl-meter-ring') as HTMLElement;
    expect(ring.style.width).toBe('20px');
    expect(ring.getAttribute('role')).toBe('progressbar');
    expect(ring.getAttribute('aria-valuenow')).toBe('25');
    expect(ring.getAttribute('aria-valuetext')).toBe('5 of 20 characters');
    const arc = host.querySelector('.bl-meter-ring-arc') as SVGCircleElement;
    expect(arc.getAttribute('r')).toBe('9');
    expect(arc.getAttribute('stroke-width')).toBe('2');
    const circumference = 2 * Math.PI * 9;
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(circumference * 0.75);
    dispose();
  });

  it('follows its value, and a decorative ring has no role', async () => {
    const [value, setValue] = $signal(0);
    const { host, dispose } = mounted(() => MeterRing(value, 10));
    const arc = host.querySelector('.bl-meter-ring-arc') as SVGCircleElement;
    const full = Number(arc.getAttribute('stroke-dasharray')?.split(' ')[0]);
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(full);
    setValue(10);
    await Promise.resolve();
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(0);
    dispose();
    const quiet = mounted(() => m$decorative(ProgressRing(1, 2)));
    const ring = quiet.host.querySelector('.bl-meter-ring') as HTMLElement;
    expect(ring.hasAttribute('role')).toBe(false);
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    quiet.dispose();
  });
});

describe('TextEditor with a background', () => {
  it('is marked painted, so the stylesheet draws no field chrome around it', () => {
    const [text, setText] = $signal('');
    const { host, dispose } = mounted(() =>
      m$background(TextEditor([text, setText] as never, 'Body'), 'transparent'),
    );
    expect(host.querySelector('.bl-tf.bl-editor')?.hasAttribute('data-bl-painted')).toBe(true);
    dispose();
    const plain = mounted(() => TextEditor([text, setText] as never, 'Body'));
    expect(plain.host.querySelector('.bl-tf.bl-editor')?.hasAttribute('data-bl-painted')).toBe(
      false,
    );
    plain.dispose();
  });
});
