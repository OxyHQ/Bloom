import { SurfaceLevelProvider, useSurfaceFill } from '../styles/surface-levels';
import { useTheme } from '../theme/use-theme';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import type { ReactElement } from 'react';
function mount(element: ReactElement) {
  return render(element, { wrapper: BloomThemeProvider });
}
import { fireEvent, render, act } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import { VideoControls, type VideoControlsProps } from '../video-controls';
import { BloomImage } from '../image';
import * as pointer from '../styles/pointer';
import {
  barSegments,
  placeChapters,
  chapterIndexAt,
  skipRangeAt,
  skipTarget,
  qualityBadge,
} from '../video-controls/video-model';

const base: VideoControlsProps = {
  playing: false,
  muted: false,
  duration: 90,
  currentTime: 10,
  onPlayingChange: jest.fn(),
  onSeek: jest.fn(),
  onMutedChange: jest.fn(),
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  Platform.OS = 'ios';
  Object.assign(AccessibilityInfo, { isScreenReaderEnabled: jest.fn().mockResolvedValue(false) });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('sorts, clamps and segments chapters, without mutating incoming media', () => {
  const chapters = Object.freeze([
    { start: 120, title: 'Outside' },
    { start: 60, title: 'Second' },
    { start: 12, title: 'First' },
    { start: 60, title: 'Duplicate' },
    { start: Number.NaN, title: 'Invalid' },
  ]);
  const placed = placeChapters(chapters, 90);
  expect(placed).toEqual([
    { start: 0, end: 60, title: 'First' },
    { start: 60, end: 90, title: 'Second' },
  ]);
  expect(chapterIndexAt(placed, 59.9)).toBe(0);
  expect(chapterIndexAt(placed, 60)).toBe(1);
  expect(barSegments(placed, 30, 75, 90)).toMatchObject([
    { share: 2 / 3, played: 0.5, buffered: 1 },
    { share: 1 / 3, played: 0, buffered: 0.5 },
  ]);
  expect(barSegments([], Number.NaN, Infinity, 0)).toEqual([
    { start: 0, end: 0, title: '', share: 1, played: 0, buffered: 0 },
  ]);
  expect([0, 480, 720, 1080, 2160, Infinity].map(qualityBadge)).toEqual([
    null,
    null,
    'HD',
    'HD',
    '4K',
    null,
  ]);
});

it('skips only a currently active finite range and clamps the target', () => {
  const intro = { start: 5, end: 120, label: 'Skip intro' };
  const invalid = { start: 3, end: Infinity, label: 'Broken' };
  expect(skipRangeAt([invalid, intro], 3, 90)).toBeNull();
  expect(skipRangeAt([invalid, intro], 5, 90)).toBe(intro);
  expect(skipRangeAt([intro], 120, 240)).toBeNull();
  expect(skipTarget(intro, 90)).toBe(90);
  const ui = mount(<VideoControls {...base} skipRanges={[intro]} />);
  fireEvent.press(ui.getByLabelText('Skip intro'));
  expect(base.onSeek).toHaveBeenCalledWith(90);
});

it('exposes actions and assistive seeking only while the decoder supports them', () => {
  const fullscreen = jest.fn();
  const ui = mount(
    <VideoControls {...base} onFullscreenChange={fullscreen} labels={{ fullscreen: 'Ampliar' }} />,
  );
  fireEvent.press(ui.getByLabelText('Play'));
  fireEvent.press(ui.getByLabelText('Mute'));
  fireEvent.press(ui.getByLabelText('Ampliar'));
  expect(base.onPlayingChange).toHaveBeenCalledWith(true);
  expect(base.onMutedChange).toHaveBeenCalledWith(true);
  expect(fullscreen).toHaveBeenCalledWith(true);
  fireEvent(ui.getByLabelText('Seek'), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  });
  expect(base.onSeek).toHaveBeenCalledWith(20);
  ui.rerender(<VideoControls {...base} currentTime={NaN} duration={Infinity} />);
  expect(ui.queryByLabelText('Ampliar')).toBeNull();
  expect(ui.queryByLabelText('Full screen')).toBeNull();
  fireEvent(ui.getByLabelText('Seek'), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  });
  expect(base.onSeek).toHaveBeenCalledTimes(1);
});

