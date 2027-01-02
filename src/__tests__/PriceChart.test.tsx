import { act, fireEvent, render } from '@testing-library/react-native';
import { ClipPath, G, Rect } from 'react-native-svg';
import { PriceChart, type PriceChartProps, type PricePoint } from '../chart-cards/price';
import {
  priceAt,
  priceChartRose,
  priceChartScale,
  priceMorph,
  priceSeries,
} from '../chart-cards/price-geometry';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resolvedStyle } from './support/rendered-style';

jest.mock('../hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: jest.fn(() => true),
}));

const prices: PricePoint[] = [
  { label: '09:00', value: 10 },
  { label: '10:00', value: 12 },
  { label: '11:00', value: 8 },
  { label: '12:00', value: 11 },
];

describe('price scale', () => {
  it('puts the prices and previous close on the same inset scale', () => {
    const result = priceChartScale(prices, 10);
    expect(result.line).toHaveLength(4);
    expect(result.line[2]).toBeCloseTo(0.06);
    expect(result.line[1]).toBeCloseTo(0.94);
    expect(result.reference).toBeCloseTo(0.5);
    expect(result.bars).toEqual([]);
    const higher = priceChartScale(prices, 14);
    expect(higher.reference).toBeCloseTo(0.94);
    expect(higher.line[1]).toBeLessThan(0.94);
  });

  it('uses only positive volumes, with 4% clearance above the largest bar', () => {
    const result = priceChartScale([
      { label: 'a', value: 1, volume: 50 },
      { label: 'b', value: 2, volume: 100 },
      { label: 'c', value: 3, volume: null },
      { label: 'd', value: 4, volume: -3 },
      { label: 'e', value: 5, volume: Number.POSITIVE_INFINITY },
    ]);
    expect(result.line[0]).toBeCloseTo(0.22);
    expect(result.bars).toEqual([0.09, 0.18, 0, 0, 0]);
    expect(result.reference).toBeNull();
    expect(priceChartScale([{ label: 'a', value: 1, volume: 0 }]).bars).toEqual([]);
  });

  it('centres a flat quote and rejects missing or corrupt prices without renumbering observations', () => {
    const point = { label: 'a', value: 1 };
    expect(priceChartScale([point]).line[0]).toBeCloseTo(0.5);
    expect(priceChartScale([point, point], 1).reference).toBeCloseTo(0.5);
    const empty = { line: [], reference: null, bars: [] };
    expect(priceChartScale([], 2)).toEqual(empty);
    expect(priceChartScale([point, { label: 'b', value: Number.NaN }, point])).toEqual(empty);
  });

  it('treats a flat price as up and defaults to the opening value', () => {
    expect(priceChartRose(prices)).toBe(true);
    expect(priceChartRose(prices, 11)).toBe(true);
    expect(priceChartRose(prices, 12)).toBe(false);
    expect(priceChartRose([...prices].reverse())).toBe(false);
    expect(priceChartRose([])).toBe(true);
  });

  it('morphs between different sampling grids, retaining both sets of peaks and allowing interruption', () => {
    const before = priceSeries([0, 1, 0]);
    const after = priceSeries([1, 0, 0, 1]);
    const at = priceMorph(before, after);
    expect(at(0)).toBe(before);
    expect(at(1)).toBe(after);
    const mid = at(0.5);
    expect(mid.map(({ x }) => x)).toEqual([0, 1 / 3, 0.5, 2 / 3, 1]);
    expect(priceAt(mid, 0.5)).toBeCloseTo(0.5);
    expect(priceAt(mid, 1 / 3)).toBeCloseTo(1 / 3);
    const live = priceSeries([0.75]);
    expect(live[0]?.x).toBe(0.5);
    const retarget = priceMorph(mid, live);
    expect(retarget(0)).toBe(mid);
    expect(priceAt(retarget(0.5), 0.5)).toBeCloseTo(0.625);
    expect(retarget(1)).toBe(live);
  });
});

