import type { ReactNode } from 'react';
import { Dimensions, Platform, Text } from 'react-native';
import { SafeAreaFrameContext } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import { VideoFullscreen } from '../video-controls/VideoFullscreen';
import type { VideoOrientation } from '../video-controls/video-orientation';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaFrameContext: require('react').createContext(null),
  SafeAreaView: require('react-native').View,
}));

jest.mock('../dialog/Dialog', () => {
  const { View } = require('react-native') as typeof import('react-native');
  return {
    Dialog: ({ children, onClose }: { children: ReactNode; onClose: () => void }) => (
      <View testID="dialog" onAccessibilityEscape={onClose}>
        {children}
      </View>
    ),
  };
});

function driver(lock = 3) {
  return {
    OrientationLock: { LANDSCAPE: 5, OTHER: 8, UNKNOWN: 9 },
    getOrientationLockAsync: jest.fn(async () => lock),
    lockAsync: jest.fn(async (_value: number) => {}),
  } satisfies VideoOrientation;
}

function picture(
  orientation: VideoOrientation,
  ratio?: number,
  onClose = jest.fn(),
  open?: boolean,
) {
  return (
    <VideoFullscreen open={open} orientation={orientation} aspectRatio={ratio} onClose={onClose}>
      <Text>Film</Text>
    </VideoFullscreen>
  );
}

async function settle() {
  await act(async () => {});
}

beforeEach(() => {
  Platform.OS = 'android';
});

it('waits for real dimensions and restores the previous lock for portrait or exit', async () => {
  const device = driver();
  const close = jest.fn();
  const ui = render(picture(device));
  expect(ui.getByText('Film')).toBeTruthy();
  for (const ratio of [Number.NaN, Infinity, -1, 0, 9 / 16, 1]) ui.rerender(picture(device, ratio));
  await settle();
  expect(device.getOrientationLockAsync).not.toHaveBeenCalled();
  ui.rerender(picture(device, 16 / 9, close));
  await settle();
  ui.rerender(picture(device, 4 / 3, close));
  await settle();
  expect(device.lockAsync.mock.calls).toEqual([[5]]);
  ui.rerender(picture(device, 9 / 16, close));
  await settle();
  expect(device.lockAsync.mock.calls).toEqual([[5], [3]]);
  ui.rerender(picture(device, 16 / 9, close));
  await settle();
  fireEvent(ui.getByTestId('dialog'), 'accessibilityEscape');
  expect(close).toHaveBeenCalledTimes(1);
  ui.unmount();
  await settle();
  expect(device.lockAsync.mock.calls).toEqual([[5], [3], [5], [3]]);
});

it.each([5, 8, 9])('leaves a landscape or unsupported lock %i unchanged', async (lock) => {
  const device = driver(lock);
  const ui = render(picture(device, 1.5));
  await settle();
  ui.unmount();
  await settle();
  expect(device.lockAsync).not.toHaveBeenCalled();
});

it('never locks a picture after a late response to a dismissed presentation', async () => {
  const device = driver();
  let resolve!: (v: number) => void;
  device.getOrientationLockAsync.mockImplementation(
    () =>
      new Promise<number>((r) => {
        resolve = r;
      }),
  );
  const ui = render(picture(device, 2));
  await settle();
  ui.unmount();
  resolve(3);
  await settle();
  expect(device.lockAsync).not.toHaveBeenCalled();
});

it('restores only after the final overlapping presentation and a pending lock finish', async () => {
  const device = driver(0);
  let done!: () => void;
  device.lockAsync.mockImplementationOnce(
    () =>
      new Promise<void>((r) => {
        done = r;
      }),
  );
  const first = render(picture(device, 2));
  await settle();
  const second = render(picture(device, 2));
  first.unmount();
  done();
  await settle();
  expect(device.lockAsync.mock.calls).toEqual([[5]]);
  second.unmount();
  await settle();
  expect(device.lockAsync.mock.calls).toEqual([[5], [0]]);
});

