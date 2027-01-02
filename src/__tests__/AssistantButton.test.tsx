import { Platform, ScrollView } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ScrollEdgeMask } from '../layout/ScrollEdgeMask';
import { AssistantButton } from '../page-header/AssistantButton';
import { createHeaderActionsHost, HeaderActionsHostContext } from '../page-header/context';
import { buildTheme } from '../theme/build-theme';
import { APP_COLOR_NAMES } from '../theme/color-presets';
import { contrastRatio, mixColors, AA_TEXT_CONTRAST } from '../styles/color-contrast';
import { signal, lip, crest, voicePalette } from '../page-header/assistant/aqua';
import {
  CAP,
  RAIL,
  REST,
  orbitAngle,
  rotorMatrix,
  spectrumMask,
  OUTSET,
  readingRoute,
} from '../page-header/assistant/motion';

// Jest does not choose the .native file as Metro does.
jest.mock('../layout/ScrollEdgeMask', () => jest.requireActual('../layout/ScrollEdgeMask.native'));
jest.mock('../hooks/use-prefers-reduced-motion', () => ({ usePrefersReducedMotion: () => false }));
jest.mock('../screen/use-screen-visible', () => ({ useScreenVisible: () => true }));

it.each(['android', 'ios'] as const)(
  'keeps the %s touch action on its visible suggestion, never on a hidden or stale one',
  (platform) => {
    const previous = Platform.OS;
    Platform.OS = platform;
    jest.useFakeTimers();
    try {
      const host = createHeaderActionsHost();
      host.setWidth(125);
      const onPress = jest.fn();
      const subject = (paused = false) => (
        <BloomThemeProvider fonts={false}>
          <HeaderActionsHostContext.Provider value={host}>
            <AssistantButton
              testID="assistant"
              label="Ask"
              suggestions={['Help me with this idea']}
              paused={paused}
              onPress={onPress}
            />
          </HeaderActionsHostContext.Provider>
        </BloomThemeProvider>
      );
      const page = render(subject());
      [28, 190].forEach((width, i) => {
        fireEvent(
          page.getByTestId(`assistant-measure-${i}`, { includeHiddenElements: true }),
          'layout',
          { nativeEvent: { layout: { x: 0, y: 0, width, height: 22 } } },
        );
      });
      const press = () => fireEvent.press(page.getByTestId('assistant'));
      const idle = () => {
        expect(page.UNSAFE_queryByType(ScrollView)).toBeNull();
        expect(page.UNSAFE_queryByType(ScrollEdgeMask)).toBeNull();
      };
      idle();
      press();
      act(() => {
        jest.advanceTimersByTime(5500);
      });
      act(() => {
        jest.advanceTimersByTime(150);
      });
      const button = page.getByTestId('assistant');
      expect(page.getAllByLabelText('Ask')).toHaveLength(1);
      expect(button.props.accessibilityRole).toBe('button');
      expect(button.props.accessibilityLabel).toBe('Ask');
      expect(button.props.accessibilityHint).toBe('Help me with this idea');
      if (platform === 'android') {
        const viewport = () => page.UNSAFE_getByType(ScrollView).props;
        expect(viewport()).toMatchObject({
          horizontal: true,
          scrollEnabled: false,
          disableScrollViewPanResponder: true,
          overScrollMode: 'never',
          keyboardShouldPersistTaps: 'always',
          showsHorizontalScrollIndicator: false,
          accessible: false,
          focusable: false,
          importantForAccessibility: 'no-hide-descendants',
          style: { pointerEvents: 'none' },
          contentContainerStyle: { width: '100%', height: '100%', overflow: 'hidden' },
          fadingEdgeLength: 11,
        });
        expect(viewport().onScroll).toBeUndefined();
        expect(viewport().contentOffset).toBeUndefined();
        act(() => host.setWidth(84));
        expect(viewport().fadingEdgeLength).toBe(8);
      } else {
        expect(page.UNSAFE_queryByType(ScrollView)).toBeNull();
        expect(page.UNSAFE_getByType(ScrollEdgeMask).props).toMatchObject({
          start: true,
          end: true,
          edgeWidth: 11,
        });
      }
      expect(page.getByTestId('assistant')).toBe(button);
      press();
      act(() => host.setWidth(240));
      idle();
      act(() => host.setWidth(125));
      page.rerender(subject(true));
      idle();
      press();
      expect(onPress.mock.calls).toEqual([[], [0], []]);
      page.unmount();
    } finally {
      Platform.OS = previous;
      jest.useRealTimers();
    }
  },
);