const chart = (props: Partial<PriceChartProps> = {}) => (
  <BloomThemeProvider colorPreset="teal" mode="dark">
    <PriceChart points={prices} testID="p" {...props} />
  </BloomThemeProvider>
);
function mount(props: Partial<PriceChartProps> = {}) {
  const tree = render(chart(props));
  act(() => {
    fireEvent(tree.getByTestId('p-plot'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 192, x: 0, y: 0 } },
    });
  });
  return tree;
}
// Decorative SVG and text are hidden from accessibility, leaving one slider.
const drawn = { includeHiddenElements: true };
const touch = (locationX: number) => ({ nativeEvent: { locationX, locationY: 64 } });

describe('PriceChart', () => {
  it('scrubs nearest observations, yields to a scroll parent and clears only once', () => {
    const onActiveIndexChange = jest.fn();
    const view = mount({ onActiveIndexChange, format: (n) => `$${n.toFixed(2)}` });
    const surface = view.getByTestId('p-plot-surface');
    expect(surface.props.onResponderTerminationRequest()).toBe(true);
    expect(view.queryByTestId('p-plot-volume', drawn)).toBeNull();
    expect(view.getByTestId('p-plot-reference', drawn).props.y1).toBeCloseTo(84);
    fireEvent(surface, 'responderGrant', touch(99));
    expect(view.getByTestId('p-plot-dot', drawn).props.cx).toBe(100);
    expect(view.getByTestId('p-plot-dot', drawn).props.cy).toBeCloseTo(168 * 0.06);
    expect(view.getByTestId('p-plot-value', drawn).props.children).toBe('$12.00 · 10:00');
    fireEvent(surface, 'responderMove', touch(102));
    fireEvent(surface, 'responderMove', touch(Number.NaN));
    fireEvent(surface, 'responderMove', touch(410));
    fireEvent(surface, 'responderRelease');
    fireEvent(surface, 'responderTerminate');
    expect(view.queryByTestId('p-plot-dot', drawn)).toBeNull();
    fireEvent(surface, 'responderGrant', touch(-10));
    fireEvent(surface, 'responderTerminate');
    expect(onActiveIndexChange.mock.calls).toEqual([[1], [3], [null], [0], [null]]);
  });

  it('exposes one adjustable reading, pairing formatted value with time', () => {
    const view = mount({ accessibilityLabel: 'Closing prices' });
    const surface = view.getByTestId('p-plot-surface');
    expect(surface.props.accessibilityRole).toBe('adjustable');
    expect(surface.props.accessibilityLabel).toBe('Closing prices');
    expect(surface.props['aria-valuetext']).toBe('11 · 12:00');
    fireEvent(surface, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(surface.props['aria-valuetext']).toBe('8 · 11:00');
    fireEvent(surface, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(surface.props['aria-valuenow']).toBe(3);
    fireEvent(surface, 'accessibilityEscape');
    expect(view.queryByTestId('p-plot-value', drawn)).toBeNull();
  });

  it('hands off a controlled index and clears it before requesting another period', () => {
    const report = jest.fn();
    const view = mount({
      range: 'day',
      ranges: [
        { id: 'day', label: 'Day' },
        { id: 'week', label: 'Week' },
      ],
      activeIndex: 0,
      onActiveIndexChange: report,
      onRangeChange: report,
    });
    fireEvent(view.getByTestId('p-plot-surface'), 'responderGrant', touch(300));
    expect(view.getByTestId('p-plot-dot', drawn).props.cx).toBe(0);
    fireEvent.press(view.getByTestId('p-range-week'));
    expect(report.mock.calls).toEqual([[3], [null], ['week']]);
  });

  it('forgets stale internal selections on a new period or shorter history', () => {
    const view = mount({ range: 'day' });
    fireEvent(view.getByTestId('p-plot-surface'), 'responderGrant', touch(100));
    view.rerender(chart({ range: 'week' }));
    expect(view.queryByTestId('p-plot-value', drawn)).toBeNull();
    fireEvent(view.getByTestId('p-plot-surface'), 'responderGrant', touch(200));
    view.rerender(chart({ range: 'week', points: prices.slice(0, 1) }));
    view.rerender(chart({ range: 'week' }));
    expect(view.queryByTestId('p-plot-value', drawn)).toBeNull();
  });

  it('reserves the plot during the first load, keeps data on refresh and distinguishes empty', () => {
    const view = render(chart({ loading: true, points: [] }));
    expect(view.getByTestId('p-loading')).toBeTruthy();
    expect(view.queryByTestId('p-empty')).toBeNull();
    view.rerender(chart({ loading: true, height: 110 }));
    expect(view.queryByTestId('p-loading')).toBeNull();
    expect(resolvedStyle(view.getByTestId('p-plot').props.style).height).toBe(134);
    view.rerender(chart({ points: [] }));
    expect(view.getByText('No price history available')).toBeTruthy();
    view.rerender(chart({ points: [], emptyLabel: 'No quotes today' }));
    expect(view.getByText('No quotes today')).toBeTruthy();
    expect(view.queryByTestId('p-plot-surface')).toBeNull();
  });

  it('renders one volume path for long histories and a centred dot for a lone price', () => {
    const points = Array.from({ length: 720 }, (_, i) => ({
      value: 2 + i,
      label: String(i),
      volume: i,
    }));
    const view = mount({ points, activeIndex: 0 });
    expect(view.getByTestId('p-plot-volume', drawn).props.d.match(/M/g)).toHaveLength(719);
    expect(view.getByTestId('p-plot-dot', drawn).props.cy).toBeCloseTo(168 * 0.78);
    view.rerender(chart({ points: prices.slice(0, 1), activeIndex: 0 }));
    expect(view.queryByTestId('p-plot-volume', drawn)).toBeNull();
    expect(view.queryByTestId('p-plot-line', drawn)).toBeNull();
    expect(view.getByTestId('p-plot-dot', drawn).props.cx).toBe(150);
  });

  it('continues a morph on an equal rerender and snaps when reduce motion turns on', () => {
    const priorFrame = global.requestAnimationFrame;
    const priorCancel = global.cancelAnimationFrame;
    const frames: FrameRequestCallback[] = [];
    global.requestAnimationFrame = (callback) => frames.push(callback);
    const cancel = jest.fn();
    global.cancelAnimationFrame = cancel;
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    const reduced = jest.mocked(usePrefersReducedMotion);
    reduced.mockReturnValue(false);
    try {
      const view = mount({ activeIndex: 1 });
      expect(view.UNSAFE_getByType(Rect).props.width).toBe(300);
      now.mockReturnValue(96);
      act(() => frames[0]?.(96));
      const groups = view.UNSAFE_getAllByType(G);
      const remaining = groups[1]?.props.transform?.[4];
      expect(remaining).toBeGreaterThan(0);
      expect(remaining).toBeLessThan(300);
      expect(groups[0]?.props.transform).toEqual([1, 0, 0, 1, -remaining, 0]);
      expect(groups[1]?.props.transform).toEqual([1, 0, 0, 1, remaining, 0]);
      for (const group of groups) expect(group.props).not.toHaveProperty('translateX');
      expect(view.UNSAFE_getByType(Rect).props.width).toBe(300);
      now.mockReturnValue(650);
      act(() => frames[1]?.(650));
      expect(view.UNSAFE_queryByType(ClipPath)).toBeNull();
      const settled = view.UNSAFE_getAllByType(G);
      expect(settled[0]?.props.clipPath).toBeUndefined();
      for (const group of settled) expect(group.props.transform).toBeUndefined();
      const before = view.getByTestId('p-plot-dot', drawn).props.cy;
      const points = [
        { label: 'a', value: 3 },
        { label: 'b', value: 1 },
      ];
      view.rerender(chart({ points, activeIndex: 1 }));
      now.mockReturnValue(730);
      act(() => frames[2]?.(730));
      const mid = view.getByTestId('p-plot-dot', drawn).props.cy;
      expect(mid).toBeGreaterThan(before);
      expect(mid).toBeLessThan(168 * 0.94);
      view.rerender(chart({ points: points.slice(), activeIndex: 1 }));
      expect(view.getByTestId('p-plot-dot', drawn).props.cy).toBe(mid);
      reduced.mockReturnValue(true);
      view.rerender(chart({ points, activeIndex: 1 }));
      expect(view.getByTestId('p-plot-dot', drawn).props.cy).toBeCloseTo(168 * 0.94);
      expect(cancel).toHaveBeenCalledWith(4);
      view.unmount();
    } finally {
      reduced.mockReturnValue(true);
      global.requestAnimationFrame = priorFrame;
      global.cancelAnimationFrame = priorCancel;
      now.mockRestore();
    }
  });
});
