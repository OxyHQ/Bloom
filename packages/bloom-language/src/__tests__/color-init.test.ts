// `Color(hex:)`, `Color(red:green:blue:opacity:)`, `Color(mix:with:by:)` and `Color(light:dark:)` (DOM) of a `.bloom` file: an app colour, React's
// token (`colorHex` / `colorRGB`) or the DOM renderer's CSS string, from the same channels.
import {
  colorHex as domColorHex,
  colorMix,
  colorPair,
  colorRGB as domColorRGB,
} from '../dom/modifiers';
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

describe('Color(mix:with:by:) on the DOM', () => {
  it('is a CSS srgb mix that keeps a role as its theme variable', () => {
    expect(colorMix('muted', '#0095f6', 0.25)).toBe(
      'color-mix(in srgb, var(--muted-foreground) 75%, #0095f6)',
    );
  });

  it('is the first colour at 0 and the second at 1', () => {
    expect(colorMix('#ff0000', '#0000ff', 0)).toBe('color-mix(in srgb, #ff0000 100%, #0000ff)');
    expect(colorMix('#ff0000', '#0000ff', 1)).toBe('color-mix(in srgb, #ff0000 0%, #0000ff)');
  });

  it('clamps a computed fraction, and reads NaN as 0', () => {
    expect(colorMix('primary', 'white', 2)).toBe('color-mix(in srgb, var(--primary) 0%, #ffffff)');
    expect(colorMix('primary', 'white', -1)).toBe(
      'color-mix(in srgb, var(--primary) 100%, #ffffff)',
    );
    expect(colorMix('primary', 'white', Number.NaN)).toBe(
      'color-mix(in srgb, var(--primary) 100%, #ffffff)',
    );
  });

  it('keeps the share free of float noise, and mixes a mix', () => {
    expect(colorMix('muted', 'primary', 1 / 3)).toBe(
      'color-mix(in srgb, var(--muted-foreground) 66.67%, var(--primary))',
    );
    const inner = colorMix('surface', 'primary', 0.1);
    expect(colorMix(inner, '#fff', 0.5)).toBe(`color-mix(in srgb, ${inner} 50%, #fff)`);
  });
});

describe('Color(light:dark:) on the DOM', () => {
  it('is CSS light-dark(), which the page color-scheme answers', () => {
    expect(colorPair('#9b6b00', '#e5b544')).toBe('light-dark(#9b6b00, #e5b544)');
  });

  it('keeps a role as its theme variable and takes a mix on either side', () => {
    expect(colorPair('foreground', 'background')).toBe(
      'light-dark(var(--foreground), var(--background))',
    );
    const mix = colorMix('muted', '#0095f6', 0.5);
    expect(colorPair('#fff', mix)).toBe(`light-dark(#fff, ${mix})`);
  });
});