function touchPlayer(changes: Partial<VideoControlsProps> = {}) {
  const player = (props: Partial<VideoControlsProps>) => (
    <VideoControls {...base} testID="player" {...props} />
  );
  const ui = mount(player(changes));
  fireEvent(ui.getByTestId('player'), 'layout', {
    nativeEvent: { layout: { width: 360, height: 240 } },
  });
  const tap = (x: number, timeStamp = Date.now()) =>
    fireEvent.press(ui.getByTestId('player-picture'), { nativeEvent: { locationX: x }, timeStamp });
  return { ui, tap, update: (props: Partial<VideoControlsProps>) => ui.rerender(player(props)) };
}

it.each([
  { touch: false, width: 236 },
  { touch: true, width: 282 },
])('reserves the hour digits before showing a clock at width $width', ({ touch, width }) => {
  jest.spyOn(pointer, 'useTouchInput').mockReturnValue(touch);
  const { ui, update } = touchPlayer({ onFullscreenChange: jest.fn() });
  const resize = (width: number) =>
    fireEvent(ui.getByTestId('player'), 'layout', {
      nativeEvent: { layout: { width, height: 160 } },
    });
  resize(width);
  expect(ui.getByText('0:10')).toBeTruthy();
  update({ currentTime: 6923, duration: 7662, onFullscreenChange: jest.fn() });
  expect(ui.queryByText('1:55:23')).toBeNull();
  expect(ui.getByLabelText('Full screen')).toBeTruthy();
  expect(ui.getByLabelText('Seek').props['aria-valuetext']).toContain('1:55:23');
  resize(320);
  expect(ui.getByText('1:55:23')).toBeTruthy();
});

it('lets a touch clear a paused frame without playing and keeps the controls up when shown again', () => {
  const { ui, tap } = touchPlayer();
  tap(180);
  expect(ui.queryByLabelText('Play')).toBeNull();
  tap(180);
  act(() => jest.advanceTimersByTime(4000));
  expect(ui.getByLabelText('Play')).toBeTruthy();
  tap(20);
  expect(ui.getByLabelText('Play')).toBeTruthy();
  act(() => jest.advanceTimersByTime(301));
  expect(ui.queryByLabelText('Play')).toBeNull();
  expect(base.onPlayingChange).not.toHaveBeenCalled();
  expect(base.onSeek).not.toHaveBeenCalled();
});

it('keeps quick taps on one side and rejects a late second tap even when the JS timer is delayed', () => {
  const { tap, ui } = touchPlayer({ playing: true });
  tap(320, 100);
  tap(320, 460);
  expect(base.onSeek).not.toHaveBeenCalled();
  tap(20, 490);
  tap(20, 610);
  expect(jest.mocked(base.onSeek).mock.calls).toEqual([[0]]);
  act(() => jest.advanceTimersByTime(301));
  expect(ui.getByLabelText('Pause')).toBeTruthy();
});

it('discards an unfinished tap when handing the picture off to the dock or fullscreen', () => {
  const dock = jest.fn();
  const { ui, tap, update } = touchPlayer({ playing: true });
  tap(320);
  update({ playing: true, fullscreen: true });
  tap(320);
  expect(base.onSeek).not.toHaveBeenCalled();
  update({ playing: true, onPicturePress: dock });
  tap(320);
  expect(dock).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(301));
  expect(ui.getByLabelText('Pause')).toBeTruthy();
  expect(base.onPlayingChange).not.toHaveBeenCalled();
});

it('keeps a playing toolbar available to a screen reader and presents the retry action alone on failure', async () => {
  jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(true);
  const { ui, tap } = touchPlayer({ playing: true });
  await act(async () => {
    await Promise.resolve();
  });
  tap(180);
  act(() => jest.advanceTimersByTime(3100));
  expect(ui.getByLabelText('Pause')).toBeTruthy();
  const retry = jest.fn();
  ui.rerender(<VideoControls {...base} failed onRetry={retry} />);
  expect(ui.queryByLabelText('Play')).toBeNull();
  fireEvent.press(ui.getByText('Retry'));
  expect(retry).toHaveBeenCalledTimes(1);
});

