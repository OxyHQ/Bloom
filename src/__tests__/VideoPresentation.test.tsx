import type { ReactElement } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { VideoControls } from '../video-controls';
import type { SleepTimer } from '../video-controls/VideoOptions';

jest.mock('../video-controls/VideoOptions', () => {
  const { Pressable, Text } = require('react-native') as typeof import('react-native');
  return {
    VideoChapters: () => null,
    VideoOptions: ({
      sleep,
      setSleep,
    }: {
      sleep: SleepTimer;
      setSleep: (v: SleepTimer) => void;
    }) => (
      <>
        <Text>{`Timer ${sleep}`}</Text>
        <Pressable onPress={() => setSleep(15)} accessibilityLabel="15 min" />
        <Pressable onPress={() => setSleep('end')} accessibilityLabel="At the end" />
      </>
    ),
  };
});

function Stage({ children }: { children: ReactElement }) {
  return <View testID="large">{children}</View>;
}

function setup() {
  const next = jest.fn();
  const play = jest.fn();
  function player(large: boolean, ended = false) {
    return (
      <VideoControls
        playing={!ended}
        muted={false}
        duration={300}
        currentTime={ended ? 300 : 54}
        onPlayingChange={play}
        onSeek={jest.fn()}
        onMutedChange={jest.fn()}
        fullscreen={large}
        renderSurface={(overlay) =>
          large ? <Stage>{overlay}</Stage> : <View testID="small">{overlay}</View>
        }
        ended={ended}
        autoplay
        suggestions={[{ id: 'next', title: 'Next title' }]}
        onSuggestionPress={next}
      />
    );
  }
  const ui = render(player(false), { wrapper: BloomThemeProvider });
  return {
    ui,
    next,
    play,
    show: (large: boolean, ended = false) => ui.rerender(player(large, ended)),
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  Platform.OS = 'android';
  Object.assign(AccessibilityInfo, { isScreenReaderEnabled: jest.fn().mockResolvedValue(true) });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('keeps the original deadline and pauses once when switching surfaces', () => {
  const { ui, show, play } = setup();
  fireEvent.press(ui.getByLabelText('15 min'));
  act(() => jest.advanceTimersByTime(7 * 60000));
  show(true);
  expect(ui.getByTestId('large')).toBeTruthy();
  expect(ui.queryByTestId('small')).toBeNull();
  expect(ui.getByLabelText('Seek')).toBeTruthy();
  act(() => jest.advanceTimersByTime(8 * 60000 - 1));
  show(false, true);
  expect(ui.getByText('Timer 15')).toBeTruthy();
  expect(play).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(play).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledWith(false);
  expect(ui.getByText('Timer off')).toBeTruthy();
  ui.unmount();
  act(() => jest.advanceTimersByTime(15 * 60000));
  expect(play).toHaveBeenCalledTimes(1);
});

it('keeps stop-at-end across fullscreen, including an exit on the end screen', () => {
  const { ui, show, next } = setup();
  fireEvent.press(ui.getByLabelText('At the end'));
  show(true);
  expect(ui.getByText('Timer end')).toBeTruthy();
  show(true, true);
  show(false, true);
  act(() => jest.advanceTimersByTime(6000));
  expect(next).not.toHaveBeenCalled();
  expect(ui.getByText('Next title')).toBeTruthy();
});

it('keeps the remaining countdown and a cancellation while changing surfaces', () => {
  const { ui, show, next } = setup();
  show(false, true);
  act(() => jest.advanceTimersByTime(3500));
  show(true, true);
  act(() => jest.advanceTimersByTime(1500));
  expect(next).toHaveBeenCalledTimes(1);
  show(false);
  show(true, true);
  fireEvent.press(ui.getByText('Cancel'));
  show(false, true);
  act(() => jest.advanceTimersByTime(5500));
  expect(next).toHaveBeenCalledTimes(1);
});
