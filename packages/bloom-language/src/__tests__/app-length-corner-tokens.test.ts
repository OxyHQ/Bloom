import { defineTokens, resolveCorner, resolveLength } from '../tokens';
import { VStack } from '../primitives';

describe('an app’s own lengths and corners (defineTokens({ length, corner }))', () => {
  const sk = defineTokens({ length: { '48%': '48%', rail: 72 }, corner: { '5': 5 } });

  it('a length is its points or its percentage of the parent', () => {
    expect(resolveLength(sk.length['48%'])).toBe('48%');
    expect(resolveLength(sk.length.rail)).toBe(72);
  });

  it('a corner is its radius, not Bloom’s default', () => {
    expect(resolveCorner(sk.corner['5'])).toBe(5);
  });

  it('a corner token keys its modifier by itself, apart from another of the same value', () => {
    const other = defineTokens({ corner: { '5': 5 } });
    const a = VStack().corner(sk.corner['5']);
    const b = VStack().corner(other.corner['5']);
    expect(a.modifiers[0]?.key).not.toBe(b.modifiers[0]?.key);
    expect(a.modifiers[0]?.key).not.toContain('[object');
  });

  it('a length every platform cannot draw is refused', () => {
    expect(() =>
      defineTokens({ length: { viewport: 'var(--bloom-screen-viewport-height)' as never } }),
    ).toThrow(/no length every platform draws/);
    expect(() => defineTokens({ length: { wide: '48' as never } })).toThrow();
  });
});
