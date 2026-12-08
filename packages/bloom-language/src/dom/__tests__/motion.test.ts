/** @jest-environment jsdom */
// `.animation(motion)`, `.animatesColors()` and `.delay()` on the DOM: the scope in CSS custom properties (the rules that play
// them are `nodes.css`'s, held by a real browser in the PR that added them), its gate for `.animation(motion, value:)`, and the
// theme switch that is at once.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $r, $signal, m$animatesColors, m$animation, m$delay, mount, Text, VStack } from '../index';
import { motion } from '../tokens.generated';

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
  jest.useRealTimers();
});

describe('.animation(motion)', () => {
  it('sets the motion’s length and curve on the view, which what is inside it inherits as a scope', () => {
    const view = draw(() => m$animation(VStack(m$animatesColors(Text('x'))), 'dismiss'));
    expect(view.classList.contains('bl-animated')).toBe(true);
    expect(view.style.getPropertyValue('--bl-motion-duration')).toBe('150ms');
    expect(view.style.getPropertyValue('--bl-motion-easing')).toBe(motion.dismiss!.easing);
    expect(view.style.getPropertyValue('--bl-motion-easing')).toMatch(/^cubic-bezier\(/);
    // No gate: it plays every change.
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('');
    // The colours of the view inside draw with that scope, and set none of their own.
    const inner = view.querySelector('.bl-animates-colors') as HTMLElement;
    expect(inner.style.getPropertyValue('--bl-motion-duration')).toBe('');
  });

  it('plays a spring as the closed form of its physics, sampled, over the time it takes to settle', () => {
    const view = draw(() => m$animation(Text('x'), 'select'));
    expect(Number.parseInt(view.style.getPropertyValue('--bl-motion-duration'))).toBe(
      motion.select!.duration,
    );
    expect(motion.select!.duration).toBeGreaterThan(400);
    expect(view.style.getPropertyValue('--bl-motion-easing')).toMatch(/^linear\(0,/);
  });

  it('follows a motion that changes, and an unknown one plays none', async () => {
    const [token, setToken] = $signal('fade');
    const view = draw(() =>
      m$animation(
        Text('x'),
        $r(() => token()),
      ),
    );
    expect(view.style.getPropertyValue('--bl-motion-duration')).toBe('160ms');
    setToken('present');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(view.style.getPropertyValue('--bl-motion-duration')).toBe('220ms');
    setToken('nonsense');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(view.style.getPropertyValue('--bl-motion-duration')).toBe('');
  });

  it('with a value, is shut until the value changes, opens for the motion’s length, and shuts again', async () => {
    const [value, setValue] = $signal(0);
    const view = draw(() =>
      m$animation(
        Text('x'),
        'fade',
        $r(() => value()),
      ),
    );
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('0');
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    setValue(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('1');
    jest.advanceTimersByTime(160);
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('1');
    jest.advanceTimersByTime(100);
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('0');
  });

  it('keeps the gate open while the view waits (`.delay`) before it plays', async () => {
    const [value, setValue] = $signal(0);
    const view = draw(() =>
      m$delay(
        m$animation(
          Text('x'),
          'fade',
          $r(() => value()),
        ),
        '250',
      ),
    );
    expect(view.style.getPropertyValue('--bl-motion-delay')).toBe('250ms');
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    setValue(1);
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(160 + 250);
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('1');
    jest.advanceTimersByTime(100);
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('0');
  });
});

describe('.delay(duration)', () => {
  it('is the view’s own wait, a Bloom duration or an exact one', () => {
    expect(draw(() => m$delay(Text('x'), 'fast')).style.getPropertyValue('--bl-motion-delay')).toBe(
      '150ms',
    );
    dispose?.();
    host.remove();
    expect(draw(() => m$delay(Text('x'), '400')).style.getPropertyValue('--bl-motion-delay')).toBe(
      '400ms',
    );
  });
});

describe('.animatesColors()', () => {
  it('is drawn at once for the frame of a theme switch', async () => {
    draw(() => m$animatesColors(Text('x')));
    const root = document.documentElement;
    expect(root.hasAttribute('data-bl-theme-switching')).toBe(false);
    root.setAttribute('data-bloom-scheme', 'dark');
    await Promise.resolve();
    await Promise.resolve();
    expect(root.hasAttribute('data-bl-theme-switching')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(root.hasAttribute('data-bl-theme-switching')).toBe(false);
    root.removeAttribute('data-bloom-scheme');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(root.hasAttribute('data-bl-theme-switching')).toBe(false);
  });

  it('does not take a class change of an inner view for a theme switch', async () => {
    const view = draw(() => m$animatesColors(Text('x')));
    view.classList.add('bl-pressable');
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.hasAttribute('data-bl-theme-switching')).toBe(false);
  });
});
