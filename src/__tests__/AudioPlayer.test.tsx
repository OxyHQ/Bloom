import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import {
  type AudioPreviewStatus,
  createPlaybackSession,
  MiniPlayer,
  useAudioPreview,
} from '../audio-player';

describe('playback ownership', () => {
  it('keeps passive playback out of the foreground lock, even with late disposals', () => {
    const session = createPlaybackSession();
    const notify = jest.fn();
    const stopA = jest.fn();
    const stopB = jest.fn();
    const pause = jest.fn();
    const unsubscribe = session.subscribe(notify);
    const first = session.claimPreview({}, stopA);
    const second = session.claimPreview({}, stopB);
    expect(stopA).toHaveBeenCalledTimes(1);
    first?.();
    expect(notify).not.toHaveBeenCalled();
    expect(session.hasOther({})).toBe(false);
    const foreground = session.claim({}, pause);
    expect(stopB).toHaveBeenCalledTimes(1);
    second?.();
    expect(session.claimPreview({}, stopA)).toBeUndefined();
    expect(pause).not.toHaveBeenCalled();
    expect(session.hasOther({})).toBe(true);
    foreground();
    expect(notify).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('lets a foreground claim win even inside a preview interruption', () => {
    const session = createPlaybackSession();
    const pause = jest.fn();
    session.claimPreview({}, () => session.claim({}, pause));
    expect(session.claimPreview({}, jest.fn())).toBeUndefined();
    expect(session.hasOther({})).toBe(true);
    expect(pause).not.toHaveBeenCalled();
  });

  it('ignores passive previews and notifies only on ownership changes', () => {
    const session = createPlaybackSession();
    const owner = {};
    const notify = jest.fn();
    const unsubscribe = session.subscribe(notify);
    const pause = jest.fn();
    const stale = session.claim(owner, pause);
    expect(session.hasOther(owner)).toBe(false);
    expect(session.hasOther({})).toBe(true);
    const release = session.claim(owner, pause);
    stale();
    expect(session.hasOther({})).toBe(true);
    expect(pause).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
    release();
    release();
    expect(notify).toHaveBeenCalledTimes(2);
    unsubscribe();
    session.claim({}, pause)();
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('respects a new playback choice made while the previous player stops', () => {
    const session = createPlaybackSession();
    const last = {};
    const superseded = jest.fn();
    const release = session.claim({}, () => {
      release();
      session.claim(last, jest.fn());
    });
    session.claim({}, superseded)();
    expect(superseded).toHaveBeenCalledTimes(1);
    expect(session.hasOther({})).toBe(true);
    expect(session.hasOther(last)).toBe(false);
  });

  it('leaves the session available if a previous player fails to stop', () => {
    const session = createPlaybackSession();
    session.claim({}, () => {
      throw new Error('interrupted');
    });
    expect(() => session.claim({}, jest.fn())).toThrow('interrupted');
    expect(session.hasOther({})).toBe(false);
  });
});

function setup() {
  const session = createPlaybackSession();
  const onError = jest.fn();
  const start = jest.fn((_source: string, _update: (status: AudioPreviewStatus) => void) =>
    jest.fn(),
  );
  const view = renderHook(
    (source: string | undefined) => useAudioPreview(source, { start, session, onError }),
    { initialProps: 'first' as string | undefined },
  );
  const toggle = () => act(() => view.result.current.toggle());
  const send = (status: AudioPreviewStatus, index = 0) =>
    act(() => start.mock.calls[index]?.[1](status));
  const disposed = (index = 0) => start.mock.results[index]?.value;
  return { ...view, start, session, onError, toggle, send, disposed };
}

describe('short audio previews', () => {
  it('waits for a gesture, supports cancellation during load and ignores late status', () => {
    const { result, start, session, toggle, send, disposed, onError } = setup();
    expect(start).not.toHaveBeenCalled();
    toggle();
    expect(result.current.isLoading).toBe(true);
    toggle();
    expect(disposed()).toHaveBeenCalledTimes(1);
    expect(session.hasOther({})).toBe(false);
    toggle();
    send('playing', 1);
    send('ended');
    send({ error: 'late' });
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.isPlaying).toBe(true);
    toggle();
    expect(disposed(1)).toHaveBeenCalledTimes(1);
    expect(result.current.isPlaying).toBe(false);
  });

  it.each(['paused', 'ended'] as const)(
    'releases once when %s, then starts from scratch',
    (status) => {
      const { start, result, session, toggle, send, disposed, unmount } = setup();
      toggle();
      send('playing');
      send('loading');
      expect(result.current.isLoading).toBe(true);
      send(status);
      expect(result.current.isLoading).toBe(false);
      expect(session.hasOther({})).toBe(false);
      toggle();
      expect(start).toHaveBeenCalledTimes(2);
      unmount();
      expect(disposed()).toHaveBeenCalledTimes(1);
      expect(disposed(1)).toHaveBeenCalledTimes(1);
      expect(session.hasOther({})).toBe(false);
    },
  );

  it('drops the old clip on source changes and skips absent sources', () => {
    const { start, result, toggle, send, disposed, rerender } = setup();
    toggle();
    rerender(undefined);
    send('playing');
    toggle();
    expect(start).toHaveBeenCalledTimes(1);
    expect(result.current.isPlaying).toBe(false);
    expect(disposed()).toHaveBeenCalledTimes(1);
    rerender('second');
    toggle();
    expect(start.mock.calls[1]?.[0]).toBe('second');
  });

  it('yields to explicit video playback, including while loading', () => {
    const { session, result, toggle, send, disposed } = setup();
    const video = {};
    const pause = jest.fn();
    toggle();
    act(() => {
      session.claim(video, pause);
    });
    expect(disposed()).toHaveBeenCalledTimes(1);
    expect(session.hasOther(video)).toBe(false);
    send('playing');
    expect(result.current.isPlaying).toBe(false);
    toggle();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(session.hasOther(video)).toBe(true);
  });

  it('handles errors reported before or after start returns and allows retry', () => {
    const { start, session, result, toggle, send, disposed, onError } = setup();
    start.mockImplementationOnce(() => {
      throw new Error('start failed');
    });
    start.mockImplementationOnce((_url, update) => {
      update({ error: 'rejected' });
      return jest.fn();
    });
    toggle();
    toggle();
    expect(disposed(1)).toHaveBeenCalledTimes(1);
    toggle();
    send({ error: 'unavailable' }, 2);
    expect(disposed(2)).toHaveBeenCalledTimes(1);
    expect(session.hasOther({})).toBe(false);
    expect(onError).toHaveBeenCalledTimes(3);
    expect(result.current.isLoading).toBe(false);
    toggle();
    send('playing', 3);
    expect(result.current.isPlaying).toBe(true);
  });
});

it('keeps a preview and its long press on one native control', () => {
  const toggle = jest.fn();
  const edit = jest.fn();
  const row = render(
    <BloomThemeProvider mode="light">
      <MiniPlayer
        layout="inline"
        title="Item"
        subtitle="Artist"
        playing={false}
        onPlayPause={toggle}
        onLongPress={edit}
      />
    </BloomThemeProvider>,
  );
  const target = row.getByRole('button', { name: 'Play Item, Artist' });
  fireEvent.press(target);
  fireEvent(target, 'longPress');
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(edit).toHaveBeenCalledTimes(1);
  expect(row.getAllByRole('button')).toHaveLength(1);
});
