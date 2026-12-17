// `Haptics.bloom`'s effects on the web (and in Bun or Node in a test): `navigator.vibrate` where the browser has it (Chrome on
// Android), a pulse of a few milliseconds per effect; nothing where it does not (desktop browsers, Safari).

/** The pulse each effect plays, in milliseconds. */
const PULSE: Record<string, number> = { selection: 6, light: 10, medium: 18, heavy: 28 };

export function hapticPlay(effect: string): void {
  const nav = (globalThis as { navigator?: { vibrate?: (pattern: number) => boolean } }).navigator;
  if (typeof nav?.vibrate !== 'function') return;
  try {
    nav.vibrate(PULSE[effect] ?? 10);
  } catch {
    // A page not yet touched by the person may refuse: a haptic is never worth an error.
  }
}

/** The web keeps no haptics setting: `navigator.vibrate` is no preference a person keeps, and a test has none. */
export function hapticsHardware(): boolean {
  return false;
}
