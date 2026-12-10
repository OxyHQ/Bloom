// Shortcut labels as the person's system writes them: one helper for every label the dev tools
// show. A Mac writes `⌥⇧E` and `⌥-click`; Windows and Linux write `Alt+Shift+E` and `Alt+click`.
// `Mod` is the system's command key: ⌘ on a Mac, Ctrl elsewhere (`modKey` reads it from an event).

type Nav = Navigator & { userAgentData?: { platform?: string } };

/** Whether the page runs on a Mac (or an iPad or iPhone with a keyboard). */
export function isMac(): boolean {
  const nav = globalThis.navigator as Nav | undefined;
  const platform = nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

const MAC: Record<string, string> = {
  Alt: '⌥',
  Option: '⌥',
  Shift: '⇧',
  Ctrl: '⌃',
  Control: '⌃',
  Mod: '⌘',
  Cmd: '⌘',
  Meta: '⌘',
  Enter: '↩',
  Up: '↑',
  Down: '↓',
};

const OTHER: Record<string, string> = {
  Option: 'Alt',
  Control: 'Ctrl',
  Mod: 'Ctrl',
  Cmd: 'Ctrl',
  Meta: 'Win',
  Up: '↑',
  Down: '↓',
};

/**
 * `Alt+Shift+E`, `Alt+click` or `Mod+K` as this system writes it: `⌥⇧E`, `⌥-click`, `⌘K` on a Mac;
 * `Alt+Shift+E`, `Alt+click`, `Ctrl+K` elsewhere.
 */
export function keys(combo: string, mac = isMac()): string {
  const parts = combo.split('+');
  const last = parts[parts.length - 1] ?? '';
  // A mouse action (`click`) is a word after the keys: `⌥-click`.
  const action = /^[a-z]+$/.test(last) && last.length > 1 ? (parts.pop() ?? '') : '';
  if (mac) {
    const held = parts.map((p) => MAC[p] ?? p).join('');
    return action ? `${held}-${action}` : held;
  }
  const held = parts.map((p) => OTHER[p] ?? p);
  return [...held, ...(action ? [action] : [])].join('+');
}

/** The system's command key is held: ⌘ on a Mac, Ctrl elsewhere. */
export const modKey = (event: KeyboardEvent | MouseEvent, mac = isMac()): boolean =>
  mac ? event.metaKey : event.ctrlKey;