it('keeps cues and the skip action above the toolbar and clears inline header controls in both directions', () => {
  const renderPlayer = (fullscreen = false, ended = false) => (
    <VideoControls
      {...base}
      testID="picture"
      fullscreen={fullscreen}
      ended={ended}
      caption={<Text accessibilityLiveRegion="polite">A line of dialogue</Text>}
      skipRanges={[{ start: 0, end: 30, label: 'Skip intro' }]}
      suggestions={[{ id: '2', title: 'A longer next title' }]}
      onSuggestionPress={jest.fn()}
    />
  );
  const ui = mount(renderPlayer());
  function resize(width: number, height: number) {
    fireEvent(ui.getByTestId('picture'), 'layout', { nativeEvent: { layout: { width, height } } });
  }
  resize(320, 180);
  const overlay = () => StyleSheet.flatten(ui.getByTestId('picture-overlay').props.style);
  expect(overlay().paddingStart).toBeGreaterThanOrEqual(56);
  expect(overlay().bottom).toBeGreaterThan(76);
  fireEvent.press(ui.getByLabelText('Skip intro'));
  expect(base.onSeek).toHaveBeenCalledWith(30);
  resize(640, 300);
  expect(overlay().paddingStart).toBe(12);
  resize(320, 180);
  ui.rerender(renderPlayer(true));
  expect(overlay().paddingStart).toBe(12);
  ui.rerender(renderPlayer(false, true));
  expect(ui.queryByText('A line of dialogue')).toBeNull();
  expect(ui.queryByLabelText('Skip intro')).toBeNull();
  expect(ui.getByText('A longer next title')).toBeTruthy();
});

it('offers the next poster and ring only at the end and keeps the deadline through a resize', () => {
  const next = jest.fn();
  const suggestion = { id: '2', title: 'Finale', poster: 'https://example.invalid/cover.jpg' };
  const props = { autoplay: true, suggestions: [suggestion], onSuggestionPress: next };
  const { ui, update } = touchPlayer(props);
  const resize = (width: number, height: number) =>
    fireEvent(ui.getByTestId('player'), 'layout', { nativeEvent: { layout: { width, height } } });
  resize(740, 440);
  expect(ui.UNSAFE_queryByType(BloomImage)).toBeNull();
  update({ ...props, ended: true });
  expect(ui.UNSAFE_getByType(BloomImage).props.source).toEqual({ uri: suggestion.poster });
  const ring = () => ui.queryByTestId('player-countdown', { includeHiddenElements: true });
  expect(ring()?.props['aria-hidden']).toBe(true);
  expect(ui.getByLabelText('Play now · Finale')).toBeTruthy();
  act(() => jest.advanceTimersByTime(2900));
  resize(320, 180);
  expect(ui.UNSAFE_queryByType(BloomImage)).toBeNull();
  expect(ring()).toBeTruthy();
  act(() => jest.advanceTimersByTime(2101));
  expect(next.mock.calls).toEqual([[suggestion]]);
  expect(ring()).toBeNull();
});

