/**
 * @jest-environment jsdom
 */
// The DOM's TrustBadge against Bloom's (`trust-badge/TrustBadge.tsx`, `shared.ts`): its colour at
// every score in both modes, its size, its name, and its press.
import { TrustBadge, m$label, m$onPress, m$size } from '../index';
import { $signal } from '../reactive';

const { trustBadgeColor }: { trustBadgeColor: (score: number, theme: unknown) => string } =
  jest.requireActual('../../../../../src/trust-badge/shared');
const { buildTheme }: { buildTheme: (name: string, mode: string) => unknown } = jest.requireActual(
  '../../../../../src/theme/build-theme',
);

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const fill = (e: HTMLElement) => e.querySelector('path')?.getAttribute('fill');

describe("TrustBadge: Bloom's TrustBadge on the DOM", () => {
  test("its colour is Bloom's at every score, light and dark", () => {
    const light = buildTheme('oxy', 'light');
    const dark = buildTheme('oxy', 'dark');
    for (const score of [1, 2, 25, 50, 50.5, 75, 92, 99]) {
      expect(fill(TrustBadge(score))).toBe(
        `light-dark(${trustBadgeColor(score, light)},${trustBadgeColor(score, dark)})`,
      );
    }
    expect(fill(TrustBadge(100))).toBe(trustBadgeColor(100, light));
    expect(fill(TrustBadge(140))).toBe(trustBadgeColor(100, light));
  });

  test('score 0 (and a non-finite one) draws nothing', () => {
    expect(TrustBadge(0).hidden).toBe(true);
    expect(TrustBadge(Number.NaN).hidden).toBe(true);
    expect(TrustBadge(-3).hidden).toBe(true);
  });

  test('a labelled image of its size, named by the rounded score unless .label names it', async () => {
    const e = TrustBadge(72.4);
    expect(e.getAttribute('role')).toBe('img');
    expect(e.getAttribute('aria-label')).toBe('Trust level 72 of 100');
    expect(e.style.width).toBe('18px');
    m$size(e, 'lg');
    m$label(e, 'Verified');
    await flush();
    expect(e.style.width).toBe('22px');
    expect(e.querySelector('svg')?.getAttribute('width')).toBe('22');
    expect(e.getAttribute('aria-label')).toBe('Verified');
  });

  test('a score that changes is drawn again', async () => {
    const [score, setScore] = $signal(100);
    const e = TrustBadge(score);
    setScore(0);
    await flush();
    expect(e.hidden).toBe(true);
  });

  test('.onPress puts the seal in a button (named in its place) that keeps its press from the row around it', () => {
    let pressed = 0;
    let row = 0;
    const parent = document.createElement('div');
    parent.addEventListener('click', () => {
      row += 1;
    });
    const e = m$onPress(TrustBadge(60), () => {
      pressed += 1;
    });
    parent.appendChild(e);
    const button = e.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('Trust level 60 of 100');
    expect(e.hasAttribute('role')).toBe(false);
    button.click();
    expect(pressed).toBe(1);
    expect(row).toBe(0);
  });
});
