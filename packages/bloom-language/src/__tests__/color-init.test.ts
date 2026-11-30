// `Color(hex:)` and `Color(red:green:blue:opacity:)` of a `.bloom` file: an app colour, React's
// token (`colorHex` / `colorRGB`) or the DOM renderer's CSS string, from the same channels.
import { colorHex as domColorHex, colorRGB as domColorRGB } from '../dom/modifiers';
import { colorHex, colorRGB } from '../tokens';

describe('Color(hex:) and Color(red:green:blue:opacity:)', () => {
  it('is an app colour, one token per hex', () => {
    const violet = colorHex('#8B5CF6');
    expect(violet).toMatchObject({ scale: 'color', value: '#8b5cf6' });
    expect(colorHex('#8b5cf6')).toBe(violet);
    expect(violet.key).not.toBe(colorHex('#f5f5f5').key);
  });

  it('takes the alpha last, and an opacity scales it as a role’s does', () => {
    expect(colorHex('#8b5cf680').value).toBe('#8b5cf680');
    expect(colorHex('#fff').value).toBe('#fff');
    expect(colorHex('#8b5cf6').opacity('half').value).toBe('#8b5cf680');
  });

  it('is transparent for what is no hex, as data may be', () => {
    expect(colorHex('violet').value).toBe('#00000000');
    expect(colorHex('#12345').value).toBe('#00000000');
    expect(domColorHex('8b5cf6')).toBe('transparent');
  });

  it('reads channels from 0 to 1, clamped, as SwiftUI does', () => {
    expect(colorRGB(0.55, 0.36, 0.96).value).toBe('#8c5cf5');
    expect(colorRGB(1, 1, 1, 0.5).value).toBe('#ffffff80');
    expect(colorRGB(2, -1, Number.NaN).value).toBe('#ff0000');
    expect(domColorRGB(0.55, 0.36, 0.96)).toBe('#8c5cf5');
    expect(domColorRGB(1, 1, 1, 0.5)).toBe('#ffffff80');
    expect(domColorHex('#F5F5F5')).toBe('#f5f5f5');
  });
});
