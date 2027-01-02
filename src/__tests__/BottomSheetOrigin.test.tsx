import { act, render, renderHook } from '@testing-library/react-native';
import { type ComponentRef, createRef } from 'react';
import { Dimensions, Text, type View } from 'react-native';
import BottomSheet, { captureSheetOrigin, type BottomSheetRef } from '../bottom-sheet';
import { sheetOutline, visibleOrigin } from '../bottom-sheet/origin-geometry';
import { useSheetOrigin } from '../bottom-sheet/SheetOrigin';
import { measureWindow } from '../layout/measure-window';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

const chip = { x: 48, y: 18, width: 166, height: 36 };
const panel = { x: 84, y: 254, width: 600, height: 200 };

function trigger(read = () => chip) {
  const measureInWindow = jest.fn((done: (x: number, y: number, w: number, h: number) => void) => {
    const { x, y, width, height } = read();
    done(x, y, width, height);
  });
  return {
    measureInWindow,
    ref: { current: { measureInWindow } as unknown as ComponentRef<typeof View> | null },
  };
}

describe('BottomSheet presentation from a control', () => {
  it.each([true, false])('uses one contour for both directions (detached %s)', (detached) => {
    expect(sheetOutline(chip, panel, -0.1, 24, detached)).toMatchObject({
      ...chip,
      topRadius: 18,
      bottomRadius: 18,
    });
    expect(sheetOutline(chip, panel, 1.01, 24, detached)).toMatchObject({
      ...panel,
      scale: 1,
      topRadius: 24,
      bottomRadius: detached ? 24 : 0,
    });
    for (let n = 0; n <= 20; n++) {
      const t = n / 20;
      const box = sheetOutline(chip, panel, t, 24, detached);
      for (const key of ['x', 'y', 'height', 'width'] as const) {
        expect(box[key]).toBeCloseTo(chip[key] * (1 - t) + panel[key] * t);
      }
      expect(box.scale * panel.height + 1e-6).toBeGreaterThanOrEqual(box.height);
      expect(box.scale * panel.width + 1e-6).toBeGreaterThanOrEqual(box.width);
    }
  });

  it('rejects stale, offscreen and degenerate boxes', async () => {
    expect(visibleOrigin(null, 320, 600)).toBe(false);
    expect(visibleOrigin({ ...chip, x: 320 }, 320, 600)).toBe(false);
    expect(visibleOrigin({ ...chip, y: -46 }, 320, 600)).toBe(false);
    expect(visibleOrigin(chip, 320, 600)).toBe(true);
    expect(await measureWindow(null)).toBeNull();
    expect(await measureWindow(trigger(() => ({ ...chip, width: 0 })).ref.current)).toBeNull();
    expect(await measureWindow(trigger(() => ({ ...chip, y: NaN })).ref.current)).toBeNull();
  });

  it('preserves the button as pressed through lazy loading and closes to its live size', async () => {
    const { width, height } = Dimensions.get('window');
    let button = chip;
    const node = trigger(() => button);
    const origin = captureSheetOrigin(node.ref);
    const narrow = { ...chip, width: 48 };
    button = narrow;
    const { result, rerender } = renderHook(
      ({ open }: { open: boolean }) => useSheetOrigin(origin, true, open, false, width, height),
      { initialProps: { open: true } },
    );
    await act(async () => {});
    expect(result.current).toEqual(chip);
    expect(node.measureInWindow).toHaveBeenCalledTimes(1);
    jest.useFakeTimers();
    try {
      rerender({ open: false });
      const settled = { ...narrow, x: 106 };
      await act(async () => {
        jest.advanceTimersByTime(16);
        button = settled;
        jest.advanceTimersByTime(16);
      });
      expect(result.current).toEqual(settled);
      expect(node.measureInWindow).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
    node.ref.current = null;
    expect(origin.current).toBeNull();
  });

  it('uses an unanchored sheet with reduced motion and ignores a late measurement after dismissal', async () => {
    const node = trigger();
    const window = Dimensions.get('window');
    const { result, rerender } = renderHook(
      ({ on, reduce }: { on: boolean; reduce: boolean }) =>
        useSheetOrigin(node.ref, on, on, reduce, window.width, window.height),
      { initialProps: { on: true, reduce: true } },
    );
    expect(result.current).toBeNull();
    expect(node.measureInWindow).not.toHaveBeenCalled();
    rerender({ on: true, reduce: false });
    rerender({ on: false, reduce: false });
    await act(async () => {});
    expect(result.current).toBeNull();
    expect(node.measureInWindow).toHaveBeenCalledTimes(1);
  });

  it('presents and dismisses the same surface for a measured and a missing trigger', async () => {
    const node = trigger();
    const ref = createRef<BottomSheetRef>();
    const onDismiss = jest.fn();
    const tree = render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <BottomSheet origin={node.ref} ref={ref} onDismiss={onDismiss}>
          <Text>Draft</Text>
        </BottomSheet>
      </BloomThemeProvider>,
    );
    for (const host of [node.ref.current, null]) {
      node.ref.current = host;
      await act(async () => {
        ref.current?.present();
      });
      expect(tree.getByText('Draft')).toBeTruthy();
      await act(async () => {
        ref.current?.dismiss();
      });
      expect(tree.queryByText('Draft')).toBeNull();
    }
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
