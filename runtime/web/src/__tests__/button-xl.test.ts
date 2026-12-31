/** @jest-environment jsdom */
// The Button scale (ADR 0015): a glass button keeps the size it asks for (glass never forces one), and the stylesheet draws `xl` at 56 with
// the capsule radius that follows the box (a `.frame` on a circle is still a circle); `compact`, `regular` and `large` read the control tokens.
import {
  Button,
  Icon,
  m$shape,
  m$size,
  m$style,
  m$frame,
  m$label,
  m$iconOnly,
  m$iconSize,
  HStack,
} from '../index';
import { STYLESHEET } from '../styles.generated';
import { GlyphCall } from '../glyphs';

const circle = (size: string) =>
  m$label(m$size(m$shape(m$style(Button(Icon(GlyphCall)), 'glass'), 'circle'), size), 'Call');

test('a glass button keeps the size it asks for, regular when it asks none', () => {
  const xl = circle('xl');
  expect(xl.classList.contains('bl-button-xl')).toBe(true);
  expect(xl.classList.contains('bl-button-md')).toBe(false);
  expect(xl.classList.contains('bl-shape-circle')).toBe(true);
  expect(circle('lg').classList.contains('bl-button-lg')).toBe(true);
  expect(circle('sm').classList.contains('bl-button-sm')).toBe(true);
  expect(circle('compact').classList.contains('bl-button-compact')).toBe(true);
  expect(m$style(Button(Icon(GlyphCall)), 'glass').classList.contains('bl-button-regular')).toBe(
    true,
  );
  // The size can change after the style: still xl.
  const later = m$size(m$style(Button(Icon(GlyphCall)), 'glass'), 'xl');
  expect(later.classList.contains('bl-button-xl')).toBe(true);
});

test('a frame on a circle button sets its box, and the stylesheet keeps the capsule radius and the xl height', () => {
  const framed = m$frame(circle('lg'), '56', '64');
  expect(framed.style.width).not.toBe('');
  expect(framed.style.height).not.toBe('');
  expect(STYLESHEET).toMatch(/\.bl-button-xl\{--bl-btn-height:56px;height:56px;padding:0 16px/);
  expect(STYLESHEET).toMatch(
    /\.bl-button-regular\{--bl-btn-height:var\(--bl-control-regular\);height:var\(--bl-control-regular\)/,
  );
  expect(STYLESHEET).toMatch(/\.bl-button-compact\{--bl-btn-height:var\(--bl-control-compact\)/);
  expect(STYLESHEET).toMatch(/\.bl-button-large\{--bl-btn-height:var\(--bl-control-large\)/);
  // The height a shape is measured from is never a palette's variable (`--bl-btn-h` is the hover fill).
  expect(STYLESHEET).not.toMatch(
    /\.bl-button-(compact|regular|large|xs|sm|md|lg|xl)\{[^}]*--bl-btn-h:/,
  );
  expect(STYLESHEET).toMatch(/\.bl-button\{[^}]*border-radius:9999px/);
  expect(STYLESHEET).toMatch(/\.bl-button\.bl-shape-circle\{aspect-ratio:1/);
  expect(STYLESHEET).toContain(
    '.bl-button.bl-shape-rounded,.bl-button.bl-shape-squircle{border-radius:calc(var(--bl-btn-height, 36px) * var(--bl-btn-rounded))}',
  );
  expect(STYLESHEET).toMatch(/--bl-btn-rounded: ?0\.274/);
  // The floating action is 62 (the bottom bar's height) whatever its shape.
  expect(STYLESHEET).toContain('.bl-button.bl-fab{--bl-btn-height: var(--bl-control-fab);');
  expect(STYLESHEET).toMatch(/corner-shape:squircle/);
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
        `\\.bl-button-${size} \\.bl-button-label>\\.bl-icon:only-child,\\.bl-button-${size}\\.bl-button-icon-only \\.bl-icon\\{--bl-icon: ?${px}px`,
      ),
    );
  }
  // The icon's own `.size(.xl)` is inline on it (`--bl-icon`), which the stylesheet's rule does not beat.
  const own = m$size(Icon(GlyphCall), 'xl');
  expect(own.style.getPropertyValue('--bl-icon')).toBe('28px');
});

test('`.iconOnly()` marks a button whose glyph is drawn by something other than a bare icon, and the table reaches that icon', () => {
  // A view of the program that holds an icon in a wrapper: not `:only-child` of the label, so the button says it.
  const wrapped = () => Button(HStack(Icon(GlyphCall)));
  expect(wrapped().classList.contains('bl-button-icon-only')).toBe(false);
  const only = m$iconOnly(wrapped());
  expect(only.classList.contains('bl-button-icon-only')).toBe(true);
  expect(m$iconOnly(wrapped(), false).classList.contains('bl-button-icon-only')).toBe(false);
  // The rule that sets the glyph of the rung names the marked button's icons, at any depth.
  expect(STYLESHEET).toMatch(/\.bl-button-xl\.bl-button-icon-only \.bl-icon\{--bl-icon: ?24px/);
});

test('an explicit button glyph size follows its token independently of the hit target', () => {
  const button = m$iconSize(circle('xl'), '2xl');
  expect(button.classList.contains('bl-button-xl')).toBe(true);
  expect(button.style.getPropertyValue('--bl-button-glyph')).toBe('32px');
  expect(button.hasAttribute('data-icon-size')).toBe(true);
  m$iconSize(button, 22);
  expect(button.style.getPropertyValue('--bl-button-glyph')).toBe('22px');
  m$iconSize(button, Number.NaN);
  expect(button.hasAttribute('data-icon-size')).toBe(false);
  expect(button.style.getPropertyValue('--bl-button-glyph')).toBe('');
});
