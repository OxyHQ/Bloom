/**
 * @jest-environment jsdom
 *
 * `RadialGradient(colors:center:startRadius:endRadius:)` (SwiftUI's) on the DOM: CSS's `radial-gradient()`, a circle of `endRadius`
 * round the unit point, each colour's location carried between the two radii.
 */
import { mount, RadialGradient } from '../index';

const host = () => {
  const h = document.createElement('div');
  document.body.append(h);
  return h;
};

const layer = (h: HTMLElement) => h.querySelector('.bl-gradient') as HTMLElement;

describe('RadialGradient', () => {
  it('spreads its colours between the two radii round the centre', () => {
    const h = host();
    mount((() => RadialGradient(['white', 'black'], 'center', 0, 120)) as never, h);
    expect(layer(h).style.backgroundImage).toBe(
      'radial-gradient(circle 120px at 50% 50%, #fff 0px, #000 120px)',
    );
    expect(layer(h).getAttribute('aria-hidden')).toBe('true');
  });

  it('starts at its start radius, round an off-centre point, each stop at its own location', () => {
    const h = host();
    mount(
      (() =>
        RadialGradient(
          [
            { color: 'black', location: 0 },
            { color: 'clear', location: 0.5 },
          ],
          'topLeading',
          20,
          100,
        )) as never,
      h,
    );
    expect(layer(h).style.backgroundImage).toBe(
      'radial-gradient(circle 100px at 0% 0%, #000 20px, transparent 60px)',
    );
  });

  it('centres on a unit point given by its fractions (`UnitPoint(x:y:)`)', () => {
    const h = host();
    mount((() => RadialGradient(['white', 'black'], [0.25, 0.75], 0, 40)) as never, h);
    expect(layer(h).style.backgroundImage).toBe(
      'radial-gradient(circle 40px at 25% 75%, #fff 0px, #000 40px)',
    );
  });

  it('paints one colour, or no ring, over the whole box', () => {
    const h = host();
    mount((() => RadialGradient(['black'], 'center', 0, 80)) as never, h);
    expect(layer(h).style.backgroundImage).toBe('linear-gradient(#000, #000)');
  });
});
