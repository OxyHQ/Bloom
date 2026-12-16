// The app's one audio session on the DOM (`AudioSession.bloom`, ADR 0017): whether media plays with sound, one choice for the whole app,
// kept on the device, and which media holds the sound now. Every player reads it (`video.ts`): a video is silent when it says
// `.muted()` (a GIF, a preview) or when the session is muted; the mute button of any of them (Bloom's controls, `MuteButton`) writes it,
// so unmuting one video unmutes the feed, Watch, Clips and the stories, now and at the next launch.
//
// The browser's autoplay policy: a page may start media with sound only after the person touched it (its sticky activation). So a page
// opened fresh plays muted whatever was saved (`isLocked`), and the first gesture on it (a tap, a key) brings the saved sound back; a play
// with sound the browser refuses anyway (`NotAllowedError`) locks it again until the next gesture. The mute button is itself a gesture,
// so pressing it always works. Where nothing was saved the web starts muted.
//
// One source at a time: a player that starts with its sound claims the session (`claimAudio`), and the one that held it before yields
// (pauses, or, kept by the shell's dock, is told it was superseded).

/** Where the choice is kept, per app (the page's origin). */
export const AUDIO_STORAGE_KEY = 'bloom.audio';

type Listener = () => void;

const listeners = new Set<Listener>();
/** The person's choice: muted or not; null when they never chose (the platform's default, muted on the web). */
let chosen: boolean | null = null;
/** Whether the page may start sound now (the browser's sticky activation, or a gesture seen since). */
let unlocked = false;
let started = false;

/** The one source holding the sound, and what it does when another takes it. */
let holder: { readonly owner: object; readonly yieldTo: () => void } | null = null;

const ACTIVATION_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const;

type ActivationNavigator = { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } };

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // A page whose storage is blocked (a private window in some browsers): the choice lasts the visit.
    return null;
  }
}

