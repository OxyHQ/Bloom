/** @jest-environment jsdom */
// Concentric corners in the DOM (`concentric.ts`): the kit's formula, from the views' declared geometry, drawn once the view is in the page.
import { resolveCorners } from '../concentric';
import { VStack, m$border, m$corner, m$padding, mount } from '../index';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the formula', () => {
  it("is the kit's: each corner less the smaller adjacent gap, clamped at zero, a pill kept", () => {
    // [radius, gaps (top, right, bottom, left), corners (top left, top right, bottom right, bottom left)]: the React kit's `resolveConcentricCorners` gave these.
    const cases: [number, [number, number, number, number], [number, number, number, number]][] = [
      [24, [8, 8, 8, 8], [16, 16, 16, 16]],
      [24, [4, 12, 30, 0], [24, 20, 12, 24]],
      [12, [16, 16, 16, 16], [0, 0, 0, 0]],
      [9999, [8, 8, 8, 8], [9999, 9999, 9999, 9999]],
      [20, [0, 0, 0, 0], [20, 20, 20, 20]],
    ];
    for (const [radius, [top, right, bottom, left], [tl, tr, br, bl]] of cases) {
      const corners = {
        topLeft: radius,
        topRight: radius,
        bottomRight: radius,
        bottomLeft: radius,
      };
      const gap = { top, right, bottom, left };
      expect(resolveCorners(corners, gap)).toEqual({
        topLeft: tl,
        topRight: tr,
        bottomRight: br,
        bottomLeft: bl,
      });
    }
  });
});

describe('a concentric view', () => {
  afterEach(() => document.body.replaceChildren());

  it('takes the corners of the shape around it, less its padding', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    mount(() => m$corner(m$padding(VStack(m$corner(VStack(), 'concentric')), 8), 24), host);
    await flush();
    const inner = host.querySelector('.bl-v .bl-v') as HTMLElement;
    expect(inner.style.borderTopLeftRadius).toBe('16px');
    expect(inner.style.borderBottomRightRadius).toBe('16px');
  });

  it('subtracts the wrappers and borders between them, and nests', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    mount(
      () =>
        m$corner(
          m$border(
            m$padding(
              VStack(
                m$padding(
                  VStack(
                    m$corner(m$padding(VStack(m$corner(VStack(), 'concentric')), 6), 'concentric'),
                  ),
                  4,
                ),
              ),
              8,
            ),
            'border',
            2,
          ),
          32,
        ),
      host,
    );
    await flush();
    const [, , middle, inner] = [...host.querySelectorAll<HTMLElement>('.bl-v')];
    // 32 less the outer's 8 and 2, less the wrapper's 4: 18; the inner one less the middle's 6: 12.
    expect(middle?.style.borderTopLeftRadius).toBe('18px');
    expect(inner?.style.borderTopLeftRadius).toBe('12px');
  });

  it('has no corners of its own where no shape is around it', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    mount(() => m$corner(VStack(), 'concentric'), host);
    await flush();
    expect((host.querySelector('.bl-v') as HTMLElement).style.borderTopLeftRadius).toBe('');
  });
});
