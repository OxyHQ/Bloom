/** @jest-environment jsdom */
// `.cutout(diameter:x:y:over:scale:dx:dy:)`: a circle cut out of a view at a declared place, background included, so what is
// behind shows through; with `over`, it follows a `.scrollLinked` view through the same scroll-driven animation. jsdom has no
// masks or layout: these hold the custom properties the stylesheet reads and the stylesheet's own rule.

import { $r, $signal, m$cutout, mount, Text, VStack } from '../index';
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

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const rule = () => STYLESHEET.split('/*needs:bl-cutout*/')[1]!.split('/*end*/')[0]!;

describe('.cutout', () => {
  it('declares a centred circle by its diameter alone', () => {
    const { host, dispose } = mounted(() => m$cutout(VStack(Text('ring')), { diameter: 77 }));
    const e = host.querySelector('.bl-cutout') as HTMLElement;
    const v = (name: string) => e.style.getPropertyValue(`--bl-cut-${name}`);
    expect(v('d')).toBe('77px');
    expect(v('x')).toBe('');
    expect(v('y')).toBe('');
    expect(e.classList.contains('bl-cutout-linked')).toBe(false);
    expect(v('from')).toBe('');
    dispose();
  });

  it('places the circle and links it to the scroll as a .scrollLinked view moves', () => {
    const { host, dispose } = mounted(() =>
      m$cutout(VStack(Text('band')), {
        diameter: 90,
        x: 61,
        y: 170,
        over: { lowerBound: 0, upperBound: 120 },
        scale: 0.45,
        dy: 16,
      }),
    );
    const e = host.querySelector('.bl-cutout') as HTMLElement;
    const v = (name: string) => e.style.getPropertyValue(`--bl-cut-${name}`);
    expect(v('d')).toBe('90px');
    expect(v('x')).toBe('61px');
    expect(v('y')).toBe('170px');
    expect(e.classList.contains('bl-cutout-linked')).toBe(true);
    expect(v('from')).toBe('0px');
    expect(v('to')).toBe('120px');
    expect(v('to-s')).toBe('0.45');
    expect(v('to-dx')).toBe('');
    expect(v('to-dy')).toBe('16px');
    dispose();
  });

  it('takes none for a field as the field left out', () => {
    const { host, dispose } = mounted(() =>
      m$cutout(VStack(Text('band')), { diameter: 90, x: null, over: null, scale: 0.45 }),
    );
    const e = host.querySelector('.bl-cutout') as HTMLElement;
    expect(e.style.getPropertyValue('--bl-cut-x')).toBe('');
    expect(e.classList.contains('bl-cutout-linked')).toBe(false);
    expect(e.style.getPropertyValue('--bl-cut-to-s')).toBe('');
    dispose();
  });

  it('follows a geometry that changes, and drops the link when it goes', async () => {
    const [size, setSize] = $signal(90);
    const { host, dispose } = mounted(() =>
      m$cutout(
        VStack(Text('band')),
        $r(() =>
          size() > 50
            ? { diameter: size(), over: { lowerBound: 0, upperBound: 120 }, scale: 0.5 }
            : { diameter: size() },
        ),
      ),
    );
    const e = host.querySelector('.bl-cutout') as HTMLElement;
    expect(e.style.getPropertyValue('--bl-cut-d')).toBe('90px');
    expect(e.classList.contains('bl-cutout-linked')).toBe(true);
    setSize(40);
    await flush();
    expect(e.style.getPropertyValue('--bl-cut-d')).toBe('40px');
    expect(e.classList.contains('bl-cutout-linked')).toBe(false);
    expect(e.style.getPropertyValue('--bl-cut-to-s')).toBe('');
    dispose();
  });

  it("is a mask over the view, the circle's edge a px of antialiasing, from the trailing side right to left", () => {
    const css = rule();
    expect(css).toContain('mask-image:var(--bl-cut-mask)');
    expect(css).toMatch(/radial-gradient\(\s*circle at var\(--bl-cut-at\),/);
    expect(css).toContain('transparent calc(var(--bl-cut-r) - 0.5px)');
    expect(css).toContain('#000 calc(var(--bl-cut-r) + 0.5px)');
    expect(css).toContain('--bl-cut-r: calc(var(--bl-cut-d, 0px) * var(--bl-cut-s) / 2)');
    expect(css).toContain('.bl-cutout:dir(rtl)');
    // What a scroll link moves is registered, so an animation interpolates it, and the animation is the scroll's.
    expect(css).toContain('@property --bl-cut-s');
    expect(css).toContain('animation-timeline:scroll(nearest)');
    // Nothing paints the gap: no fill, border or shadow.
    expect(css).not.toMatch(/background|border|box-shadow/);
  });
});
