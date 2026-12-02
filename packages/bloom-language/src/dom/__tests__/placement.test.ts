/**
 * @jest-environment jsdom
 */
// The shared post row's placement on the DOM, against the React path: `.offset` (its transform,
// `render.tsx`), a ZStack's `.alignment` (Bloom's `DepthStack`) and `.textAlign` (`style.ts`).
import { Text, VStack, ZStack, m$alignment, m$offset, m$textAlign } from '../index';
import { $r, $signal } from '../reactive';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('.offset', () => {
  test('points and space tokens, along one axis or both', () => {
    expect(m$offset(VStack(), { x: -16 }).style.transform).toBe('translateX(-16px)');
    expect(m$offset(VStack(), { x: 5.4, y: -5.4 }).style.transform).toBe(
      'translateX(5.4px) translateY(-5.4px)',
    );
    expect(m$offset(VStack(), { y: 'md' }).style.transform).toBe('translateY(12px)');
  });

  test('nothing at zero, and an offset a state reads moves with it', async () => {
    const [moved, setMoved] = $signal(false);
    const e = m$offset(
      Text('Moves'),
      $r(() => ({ x: moved() ? 'lg' : 'none', y: moved() ? 'xs' : 'none' })),
    );
    expect(e.style.transform).toBe('');
    setMoved(true);
    await flush();
    expect(e.style.transform).toBe('translateX(16px) translateY(4px)');
    setMoved(false);
    await flush();
    expect(e.style.transform).toBe('');
  });
});

describe("a ZStack's .alignment", () => {
  test('centred by default (the stylesheet), and each alignment across and down', () => {
    const cases: [string, string, string][] = [
      ['center', 'center', 'center'],
      ['bottom-trailing', 'end', 'end'],
      ['top-leading', 'start', 'start'],
      ['top', 'center', 'start'],
      ['trailing', 'end', 'center'],
    ];
    for (const [alignment, across, down] of cases) {
      const e = m$alignment(ZStack(Text('a')), alignment);
      expect([e.style.justifyItems, e.style.alignItems]).toEqual([across, down]);
    }
  });
});

describe('.textAlign', () => {
  test('as the React path writes it: start and end are left and right', () => {
    expect(m$textAlign(Text('a'), 'center').style.textAlign).toBe('center');
    expect(m$textAlign(Text('a'), 'start').style.textAlign).toBe('left');
    expect(m$textAlign(Text('a'), 'end').style.textAlign).toBe('right');
    expect(m$textAlign(Text('a'), 'justify').style.textAlign).toBe('justify');
  });
});