it('reserves space for the end actions in a short dock, bringing seek back on replay', () => {
  const props = {
    ended: true,
    autoplay: true,
    suggestions: [{ id: 'next', title: 'Finale' }],
    onSuggestionPress: jest.fn(),
  };
  const { ui, update } = touchPlayer(props);
  fireEvent(ui.getByTestId('player'), 'layout', {
    nativeEvent: { layout: { width: 231, height: 130 } },
  });
  expect(ui.queryByLabelText('Seek')).toBeNull();
  expect(ui.getByLabelText('Play now · Finale')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Cancel'));
  expect(ui.getByLabelText('Finale')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Replay'));
  expect(base.onSeek).toHaveBeenCalledWith(0);
  update({ playing: true });
  expect(ui.getByLabelText('Seek')).toBeTruthy();
});

it('does not auto-advance after a manual choice or while an ended event lags playback', () => {
  const next = jest.fn();
  const suggestion = { id: 'first', title: 'Opening' };
  const props = { ended: true, autoplay: true, suggestions: [suggestion], onSuggestionPress: next };
  const { ui, update } = touchPlayer({ ...props, playing: true });
  act(() => jest.advanceTimersByTime(5100));
  expect(next).not.toHaveBeenCalled();
  update(props);
  act(() => jest.advanceTimersByTime(4400));
  fireEvent.press(ui.getByLabelText('Play now · Opening'));
  act(() => jest.advanceTimersByTime(1000));
  expect(next.mock.calls).toEqual([[suggestion]]);
});

it.each(['play', 'seek'])(
  'stops autoplay at once when choosing %s before the decoder responds',
  (choice) => {
    const next = jest.fn();
    const { ui } = touchPlayer({
      ended: true,
      currentTime: base.duration,
      autoplay: true,
      suggestions: [{ id: 'next', title: 'Finale' }],
      onSuggestionPress: next,
    });
    act(() => jest.advanceTimersByTime(4900));
    if (choice === 'play') fireEvent.press(ui.getByLabelText('Play'));
    else
      fireEvent(ui.getByLabelText('Seek'), 'accessibilityAction', {
        nativeEvent: { actionName: 'decrement' },
      });
    expect(base.onSeek).toHaveBeenCalledWith(choice === 'play' ? 0 : base.duration - 10);
    act(() => jest.advanceTimersByTime(1200));
    expect(next).not.toHaveBeenCalled();
  },
);

it('counts down once, supports cancellation and never advances after unmount', () => {
  const next = jest.fn();
  const suggestion = { id: '2', title: 'Next' };
  const end = (
    <VideoControls {...base} ended autoplay suggestions={[suggestion]} onSuggestionPress={next} />
  );
  const ui = mount(end);
  act(() => jest.advanceTimersByTime(4800));
  expect(next).not.toHaveBeenCalled();
  fireEvent.press(ui.getByText('Cancel'));
  act(() => jest.advanceTimersByTime(6000));
  expect(next).not.toHaveBeenCalled();
  ui.rerender(<VideoControls {...base} />);
  ui.rerender(end);
  act(() => jest.advanceTimersByTime(10000));
  expect(next).toHaveBeenCalledTimes(1);
  expect(next).toHaveBeenCalledWith(suggestion);
  ui.rerender(<VideoControls {...base} />);
  ui.rerender(end);
  ui.unmount();
  act(() => jest.advanceTimersByTime(6000));
  expect(next).toHaveBeenCalledTimes(1);
});

it('keeps a way out after a fullscreen error, even when the source cannot be retried', () => {
  const exit = jest.fn();
  const retry = jest.fn();
  const player = (fullscreen: boolean, onRetry?: () => void) => (
    <VideoControls
      {...base}
      failed
      fullscreen={fullscreen}
      onFullscreenChange={exit}
      onRetry={onRetry}
      labels={{ exitFullscreen: 'Salir' }}
    />
  );
  const ui = mount(player(true));
  fireEvent.press(ui.getByLabelText('Salir'));
  expect(exit).toHaveBeenCalledWith(false);
  expect(ui.queryByText('Retry')).toBeNull();
  ui.rerender(player(true, retry));
  fireEvent.press(ui.getByText('Retry'));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(exit).toHaveBeenCalledTimes(1);
  expect(ui.getByLabelText('Salir')).toBeTruthy();
  ui.rerender(player(false, retry));
  expect(ui.queryByLabelText('Salir')).toBeNull();
  expect(ui.queryByLabelText('Full screen')).toBeNull();
  expect(ui.getByText('Retry')).toBeTruthy();
});

function ControlBacking() {
  const fill = useSurfaceFill();
  const { colors } = useTheme();
  return (
    <Text testID="paint" accessibilityLabel={colors.background}>
      {fill}
    </Text>
  );
}

it('keeps controls on the same backing when the picture is moved into a tinted panel', () => {
  const renderPlayer = (fullscreen: boolean) => (
    <SurfaceLevelProvider level={1} fill={fullscreen ? '#601f62' : '#006063'}>
      <VideoControls {...base} fullscreen={fullscreen} actions={<ControlBacking />} />
    </SurfaceLevelProvider>
  );
  const ui = mount(renderPlayer(false));
  const paint = () => ui.getByTestId('paint').props;
  const inline = paint().children;
  expect(inline).toBe(paint().accessibilityLabel);
  ui.rerender(renderPlayer(true));
  expect(paint().children).toBe(inline);
});

it('the CC button restores the selected caption after switching it off in the menu', () => {
  const options = [
    { id: 'en', label: 'English' },
    { id: 'ca', label: 'Català' },
    { id: 'es', label: 'Español' },
  ];
  const onChange = jest.fn();
  const view = (selected: string | null, tracks = options) => (
    <VideoControls
      {...base}
      testID="player"
      labels={{ captions: 'CC' }}
      captions={{ options: tracks, selected, onChange }}
    />
  );
  const ui = mount(view('ca'));
  fireEvent(ui.getByTestId('player'), 'layout', {
    nativeEvent: { layout: { width: 960, height: 540 } },
  });
  ui.rerender(view(null, [...options].reverse()));
  fireEvent.press(ui.getByLabelText('CC'));
  expect(onChange).toHaveBeenLastCalledWith('ca');
  ui.rerender(view('es'));
  fireEvent.press(ui.getByLabelText('CC'));
  expect(onChange).toHaveBeenLastCalledWith(null);
  ui.rerender(view(null));
  fireEvent.press(ui.getByLabelText('CC'));
  expect(onChange).toHaveBeenLastCalledWith('es');
});