function readChoice(): boolean | null {
  try {
    const text = storage()?.getItem(AUDIO_STORAGE_KEY);
    if (!text) return null;
    const value = (JSON.parse(text) as { muted?: unknown } | null)?.muted;
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}

function saveChoice(muted: boolean): void {
  try {
    storage()?.setItem(AUDIO_STORAGE_KEY, JSON.stringify({ muted }));
  } catch {
    // Full or blocked: the choice still holds for this visit.
  }
}

/** Whether the browser says the page was touched: `navigator.userActivation` where it has it; elsewhere nothing stops sound but a refusal. */
function activated(): boolean {
  const activation = (globalThis.navigator as ActivationNavigator | undefined)?.userActivation;
  if (!activation) return true;
  return activation.hasBeenActive === true || activation.isActive === true;
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/**
 * The gesture that unlocked the page: what it touched and when. A press of a mute button is such a gesture too, and the button showed the
 * sound off when it began: its toggle turns the sound on (`toggleAudioMuted`), never off again because the touch's first event unlocked it.
 */
let unlockedBy: { readonly target: EventTarget | null; readonly at: number } | null = null;
const GESTURE_MS = 1000;

/** A gesture on the page: from now on it may start sound; a saved sound comes back at once. */
function gestured(event: Event): void {
  if (unlocked || !activated()) return;
  const was = audioMuted();
  unlocked = true;
  unlockedBy = { target: event.target, at: Date.now() };
  stopWatching();
  // Nothing to bring back (the person never chose sound): nothing changed, nothing is drawn again under the finger.
  if (audioMuted() !== was) notify();
}

/** Whether the press running now is the gesture that just unlocked the page (the same target, within a second). */
function pressUnlocked(): boolean {
  const by = unlockedBy;
  if (!by) return false;
  if (Date.now() - by.at > GESTURE_MS) {
    unlockedBy = null;
    return false;
  }
  const target = (globalThis as { event?: Event }).event?.target;
  if (typeof Node === 'undefined' || !(target instanceof Node) || !(by.target instanceof Node))
    return true;
  return by.target === target || by.target.contains(target) || target.contains(by.target);
}

function watchGestures(): void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  for (const type of ACTIVATION_EVENTS) window.addEventListener(type, gestured, true);
}

function stopWatching(): void {
  if (typeof window === 'undefined' || typeof window.removeEventListener !== 'function') return;
  for (const type of ACTIVATION_EVENTS) window.removeEventListener(type, gestured, true);
}

/** Reads the saved choice and the page's activation, once, at the first use. */
function start(): void {
  if (started) return;
  started = true;
  chosen = readChoice();
  unlocked = activated();
  if (!unlocked) watchGestures();
}

/** The person's choice (the platform's default, muted, when they never made one). */
export function audioPreferenceMuted(): boolean {
  start();
  return chosen ?? true;
}

/** Whether media plays muted now: the person's choice, or a page that may not start sound yet. */
export function audioMuted(): boolean {
  start();
  return audioPreferenceMuted() || !unlocked;
}

/** The person chose sound but the page may not start it yet (no gesture, or the browser refused): the unmute affordance shows. */
export function audioLocked(): boolean {
  start();
  return !audioPreferenceMuted() && !unlocked;
}

/**
 * Sound on or off for the whole app, kept for the next launch. Called from the person's press (a mute button), which is the gesture the
 * browser asks for: sound turned on also unlocks the page.
 */
export function setAudioMuted(muted: boolean): void {
  start();
  chosen = muted;
  unlockedBy = null;
  saveChoice(muted);
  if (!muted) {
    unlocked = true;
    stopWatching();
  }
  notify();
}

/** Toggles the app's sound (`AudioSession.toggleMuted`): the press that unlocked the page turns it on, as the button showed it off. */
export function toggleAudioMuted(): void {
  setAudioMuted(pressUnlocked() ? false : !audioMuted());
}

/** The browser refused to start a sound (`NotAllowedError`): everything plays muted until the next gesture on the page. */
export function audioRefused(): void {
  start();
  if (!unlocked) return;
  unlocked = false;
  watchGestures();
  notify();
}

/** Calls `listener` each time the session changes (muted, locked, unlocked); returns the call that stops it. */
export function onAudioChange(listener: Listener): () => void {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * `owner` starts with its sound: it holds the session now, and the source that held it before yields (`yieldTo`). Claiming again keeps it
 * (and takes the new `yieldTo`).
 */
export function claimAudio(owner: object, yieldTo: () => void): void {
  const before = holder;
  holder = { owner, yieldTo };
  if (before && before.owner !== owner) before.yieldTo();
}

/** `owner` stopped (paused, muted, gone): it no longer holds the session, and whoever waits for it free hears so (`whenAudioFree`). */
export function releaseAudio(owner: object): void {
  if (holder?.owner !== owner) return;
  holder = null;
  for (const listener of [...freeListeners]) listener();
}

/** Who waits to take the sound back once its holder lets it go (a voice stream another source interrupted, `audio-stream.ts`). */
const freeListeners = new Set<Listener>();

/** Calls `listener` each time the source holding the sound releases it; returns the call that stops it. */
export function whenAudioFree(listener: Listener): () => void {
  freeListeners.add(listener);
  return () => {
    freeListeners.delete(listener);
  };
}

/** Whether `owner` holds the sound now. */
export function holdsAudio(owner: object): boolean {
  return holder?.owner === owner;
}

/** For tests: the session as a fresh page with `muted` saved (null: nothing) and the page touched or not. */
export function resetAudioSession(
  options: { muted?: boolean | null; unlocked?: boolean } = {},
): void {
  stopWatching();
  listeners.clear();
  freeListeners.clear();
  holder = null;
  unlockedBy = null;
  started = true;
  chosen = options.muted === undefined ? null : options.muted;
  if (chosen === null) storage()?.removeItem(AUDIO_STORAGE_KEY);
  else saveChoice(chosen);
  unlocked = options.unlocked ?? true;
  if (!unlocked) watchGestures();
}

/** For tests: forgets what was read, so the next use reads the storage and the page's activation again (a new launch). */
export function relaunchAudioSession(): void {
  stopWatching();
  listeners.clear();
  freeListeners.clear();
  holder = null;
  unlockedBy = null;
  started = false;
  chosen = null;
  unlocked = false;
}
