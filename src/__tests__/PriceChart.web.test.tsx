import { fireEvent, render } from '@testing-library/react-native';
import { PriceChart } from '../chart-cards/price';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resolvedStyle } from './support/rendered-style';

jest.mock('react-native', () => {
  const native = jest.requireActual('react-native');
  return { ...native, Platform: { ...native.Platform, OS: 'web' } };
});

function setup() {
  const change = jest.fn();
  const points = Array.from({ length: 30 }, (_, i) => ({ label: String(i), value: i * 2 }));
  const tree = render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      <PriceChart points={points} testID="p" onActiveIndexChange={change} />
    </BloomThemeProvider>,
  );
  fireEvent(tree.getByTestId('p-plot'), 'layout', {
    nativeEvent: { layout: { width: 290, height: 192, x: 0, y: 0 } },
  });
  const surface = tree.getByTestId('p-plot-surface');
  const pointer = (event: string, offsetX: number, pointerType = 'touch', id = 1) => {
    fireEvent(surface, event, {
      nativeEvent: { pointerId: id, pointerType, offsetX, offsetY: 70, isPrimary: id === 1 },
    });
  };
  const key = (key: string) => {
    const preventDefault = jest.fn();
    fireEvent(surface, 'keyDown', {
      nativeEvent: { key },
      preventDefault,
      stopPropagation: jest.fn(),
    });
    return preventDefault.mock.calls.length;
  };
  return { ...tree, surface, change, pointer, key };
}

describe('PriceChart web scrubber', () => {
  it('reads a stationary finger, ignores other touches, and clears on lift or vertical pan cancellation', () => {
    const { surface, change, pointer } = setup();
    expect(resolvedStyle(surface.props.style).touchAction).toBe('pan-y');
    pointer('pointerMove', 12);
    expect(change).not.toHaveBeenCalled();
    pointer('pointerDown', 10);
    expect(change.mock.calls).toEqual([[1]]);
    pointer('pointerDown', 200, 'touch', 2);
    pointer('pointerMove', 160, 'touch', 2);
    pointer('pointerUp', 160, 'touch', 2);
    pointer('pointerLeave', 160, 'touch', 2);
    pointer('pointerMove', 100);
    pointer('pointerUp', 100);
    pointer('pointerLeave', 100);
    pointer('pointerDown', 260);
    pointer('pointerCancel', 260);
    pointer('pointerMove', 15);
    expect(change.mock.calls).toEqual([[1], [10], [null], [26], [null]]);
  });

  it('keeps the mouse reading after release, avoiding duplicate callbacks within a sample', () => {
    const { change, pointer } = setup();
    pointer('pointerMove', 180, 'mouse');
    pointer('pointerDown', 181, 'mouse');
    pointer('pointerUp', 182, 'mouse');
    pointer('pointerMove', 183, 'mouse');
    expect(change.mock.calls).toEqual([[18]]);
    pointer('pointerLeave', 300, 'mouse');
    expect(change.mock.calls).toEqual([[18], [null]]);
  });

  it('uses one keyboard stop, returns to the latest quote on Escape or blur and lets Tab pass through', () => {
    const { key, change, surface } = setup();
    expect(surface.props.tabIndex).toBe(0);
    expect(key('Tab')).toBe(0);
    expect(key('ArrowLeft')).toBe(1);
    key('ArrowDown');
    key('PageDown');
    expect(surface.props['aria-valuetext']).toBe('50 · 25');
    key('PageUp');
    key('ArrowRight');
    key('ArrowUp');
    key('Home');
    key('ArrowLeft');
    key('End');
    key('Escape');
    key('Home');
    fireEvent(surface, 'blur');
    expect(change.mock.calls).toEqual([
      [29],
      [28],
      [25],
      [28],
      [29],
      [0],
      [29],
      [null],
      [0],
      [null],
    ]);
    expect(surface.props['aria-valuenow']).toBe(29);
  });

  it('contains the label during initial measurement and keeps both edges within the plot', () => {
    const { key, getByTestId } = setup();
    key('Home');
    const value = getByTestId('p-plot-value', { includeHiddenElements: true });
    let container = value.parent;
    while (container && typeof container.type !== 'string') container = container.parent;
    expect(resolvedStyle(container?.props.style).overflow).toBe('hidden');
    fireEvent(value, 'layout', { nativeEvent: { layout: { width: 100, height: 18 } } });
    expect(resolvedStyle(value.props.style).transform).toEqual([{ translateX: -95 }]);
    key('End');
    expect(resolvedStyle(value.props.style).transform).toEqual([{ translateX: 95 }]);
  });
});
