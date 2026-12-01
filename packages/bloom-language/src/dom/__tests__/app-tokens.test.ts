/**
 * @jest-environment jsdom
 */
// An app's tokens on the DOM (`defineTokens`): each the value its modifier reads, and an app
// colour at an opacity as the React path's `colorAtOpacity` paints it.
import { defineTokens, m$background, m$foreground, m$padding, Text, VStack } from '../index';

describe("defineTokens: an app's tokens on the DOM", () => {
  const brand = defineTokens({
    color: { blue: '#1877f2', soft: 'rgb(24, 119, 242)', named: 'rebeccapurple' },
    space: { gutter: 18 },
    leading: { roomy: 1.4 },
  });

  test('a size is its points and a leading its ratio', () => {
    expect(brand.space.gutter).toBe(18);
    expect(brand.leading.roomy).toBe('1.4');
    expect(m$padding(VStack(), brand.space.gutter).style.paddingTop).toBe('18px');
  });

  test('a colour paints as written, in the text and behind it', () => {
    expect(String(brand.color.blue)).toBe('#1877f2');
    expect(m$foreground(Text('a'), brand.color.blue as never).style.color).toBe(
      'rgb(24, 119, 242)',
    );
    expect(m$background(VStack(), brand.color.blue as never).style.backgroundColor).toBe(
      'rgb(24, 119, 242)',
    );
  });

  test('.opacity scales a hex alpha and an rgb(), and is the same value each time', () => {
    expect(brand.color.blue.opacity('half').value).toBe('#1877f280');
    expect(brand.color.soft.opacity('25').value).toBe('rgba(24,119,242,0.25)');
    expect(brand.color.blue.opacity('half')).toBe(brand.color.blue.opacity('half'));
    expect(
      m$background(VStack(), brand.color.blue.opacity('half') as never).style.backgroundColor,
    ).toMatch(/^rgba\(24, 119, 242, 0\.50?2?\)$/); // jsdom rounds the alpha (Chrome: 0.502)
    expect(() => brand.color.named.opacity('half')).toThrow(/no channels/);
  });
});