it('walks the whole perimeter at rest and in motion, including the circular and wide limits', () => {
  for (const width of [44, 90, 240]) {
    const angles = Array.from({ length: 101 }, (_, index) =>
      orbitAngle(REST + index / 100, width, 44),
    );
    expect((angles[100] ?? 0) - (angles[0] ?? 0)).toBeCloseTo(2 * Math.PI, 6);
    angles.slice(1).forEach((angle, index) => {
      expect(angle).toBeGreaterThan(angles[index] ?? Infinity);
    });
  }
  for (const mask of [CAP, RAIL]) {
    expect(mask[0]?.opacity).toBe(0);
    expect(mask[mask.length - 1]?.opacity).toBe(0);
    expect(mask.map(({ offset }) => offset)).toEqual(
      mask.map(({ offset }) => offset).sort((a, b) => a - b),
    );
  }
});

it('mirrors the reading route while holding both ends and leaves short phrases centred', () => {
  const fwd = readingRoute('Long sentence', 210, 102, 36, false);
  const rtl = readingRoute('Long sentence', 210, 102, 36, true);
  expect(fwd.edgeWidth).toBe(9);
  expect(rtl.edgeWidth).toBe(fwd.edgeWidth);
  expect(fwd.from).toBe(59);
  expect(rtl.from).toBe(-59);
  expect(fwd.hold).toBe(1300 + 118000 / 72 + 1100);
  expect(readingRoute('Idea', 30, 70, 36, false)).toEqual({
    from: 0,
    travel: 0,
    edgeWidth: 0,
    hold: 2440,
  });
});

it('uses the same voice period and resting frame in both renderers', () => {
  const start = signal(0, false);
  const full = signal(1, false);
  expect(full.voice).toBeCloseTo(start.voice, 6);
  expect(crest(120, 44, start).cx).toBeCloseTo(crest(120, 44, full).cx, 6);
  expect(lip(120, 44, start)).not.toEqual(lip(120, 44, signal(0.5, false)));
  expect(signal(0, true)).toEqual({ breath: 0, voice: 0 });
});

it('joins both native halo caps on physical pixels without moving the field or widening a circle', () => {
  for (const density of [1, 2, 2.625, 3]) {
    for (const height of [36, 44]) {
      for (const width of [height, 84, 85.333, 125, 240]) {
        const { box, inset, cap, rail } = spectrumMask(width, height, density);
        const pixels = (width - 2 * inset) * density;
        expect(pixels).toBeCloseTo(Math.round(pixels), 6);
        expect(2 * cap + rail).toBeCloseTo(box, 6);
        for (const join of [cap, cap + rail]) {
          const x = (join / box) * pixels;
          expect(x).toBeCloseTo(Math.round(x), 6);
        }
        expect(box / 2).toBeCloseTo(rotorMatrix(REST, width, height)[4], 6);
        expect(Math.abs(inset + height * OUTSET) * density).toBeLessThan(1);
        if (width === height) expect(rail).toBe(0);
      }
    }
  }
});

it('keeps the native SVG rotor centred and on the same orbit as web at each quarter turn', () => {
  for (const width of [44, 92, 240]) {
    for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
      const [a, b, c, d, x, y] = rotorMatrix(phase, width, 44);
      expect(a * d - b * c).toBeCloseTo((width * 44) / 4);
      expect((a * a + c * c) ** 0.5).toBeCloseTo(width / 2);
      expect((b * b + d * d) ** 0.5).toBeCloseTo(22);
      expect(x - y).toBeCloseTo((width - 44) / 2);
    }
  }
});
it('keeps even the brightest crest legible under live captions in every preset', () => {
  for (const preset of APP_COLOR_NAMES)
    for (const mode of ['light', 'dark'] as const) {
      const { colors } = buildTheme(preset, mode);
      for (const accent of [colors.primary, colors.tertiary]) {
        const { volume, opacity } = voicePalette(
          accent,
          mode === 'dark',
          colors.backgroundTertiary,
          colors.text,
        );
        const peak = mode === 'dark' ? volume[5][1] : volume[0][1];
        expect(opacity).toBeGreaterThan(0);
        expect(
          contrastRatio(colors.text, mixColors(colors.backgroundTertiary, peak, opacity)),
        ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
      }
    }
});
