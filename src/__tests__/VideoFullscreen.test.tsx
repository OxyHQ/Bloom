import type { ReactNode } from 'react';
import { Platform, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { VideoFullscreen } from '../video-controls/VideoFullscreen';
import type { VideoOrientation } from '../video-controls/video-orientation';

jest.mock('react-native-safe-area-context', () => ({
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

function picture(orientation: VideoOrientation, ratio?: number, onClose = jest.fn()) {
  return (
    <VideoFullscreen orientation={orientation} aspectRatio={ratio} onClose={onClose}>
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