it('keeps playback available when the device refuses rotation', async () => {
  const device = driver();
  device.lockAsync.mockRejectedValueOnce(new Error('Multi-window'));
  const ui = render(picture(device, 2));
  await settle();
  expect(ui.getByText('Film')).toBeTruthy();
  ui.unmount();
  await settle();
  expect(device.lockAsync.mock.calls).toEqual([[5]]);
});

describe('controlled presentation', () => {
  function viewport() {
    const original = Dimensions.get('window');
    const portrait = { ...original, width: 360, height: 800 };
    const landscape = { ...original, width: 800, height: 360 };
    const size = jest.spyOn(Dimensions, 'get').mockReturnValue(portrait);
    const changes = jest.spyOn(Dimensions, 'addEventListener');
    function rotate(window: typeof original) {
      act(() => {
        size.mockReturnValue(window);
        // An open player samples once. A closing player observes the window.
        changes.mock.calls[changes.mock.calls.length - 1]?.[1]({ window, screen: window });
      });
    }
    return { rotate, portrait, landscape, changes };
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('moves one picture inline in the render that restores the portrait window', async () => {
    const device = driver();
    const { rotate, portrait, landscape, changes } = viewport();
    const show = (open: boolean) => picture(device, 2, jest.fn(), open);
    const ui = render(show(false));
    await settle();
    expect(ui.queryByTestId('dialog')).toBeNull();
    expect(device.getOrientationLockAsync).not.toHaveBeenCalled();
    ui.rerender(show(true));
    await settle();
    rotate(landscape);
    ui.rerender(show(false));
    await settle();
    expect(device.lockAsync.mock.calls).toEqual([[5], [3]]);
    expect(ui.getAllByText('Film')).toHaveLength(1);
    expect(ui.getByTestId('dialog')).toBeTruthy();
    expect(changes).toHaveBeenCalledWith('change', expect.any(Function));
    rotate(portrait);
    expect(ui.queryByTestId('dialog')).toBeNull();
    expect(ui.getAllByText('Film')).toHaveLength(1);
    ui.unmount();
  });

  it('covers the previous cutout until the safe area also returns to portrait', async () => {
    const device = driver();
    const { rotate, portrait, landscape } = viewport();
    const show = (open: boolean, frame: typeof portrait) => (
      <SafeAreaFrameContext.Provider value={{ ...frame, x: 0, y: 0 }}>
        {picture(device, 2, jest.fn(), open)}
      </SafeAreaFrameContext.Provider>
    );
    const ui = render(show(true, portrait));
    await settle();
    rotate(landscape);
    ui.rerender(show(false, landscape));
    await settle();
    rotate(portrait);
    expect(ui.getByTestId('dialog')).toBeTruthy();
    ui.rerender(show(false, portrait));
    expect(ui.queryByTestId('dialog')).toBeNull();
    ui.unmount();
  });

  it('cancels a pending return on reopen and releases the picture when rotation is declined', async () => {
    const { landscape, rotate } = viewport();
    const device = driver();
    const show = (open: boolean) => picture(device, 2, jest.fn(), open);
    const ui = render(show(true));
    await settle();
    rotate(landscape);
    ui.rerender(show(false));
    await settle();
    ui.rerender(show(true));
    await settle();
    act(() => jest.advanceTimersByTime(2000));
    expect(ui.getByTestId('dialog')).toBeTruthy();
    ui.rerender(show(false));
    expect(ui.getByTestId('dialog')).toBeTruthy();
    act(() => jest.advanceTimersByTime(2000));
    await settle();
    expect(ui.queryByTestId('dialog')).toBeNull();
    expect(ui.getByText('Film')).toBeTruthy();
    ui.unmount();
  });

  it('returns immediately if the window started in landscape', async () => {
    const { rotate, landscape } = viewport();
    rotate(landscape);
    const device = driver();
    const ui = render(picture(device, 2));
    await settle();
    ui.rerender(picture(device, 2, jest.fn(), false));
    await settle();
    expect(ui.queryByTestId('dialog')).toBeNull();
    expect(ui.getByText('Film')).toBeTruthy();
    ui.unmount();
  });
});
