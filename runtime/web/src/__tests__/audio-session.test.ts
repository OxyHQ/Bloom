/** @jest-environment jsdom */
// The app's audio session on the DOM (`audio-session.ts`, ADR 0017): one sound choice for every player, kept for the next launch; the
// browser's autoplay policy (a page muted until its first gesture, a refused sound locking it again); a press that unlocks the page
// turning the sound on; and one player holding the sound at a time.

import {
  AUDIO_STORAGE_KEY,
  audioLocked,
  audioMuted,
  audioPreferenceMuted,
  audioRefused,
  claimAudio,
  onAudioChange,
  relaunchAudioSession,
  resetAudioSession,
  setAudioMuted,
  toggleAudioMuted,
} from '../audio-session';
import { mount, Observable, Video } from '../index';
import { setVideoDecoders, videoAttach, videoKeep, videoPlay } from '../video';

class Model extends Observable {
  isMuted = false;
  loops = false;
  currentTime = 0;
  duration = 0;
  isPlaying = false;
  constructor(readonly url: string) {
    super();
  }
}

type Activation = { hasBeenActive: boolean; isActive: boolean };

/** The browser's sticky activation, as the page sees it. */
function activation(touched: boolean): Activation {
  const state = { hasBeenActive: touched, isActive: false };
  Object.defineProperty(window.navigator, 'userActivation', {
    configurable: true,
    get: () => state,
  });
  return state;
}

beforeEach(() => {
  localStorage.clear();
  activation(true);
  resetAudioSession({ muted: false });
  setVideoDecoders(1);
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'paused', { configurable: true, get: () => false });
  proto.play = () => Promise.resolve();
  proto.pause = () => {};
  proto.load = () => {};
});

afterEach(() => {
  delete (window.navigator as { userActivation?: unknown }).userActivation;
});

test('the choice is the whole app’s and is kept for the next launch', () => {
  setAudioMuted(true);
  expect(audioMuted()).toBe(true);
  expect(JSON.parse(localStorage.getItem(AUDIO_STORAGE_KEY) ?? '{}')).toEqual({ muted: true });
  relaunchAudioSession();
  expect(audioMuted()).toBe(true);
  setAudioMuted(false);
  relaunchAudioSession();
  expect(audioPreferenceMuted()).toBe(false);
  expect(audioMuted()).toBe(false);
});

test('with nothing saved the web starts muted', () => {
  localStorage.clear();
  relaunchAudioSession();
  expect(audioPreferenceMuted()).toBe(true);
  expect(audioMuted()).toBe(true);
});

test('a page opened fresh plays muted whatever was saved, and its first gesture brings the saved sound back', () => {
  setAudioMuted(false);
  const page = activation(false);
  relaunchAudioSession();
  expect(audioMuted()).toBe(true);
  expect(audioLocked()).toBe(true);
  const heard = jest.fn();
  onAudioChange(heard);
  page.hasBeenActive = true;
  document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  expect(heard).toHaveBeenCalled();
  expect(audioMuted()).toBe(false);
  expect(audioLocked()).toBe(false);
});

test('the press of the unmute button that unlocks the page turns the sound on, not off again', () => {
  setAudioMuted(false);
  const page = activation(false);
  relaunchAudioSession();
  // The page's videos read the session as they draw, before any gesture.
  expect(audioMuted()).toBe(true);
  const button = document.createElement('button');
  document.body.appendChild(button);
  button.addEventListener('click', () => toggleAudioMuted());
  page.hasBeenActive = true;
  // The touch's first event unlocks the page; its click is the button's press, which showed the sound off.
  button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  button.click();
  expect(audioMuted()).toBe(false);
  // A later press mutes.
  button.click();
  expect(audioMuted()).toBe(true);
  button.remove();
});

test('a sound the browser refuses locks the page until the next gesture, and the saved choice stays sound', () => {
  audioRefused();
  expect(audioMuted()).toBe(true);
  expect(audioLocked()).toBe(true);
  expect(audioPreferenceMuted()).toBe(false);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
  expect(audioMuted()).toBe(false);
});

test('one source holds the sound: the one before yields as another claims it', () => {
  const first = jest.fn();
  const second = jest.fn();
  const a = {};
  const b = {};
  claimAudio(a, first);
  claimAudio(a, first);
  expect(first).not.toHaveBeenCalled();
  claimAudio(b, second);
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).not.toHaveBeenCalled();
});

test('every player follows the session: muting from anywhere mutes the one playing, its own choice untouched', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = new Model('https://x/a.mp4');
  const stop = mount((() => Video(model)) as never, host);
  videoPlay(model);
  const element = host.querySelector<HTMLVideoElement>('video')!;
  expect(element.muted).toBe(false);
  setAudioMuted(true);
  expect(element.muted).toBe(true);
  setAudioMuted(false);
  expect(element.muted).toBe(false);
  // The player's own choice is untouched by the session.
  expect(model.isMuted).toBe(false);
  stop();
  host.remove();
});

test('a player that starts with its sound pauses the one that had it; a kept one (the dock) is told it was superseded', () => {
  setVideoDecoders(3);
  const a = new Model('https://x/a.mp4');
  const b = new Model('https://x/b.mp4');
  const kept = new Model('https://x/kept.mp4');
  for (const m of [a, b, kept]) videoAttach(m);
  videoPlay(a);
  expect(a.isPlaying).toBe(true);
  videoPlay(b);
  expect(b.isPlaying).toBe(true);
  expect(a.isPlaying).toBe(false);
  const superseded = jest.fn();
  videoKeep(kept, true, superseded);
  videoPlay(kept);
  expect(b.isPlaying).toBe(false);
  videoPlay(a);
  expect(superseded).toHaveBeenCalledTimes(1);
  videoKeep(kept, false);
});

test('a silent player takes nothing: a muted preview plays beside the one with its sound', () => {
  setVideoDecoders(3);
  const loud = new Model('https://x/loud.mp4');
  const preview = new Model('https://x/preview.mp4');
  preview.isMuted = true;
  videoAttach(loud);
  videoAttach(preview);
  videoPlay(loud);
  videoPlay(preview);
  expect(loud.isPlaying).toBe(true);
  expect(preview.isPlaying).toBe(true);
});
