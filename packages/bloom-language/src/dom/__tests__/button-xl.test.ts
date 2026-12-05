/** @jest-environment jsdom */
// The control scale's `xl` (56): a glass circle button keeps it (a button on glass takes the input's size unless it asks for `lg` or `xl`), and
// the stylesheet draws it at 56 with the capsule radius that follows the box (a `.frame` on a circle is still a circle).
import { Button, Icon, m$shape, m$size, m$style, m$frame, m$label } from '../index';
import { STYLESHEET } from '../styles.generated';
import { RiPhoneLine } from '../glyphs.generated';

const circle = (size: string) =>
  m$label(m$size(m$shape(m$style(Button(Icon(RiPhoneLine)), 'glass'), 'circle'), size), 'Call');

test('a glass circle button asks for xl and keeps it, where md would be the input size', () => {
  const xl = circle('xl');
  expect(xl.classList.contains('bl-button-xl')).toBe(true);
  expect(xl.classList.contains('bl-button-md')).toBe(false);
  expect(xl.classList.contains('bl-shape-circle')).toBe(true);
  expect(circle('lg').classList.contains('bl-button-lg')).toBe(true);
  // Another size on glass is the input's, as before.
  expect(circle('sm').classList.contains('bl-button-md')).toBe(true);
  // The size can change after the style: still xl.
  const later = m$size(m$style(Button(Icon(RiPhoneLine)), 'glass'), 'xl');
  expect(later.classList.contains('bl-button-xl')).toBe(true);
});

test('a frame on a circle button sets its box, and the stylesheet keeps the capsule radius and the xl height', () => {
  const framed = m$frame(circle('lg'), '56', '64');
  expect(framed.style.width).not.toBe('');
  expect(framed.style.height).not.toBe('');
  expect(STYLESHEET).toMatch(/\.bl-button-xl\{height:56px;padding:0 16px/);
  expect(STYLESHEET).toMatch(/\.bl-button\{[^}]*border-radius:9999px/);
  expect(STYLESHEET).toMatch(/\.bl-button\.bl-shape-circle\{aspect-ratio:1/);
  expect(STYLESHEET).toMatch(/:not\(\.bl-button-lg,\.bl-button-xl\)/);
});

test('the glyph of an icon-only button follows the size table, and an icon that names its size keeps it', () => {
  // The table of the Kotlin runtime's `iconButtonGlyph` and Bloom's ICON_BUTTON_ICON_SIZE: 14, 16, 20, 20, and 24 at xl.
  for (const [size, px] of [
    ['xs', 14],
    ['sm', 16],
    ['xl', 24],
  ] as const) {
    expect(STYLESHEET).toMatch(
      new RegExp(
        `\\.bl-button-${size} \\.bl-button-label>\\.bl-icon:only-child\\{--bl-icon: ?${px}px`,
      ),
    );
  }
  // The icon's own `.size(.xl)` is inline on it (`--bl-icon`), which the stylesheet's rule does not beat.
  const own = m$size(Icon(RiPhoneLine), 'xl');
  expect(own.style.getPropertyValue('--bl-icon')).toBe('28px');
});
