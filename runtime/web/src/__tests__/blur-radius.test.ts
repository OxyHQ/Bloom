/** @jest-environment jsdom */
// `.blur()` and `.blur(radius)` on the DOM: the island material without a radius, the view's own pixels blurred with one
// (Compose's `Modifier.blur`, SwiftUI's `.blur(radius:)`), as Mention's Clips draws a photo's blurred bands beside the reel.

import { $r, $signal, Image, m$blur, mount, Text } from '../index';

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

describe('.blur', () => {
  it('with no radius is the island material, as before', () => {
    const { host, dispose } = mounted(() => m$blur(Text('x')));
    const e = host.querySelector('.bl-blur') as HTMLElement;
    expect(e).not.toBeNull();
    expect(e.classList.contains('bl-material')).toBe(true);
    expect(e.style.filter).toBe('');
    dispose();
  });

  it('with a radius blurs the view itself, in points, and is no material', () => {
    const { host, dispose } = mounted(() => m$blur(Image('https://example.com/a.jpg'), 24));
    const e = host.firstElementChild as HTMLElement;
    expect(e.style.filter).toBe('blur(24px)');
    expect(host.querySelector('.bl-material')).toBeNull();
    dispose();
  });

  it('follows a radius that changes, and 0 draws it sharp', async () => {
    const [r, setR] = $signal(8);
    const { host, dispose } = mounted(() =>
      m$blur(
        Image('https://example.com/a.jpg'),
        $r(() => r()),
      ),
    );
    const e = host.firstElementChild as HTMLElement;
    expect(e.style.filter).toBe('blur(8px)');
    setR(0);
    await Promise.resolve();
    expect(e.style.filter).toBe('');
    dispose();
  });
});
