/**
 * Large text on native. A content button's height is its size's at the default font scale and grows
 * with its label's line box past it, so the label is never clipped (Apple: content grows with Dynamic
 * Type). It stays a fixed height, never a `minHeight`, so a row's default `alignItems: 'stretch'` does
 * not stretch it to a taller neighbour. Chrome (a floating control, a floating group's members) and a
 * square icon button keep their height; their label's scale is capped where its line box would leave
 * the box. Before, every native button pinned its size's height: an `md` button's 20pt label line
 * outgrew its 36pt box at a 1.8 font scale and was cut.
 */
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Button } from '../button';
import { maxLabelScale, scaledButtonHeight } from '../button/Button';
import { BUTTON_GEOMETRY } from '../button/shared';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { mockWindowSize } from './support/window-size';

afterEach(() => jest.restoreAllMocks());

const heightOf = (screen: ReturnType<typeof render>, testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style)?.height;

function subject() {
  return render(
    <BloomThemeProvider mode="light">
      <Button testID="content">Save changes</Button>
      <Button iconOnly accessibilityLabel="More" testID="square" />
      <LensMaterialProvider value="lens">
        <Button testID="chrome">Done</Button>
        <Button.Group>
          <Button testID="member">Share</Button>
        </Button.Group>
      </LensMaterialProvider>
    </BloomThemeProvider>,
  );
}

it('keeps every size at its height at the default font scale', () => {
  mockWindowSize({ width: 390, height: 844, fontScale: 1 });
  const screen = subject();
  expect(heightOf(screen, 'content')).toBe(BUTTON_GEOMETRY.md.height);
  expect(heightOf(screen, 'chrome')).toBe(BUTTON_GEOMETRY.lg.height);
  for (const size of ['xs', 'sm', 'md', 'lg'] as const) {
    const { height, lineHeight } = BUTTON_GEOMETRY[size];
    expect(scaledButtonHeight(height, lineHeight, 1)).toBe(height);
  }
});

it('grows a content button with its label at the largest font scale, and keeps chrome', () => {
  // Android's largest font scale is 2.0; iOS AX5 body is 53/17, about 3.1.
  mockWindowSize({ width: 390, height: 844, fontScale: 2 });
  const screen = subject();
  const md = BUTTON_GEOMETRY.md;
  // 20 × 2 + 8: the label's line box with 4 above and below.
  expect(heightOf(screen, 'content')).toBe(md.lineHeight * 2 + 8);
  expect(heightOf(screen, 'content')).toBeGreaterThan(md.height);
  // Chrome and a square icon button keep their size.
  expect(heightOf(screen, 'chrome')).toBe(BUTTON_GEOMETRY.lg.height);
  expect(heightOf(screen, 'member')).toBe(BUTTON_GEOMETRY.lg.height);
  expect(heightOf(screen, 'square')).toBe(md.height);
  // Their labels stop scaling where the line box would leave the box.
  const label = screen.getByText('Done');
  expect(label.props.maxFontSizeMultiplier).toBe(
    maxLabelScale(BUTTON_GEOMETRY.lg.height, BUTTON_GEOMETRY.lg.lineHeight),
  );
  expect(screen.getByText('Save changes').props.maxFontSizeMultiplier).toBeUndefined();
});

it('caps a fixed button’s label so its scaled line box always fits', () => {
  for (const size of ['xs', 'sm', 'md', 'lg'] as const) {
    const { height, lineHeight } = BUTTON_GEOMETRY[size];
    const cap = maxLabelScale(height, lineHeight);
    expect(cap).toBeGreaterThanOrEqual(1);
    expect(lineHeight * cap + 8).toBeLessThanOrEqual(height + 1e-9);
  }
});
