/** @jest-environment jsdom */
// `Button(…).colors(background, foreground)` and `.pressed(on)` on the DOM: a brand's solid pair (the sidebar's compose Fab), which an `.inverted()` material does not touch.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $r, $signal, Button, m$colors, m$inverted, m$pressed, mount, Text } from '../index';
import { STYLESHEET } from '../styles.generated';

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

describe('Button colors', () => {
  it('is the palette’s pair, as inline custom properties under the colors class', () => {
    const { host, dispose } = mounted(() =>
      m$colors(Button(Text('New Post')), 'foreground', 'background'),
    );
    const e = host.querySelector('button') as HTMLElement;
    expect(e.classList.contains('bl-colors')).toBe(true);
    expect(e.classList.contains('bl-inverted')).toBe(false);
    expect(e.style.getPropertyValue('--bl-btn-bg')).toBe('var(--foreground)');
    expect(e.style.getPropertyValue('--bl-btn-fg')).toBe('var(--background)');
    dispose();
  });

  it('has a part the page keeps when it names the class, with no border or shadow and a darker hover and press', () => {
    const part = STYLESHEET.split('/*needs:bl-colors*/')[1]!.split('/*end*/')[0]!;
    expect(part).toContain('--bl-btn-sh: none');
    expect(part).toContain('--bl-btn-bw: 0px');
    expect(part).toContain('--bl-btn-h: color-mix(in srgb, var(--bl-btn-bg) 96%, black)');
    expect(part).toContain('--bl-btn-a: color-mix(in srgb, var(--bl-btn-bg) 92%, black)');
  });

  it('wins over an inverted material on the same button: its pair is inline, the material’s is the class’s', () => {
    const { host, dispose } = mounted(() =>
      m$colors(m$inverted(Button(Text('x'))), 'tertiary', 'onTertiary'),
    );
    const e = host.querySelector('button') as HTMLElement;
    expect(e.style.getPropertyValue('--bl-btn-bg')).toBe('var(--tertiary)');
    dispose();
  });
});

describe('Button pressed', () => {
  it('is announced as pressed and drawn at the fill a press makes', async () => {
    const [on, setOn] = $signal(false);
    const { host, dispose } = mounted(() =>
      m$pressed(
        Button(Text('x')),
        $r(() => on()),
      ),
    );
    const e = host.querySelector('button') as HTMLElement;
    expect(e.getAttribute('aria-pressed')).toBe('false');
    expect(e.classList.contains('bl-pressed')).toBe(false);
    setOn(true);
    await Promise.resolve();
    expect(e.getAttribute('aria-pressed')).toBe('true');
    expect(e.classList.contains('bl-pressed')).toBe(true);
    dispose();
  });
});
