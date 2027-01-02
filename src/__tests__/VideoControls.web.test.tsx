/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('react-native-svg', () => {
  const Svg = () => null;
  return {
    ...jest.requireActual('../../__mocks__/react-native-svg'),
    __esModule: true,
    default: Svg,
    Svg,
  };
});
jest.mock('../dropdown-menu', () => jest.requireActual('../dropdown-menu/index.web'));
jest.mock('../button', () => jest.requireActual('../button/index.web'));

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { VideoControls, type VideoControlsProps } from '../video-controls';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const onSeek = jest.fn(),
  onPlayingChange = jest.fn(),
  onMutedChange = jest.fn(),
  onFullscreenChange = jest.fn();
const props: VideoControlsProps = {
  playing: false,
  muted: false,
  currentTime: 23,
  duration: 100,
  onPlayingChange,
  onMutedChange,
  onSeek,
  onFullscreenChange,
};
const mount = (changes: Partial<VideoControlsProps> = {}) =>
  act(() =>
    root.render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <VideoControls {...props} {...changes} />
      </BloomThemeProvider>,
    ),
  );
const by = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
function key(node: HTMLElement | null, key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => {
    node?.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

function mouse(target: HTMLElement | null, type: string, detail = 1) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  act(() => {
    target?.dispatchEvent(event);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.useRealTimers();
});

it('offers only available actions and handles player and slider keys exactly once', () => {
  mount();
  const group = by('Video controls');
  expect(by('Picture in picture')).toBeNull();
  expect(key(group, 'k')).toBe(true);
  expect(onPlayingChange).toHaveBeenCalledWith(true);
  expect(key(group, 'm')).toBe(true);
  expect(onMutedChange).toHaveBeenCalledWith(true);
  expect(key(group, 'f')).toBe(true);
  expect(onFullscreenChange).toHaveBeenCalledWith(true);
  expect(key(group, 'Tab')).toBe(false);
  expect(key(group, 'ArrowLeft')).toBe(true);
  expect(onSeek).toHaveBeenLastCalledWith(13);
  const track = by('Seek');
  expect(track?.getAttribute('aria-valuenow')).toBe('23');
  expect(key(track, 'ArrowRight')).toBe(true);
  expect(onSeek).toHaveBeenLastCalledWith(33);
  expect(onSeek).toHaveBeenCalledTimes(2);
  expect(key(track, 'End')).toBe(true);
  expect(onSeek).toHaveBeenLastCalledWith(100);
  expect(key(track, 'Home')).toBe(true);
  expect(onSeek).toHaveBeenLastCalledWith(0);
  expect(onSeek).toHaveBeenCalledTimes(4);
});
it('keeps time going left to right under RTL and keeps focusable controls off the hidden toolbar', () => {
  host.dir = 'rtl';
  mount({ playing: true });
  expect(by('Seek')?.querySelector('[dir=ltr]')).toBeTruthy();
  act(() => jest.advanceTimersByTime(3001));
  expect(by('Seek')).toBeNull();
  key(by('Video controls'), 'k');
  expect(onPlayingChange).toHaveBeenCalledWith(false);
  expect(by('Seek')).not.toBeNull();
});

function menuRow(label: string) {
  return document.querySelector<HTMLElement>(`[role^="menuitem"][aria-label="${label}"]`);
}

function flushMenu() {
  for (let i = 0; i < 6; i++) act(() => jest.advanceTimersByTime(50));
}

it('keeps compact settings and checkbox focus while toggling loop and autoplay', () => {
  const onLoopChange = jest.fn();
  const onAutoplayChange = jest.fn();
  const options = { onLoopChange, onAutoplayChange, loop: false, autoplay: false };
  mount(options);
  mouse(by('Settings'), 'click');
  flushMenu();
  const loop = menuRow('Loop');
  expect(loop?.getAttribute('aria-checked')).toBe('false');
  act(() => loop?.focus());
  expect(key(loop, ' ')).toBe(true);
  flushMenu();
  expect(onLoopChange.mock.calls).toEqual([[true]]);
  mount({ ...options, loop: true });
  expect(menuRow('Loop')?.getAttribute('aria-checked')).toBe('true');
  expect(document.activeElement).toBe(loop);
  const autoplay = menuRow('Autoplay');
  act(() => autoplay?.focus());
  mouse(autoplay, 'pointerup');
  mouse(autoplay, 'click');
  flushMenu();
  expect(onAutoplayChange.mock.calls).toEqual([[true]]);
  mount({ ...options, loop: true, autoplay: true });
  expect(menuRow('Autoplay')?.getAttribute('aria-checked')).toBe('true');
  expect(document.activeElement).toBe(autoplay);
  key(document.activeElement as HTMLElement, 'Escape');
  flushMenu();
  expect(menuRow('Loop')).toBeNull();
  expect(document.activeElement).toBe(by('Settings'));
});

it('summarizes Auto with the decoded height and preserves custom rendition labels and IDs', () => {
  const onChange = jest.fn();
  const quality = {
    options: [
      { id: 'max', label: '2160p', height: 2160 },
      { id: 'custom', label: '1080p HD', height: 1080 },
      { id: 'limited', label: 'Economy', height: 720 },
      { id: 'medium', label: '720p', height: 720 },
      { id: 'low', label: '360p', height: 360 },
    ],
    selected: null,
    onChange,
  };
  mount({ quality });
  mouse(by('Settings'), 'click');
  flushMenu();
  expect(menuRow('Quality · Auto')).toBeTruthy();
  mount({ quality, videoHeight: NaN });
  expect(menuRow('Quality · Auto')).toBeTruthy();
  mount({ quality, videoHeight: 720 });
  const qualityTrigger = menuRow('Quality · Auto · 720p');
  expect(qualityTrigger).toBeTruthy();
  mouse(qualityTrigger, 'click');
  flushMenu();
  expect(menuRow('Auto')?.getAttribute('aria-checked')).toBe('true');
  for (const name of ['2160p 4K', '1080p HD', 'Economy', '720p HD', '360p']) {
    expect(menuRow(name)?.getAttribute('role')).toBe('menuitemradio');
  }
  mouse(menuRow('2160p 4K'), 'click');
  flushMenu();
  expect(onChange.mock.calls).toEqual([['max']]);
  mount({ quality: { ...quality, selected: 'max' }, videoHeight: 720 });
  mouse(by('Settings'), 'click');
  flushMenu();
  expect(menuRow('Quality · 2160p 4K')).toBeTruthy();
});

it('returns focus to the player when cancelling the countdown or choosing replay', () => {
  const next = jest.fn();
  mount({
    ended: true,
    autoplay: true,
    suggestions: [{ id: 'next', title: 'Next' }],
    onSuggestionPress: next,
  });
  for (const name of ['Cancel', 'Replay']) {
    const action = by(name);
    act(() => action?.focus());
    expect(document.activeElement).toBe(action);
    mouse(action, 'click');
    expect(document.activeElement).toBe(by('Video controls'));
  }
  act(() => jest.advanceTimersByTime(6000));
  expect(next).not.toHaveBeenCalled();
  expect(onSeek).toHaveBeenCalledWith(0);
  expect(onPlayingChange.mock.calls).toEqual([[true]]);
});

it('gives Space back to the picture after a pointer action but preserves keyboard and menu focus', () => {
  mount({ testID: 'player' });
  const group = by('Video controls');
  const picture = host.querySelector<HTMLElement>('[data-testid="player-picture"]');
  expect(picture?.tabIndex).toBe(-1);
  const mute = by('Mute');
  act(() => mute?.focus());
  expect(key(mute, ' ')).toBe(false);
  expect(document.activeElement).toBe(mute);
  mouse(mute, 'pointerdown');
  mouse(mute, 'pointerup');
  mouse(mute, 'click');
  expect(document.activeElement).toBe(group);
  expect(key(document.activeElement as HTMLElement, ' ')).toBe(true);
  expect(onPlayingChange.mock.calls).toEqual([[true]]);
  expect(onMutedChange.mock.calls).toEqual([[true]]);
  const settings = by('Settings');
  act(() => settings?.focus());
  mouse(settings, 'pointerup');
  expect(document.activeElement).toBe(settings);
  act(() => picture?.focus());
  mouse(picture, 'click');
  expect(document.activeElement).toBe(group);
});

it('shortens the idle timeout after the mouse leaves and restores the normal delay on return', () => {
  mount({ playing: true });
  const group = by('Video controls');
  mouse(group, 'pointerout');
  act(() => jest.advanceTimersByTime(601));
  expect(by('Seek')).toBeNull();
  mouse(group, 'pointermove');
  act(() => jest.advanceTimersByTime(601));
  expect(by('Seek')).toBeTruthy();
  act(() => jest.advanceTimersByTime(2400));
  expect(by('Seek')).toBeNull();
  mount({ playing: false });
  mouse(group, 'pointerout');
  act(() => jest.advanceTimersByTime(3100));
  expect(by('Seek')).toBeTruthy();
});

it('confirms mouse and playback shortcuts with a short decorative glyph, leaving buttons and touch alone', () => {
  mount({ testID: 'player' });
  const picture = host.querySelector<HTMLElement>('[data-testid="player-picture"]');
  const cue = () => host.querySelector('[data-bloom-video-pulse]');
  expect(cue()).toBeNull();
  mouse(by('Play'), 'click');
  expect(cue()).toBeNull();
  mouse(picture, 'pointerdown');
  mouse(picture, 'click');
  expect(cue()?.getAttribute('data-bloom-video-pulse')).toBe('play');
  expect(cue()?.getAttribute('aria-hidden')).toBe('true');
  act(() => jest.advanceTimersByTime(310));
  mount({ playing: true, testID: 'player' });
  key(by('Video controls'), 'k');
  act(() => jest.advanceTimersByTime(240));
  expect(cue()?.getAttribute('data-bloom-video-pulse')).toBe('pause');
  act(() => jest.advanceTimersByTime(211));
  expect(cue()).toBeNull();
  const touch = new MouseEvent('pointerdown', { bubbles: true });
  Object.defineProperty(touch, 'pointerType', { value: 'touch' });
  act(() => picture?.dispatchEvent(touch));
  mouse(picture, 'click');
  expect(cue()).toBeNull();
  expect(onPlayingChange.mock.calls).toEqual([[true], [true], [false]]);
});

it('announces prolonged buffering only while the spinner is visible and clears it on recovery', () => {
  const group = () => by('Video controls');
  mount({ playing: true, waiting: true });
  act(() => jest.advanceTimersByTime(399));
  expect(group()?.getAttribute('aria-busy')).not.toBe('true');
  act(() => jest.advanceTimersByTime(1));
  expect(group()?.getAttribute('aria-busy')).toBe('true');
  mount({ failed: true, waiting: true });
  expect(group()?.getAttribute('aria-busy')).not.toBe('true');
  mount({ playing: true });
  expect(group()?.getAttribute('aria-busy')).not.toBe('true');
});
it('switches the back-button clearance with document direction while keeping the physical seek axis', async () => {
  const dir = document.documentElement.dir;
  const cue = () => host.querySelector('[data-testid="video-overlay"]');
  const setDirection = async (next: string) => {
    await act(async () => {
      document.documentElement.dir = next;
      await Promise.resolve();
    });
  };
  try {
    await setDirection('ltr');
    mount({ testID: 'video', caption: <span>Subtitle</span> });
    const seek = by('Seek');
    expect(cue()?.closest('[dir="rtl"]')).toBeNull();
    await setDirection('rtl');
    expect(cue()?.closest('[dir="rtl"]')).toBeTruthy();
    expect(by('Seek')).toBe(seek);
    expect(seek?.querySelector('[dir="ltr"]')).toBeTruthy();
    await setDirection('ltr');
    expect(cue()?.closest('[dir="rtl"]')).toBeNull();
    expect(by('Seek')).toBe(seek);
  } finally {
    await setDirection(dir);
  }
});
it('does not seek into unknown media and does not let a handled child key reach the player', () => {
  mount({ duration: Infinity, currentTime: NaN });
  expect(by('Seek')?.getAttribute('aria-valuemax')).toBe('0');
  key(by('Seek'), 'End');
  key(by('Video controls'), 'ArrowRight');
  expect(onSeek).not.toHaveBeenCalled();
});

it('keeps fullscreen exit available on failure without accepting playback shortcuts', () => {
  mount({ fullscreen: true, failed: true });
  const group = by('Video controls');
  expect(by('Exit full screen')).toBeTruthy();
  expect(key(group, 'f')).toBe(true);
  expect(onFullscreenChange).toHaveBeenCalledWith(false);
  expect(key(group, 'k')).toBe(false);
  expect(key(group, 'ArrowRight')).toBe(false);
  expect(onPlayingChange).not.toHaveBeenCalled();
  expect(onSeek).not.toHaveBeenCalled();
  mount({ failed: true });
  expect(key(by('Video controls'), 'f')).toBe(false);
  expect(onFullscreenChange).toHaveBeenCalledTimes(1);
});

it('restores the last caption track with C and drops unavailable choices', () => {
  const onChange = jest.fn();
  const english = { id: 'en', label: 'English' };
  const spanish = { id: 'es', label: 'Español' };
  const options = [english, spanish];
  mount({ captions: { options, selected: 'es', onChange } });
  expect(key(by('Video controls'), 'c')).toBe(true);
  expect(onChange).toHaveBeenLastCalledWith(null);
  mount({ captions: { options, selected: null, onChange } });
  expect(key(by('Video controls'), 'C')).toBe(true);
  expect(onChange).toHaveBeenLastCalledWith('es');
  mount({ captions: { options: [english], selected: null, onChange } });
  key(by('Video controls'), 'c');
  expect(onChange).toHaveBeenLastCalledWith('en');
  mount({});
  expect(key(by('Video controls'), 'c')).toBe(false);
  mount({ captions: { options, selected: null, onChange } });
  key(by('Video controls'), 'c');
  expect(onChange).toHaveBeenLastCalledWith('en');
});

it('advertises player shortcuts without changing the accessible name', () => {
  mount();
  const play = by('Play');
  expect(play?.getAttribute('aria-keyshortcuts')).toBe('K');
  expect(play?.title).toBe('Play (K)');
  expect(by('Mute')?.getAttribute('aria-keyshortcuts')).toBe('M');
  expect(host.querySelector('[aria-keyshortcuts="F"]')).not.toBeNull();
  expect(key(play, 'ArrowRight')).toBe(true);
  expect(onSeek).toHaveBeenCalledTimes(1);
  expect(onSeek).toHaveBeenLastCalledWith(33);
  expect(key(play, ' ')).toBe(false);
  expect(onPlayingChange).not.toHaveBeenCalled();
});

it('leaves playback keys to editable and assistive text controls', () => {
  mount();
  const group = by('Video controls');
  const box = document.createElement('div');
  box.setAttribute('role', 'textbox');
  const child = document.createElement('span');
  box.append(child);
  group?.append(box);
  expect(key(child, 'k')).toBe(false);
  box.removeAttribute('role');
  box.setAttribute('contenteditable', 'plaintext-only');
  expect(key(child, 'k')).toBe(false);
  box.remove();
  const search = document.createElement('input');
  search.type = 'search';
  group?.append(search);
  expect(key(search, 'k')).toBe(false);
  search.remove();
  expect(onPlayingChange).not.toHaveBeenCalled();
});

it('uses the same zero-volume recovery for the M key and compact speaker button', () => {
  const onVolumeChange = jest.fn();
  mount({ volume: 0, muted: true, onVolumeChange });
  key(by('Video controls'), 'm');
  expect(onVolumeChange).toHaveBeenCalledWith(1);
  expect(onMutedChange).toHaveBeenCalledWith(false);
  act(() => by('Unmute')?.click());
  expect(onVolumeChange).toHaveBeenCalledTimes(2);
  mount({ volume: 0.25, muted: true, onVolumeChange });
  key(by('Video controls'), 'm');
  expect(onVolumeChange).toHaveBeenCalledTimes(2);
  expect(onMutedChange).toHaveBeenCalledTimes(3);
});
