// Key chords on the DOM, converted from the kit's (`src/kbd/chord.ts`, OxyOS ADR 0021): a shortcut as it is DECLARED (`Mod+K`, `Shift+?`,
// `g h`), whether a key press is it, and how it is written on each platform (`⌘K` on a Mac, `Ctrl+K` elsewhere). `.keyboardShortcut`
// (`shortcuts.ts`) matches with it and `Kbd` (`kbd.ts`) draws with it, so a shortcut and its hint read one text.
//
// The grammar: `+`-separated modifiers, then one key.
//  - Modifiers, any case, any order: `Mod` (the platform's command modifier: ⌘ on Apple platforms, Ctrl elsewhere), `Ctrl`, `Alt`, `Shift`,
//    `Meta` (⌘ on a Mac, the Windows or Super key elsewhere).
//  - The key: one character (a letter in either case, a digit, a symbol), or a W3C `KeyboardEvent.key` name (`Enter`, `ArrowUp`, `F5`, …)
//    in any case, with `Space` and `Plus` for those two characters and the short names `Esc`, `Return`, `Up`, `Down`, `Left` and `Right`.
//  - A sequence is chords separated by a space (`g h`: the g key, then the h key).
//
// The kit's text-entry rules (`textEntryKeeps`) and menu spellings (`chordText`, `parseModifiers`) are not converted: a DOM shortcut says
// itself whether it is live in a text field (`.textFields`).

export interface Chord {
  /** A lower-case character, or a W3C key name. */
  readonly key: string;
  readonly mod: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly meta: boolean;
}

/** What a key press must carry for a chord on one platform. */
type Modifiers = Pick<Chord, 'ctrl' | 'alt' | 'shift' | 'meta'>;

const MODIFIERS = { mod: 'mod', ctrl: 'ctrl', alt: 'alt', shift: 'shift', meta: 'meta' } as const;

/** The key names a chord may use, as W3C `KeyboardEvent.key` spells them. */
const NAMED_KEYS = [
  'Enter',
  'Escape',
  'Tab',
  'Backspace',
  'Delete',
  'Insert',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  ...Array.from({ length: 24 }, (_, index) => `F${index + 1}`),
] as const;

const NAMED_BY_LOWER = new Map<string, string>(
  NAMED_KEYS.map((name) => [name.toLowerCase(), name]),
);

/** The shorter names the language's shortcuts take for a named key. */
const ALIASES: Readonly<Record<string, string>> = {
  esc: 'Escape',
  return: 'Enter',
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

/** Whether the command modifier is ⌘: macOS, iOS and iPadOS. */
export function isApplePlatform(): boolean {
  const nav = globalThis.navigator as
    | (Navigator & { userAgentData?: { platform?: string } })
    | undefined;
  const platform = nav?.userAgentData?.platform ?? nav?.platform ?? nav?.userAgent ?? '';
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

function parseKey(text: string): string | null {
  if (text.length === 1) return text.toLowerCase();
  const lower = text.toLowerCase();
  if (lower === 'space') return ' ';
  if (lower === 'plus') return '+';
  return NAMED_BY_LOWER.get(lower) ?? (Object.hasOwn(ALIASES, lower) ? ALIASES[lower] : null);
}

/** A chord from its declared text, or null when the text is not one. */
export function parseChord(text: string): Chord | null {
  // The final + can be the key itself. Consume each modifier once, even when
  // a caller supplied malformed text with a long run of whitespace.
  const source = text === ' ' ? 'Space' : text.trim();
  const chord = { key: '', mod: false, ctrl: false, alt: false, shift: false, meta: false };
  let start = 0;
  while (start < source.length) {
    const end = source.indexOf('+', start);
    if (end < 0 || end === source.length - 1) break;
    const name = source.slice(start, end).trim().toLowerCase();
    if (!Object.hasOwn(MODIFIERS, name)) return null;
    chord[MODIFIERS[name as keyof typeof MODIFIERS]] = true;
    start = end + 1;
  }
  const key = parseKey(source.slice(start).trim());
  if (key === null) return null;
  chord.key = key;
  return chord;
}

/**
 * A sequence from its declared text (`g h`, `Mod+K Mod+S`): each step a chord, or null when a step is not one. The space key alone is the
 * text `' '`; written with other keys it is `Space`.
 */
export function parseSequence(text: string): readonly Chord[] | null {
  const steps = text.trim() === '' ? [text] : text.trim().split(/\s+/);
  const chords: Chord[] = [];
  for (const step of steps) {
    const chord = parseChord(step);
    if (chord === null) return null;
    chords.push(chord);
  }
  return chords;
}

/** The modifiers the chord's key press carries on this platform: `Mod` resolved. */
function modifiersOf(chord: Chord, apple: boolean): Modifiers {
  return {
    ctrl: chord.ctrl || (chord.mod && !apple),
    alt: chord.alt,
    shift: chord.shift,
    meta: chord.meta || (chord.mod && apple),
  };
}

// i18n-exempt: key names, printed on the keys themselves.
const APPLE_KEYS: Readonly<Record<string, string>> = {
  Enter: '↩',
  Escape: '⎋',
  Tab: '⇥',
  Backspace: '⌫',
  Delete: '⌦',
  Home: '↖',
  End: '↘',
  PageUp: '⇞',
  PageDown: '⇟',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ' ': 'Space',
  '+': '+',
};

// i18n-exempt: key names, printed on the keys themselves.
const OTHER_KEYS: Readonly<Record<string, string>> = {
  Escape: 'Esc',
  Delete: 'Del',
  Insert: 'Ins',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ' ': 'Space',
  '+': '+',
};

function keyText(key: string): string {
  if (key === ' ') return 'Space';
  if (key === '+') return 'Plus';
  return key.length === 1 ? key.toUpperCase() : key;
}

/**
 * The chord as a hint draws it. Apple platforms run the symbols together in their own order (⌃⌥⇧⌘, then the key: `Mod+Shift+Z` →
 * `⇧⌘Z`); elsewhere the names are joined with `+` (`Ctrl+Shift+Z`).
 */
export function formatChord(chord: Chord, apple: boolean = isApplePlatform()): string {
  const { ctrl, alt, shift, meta } = modifiersOf(chord, apple);
  if (apple) {
    const key = APPLE_KEYS[chord.key] ?? keyText(chord.key);
    return `${ctrl ? '⌃' : ''}${alt ? '⌥' : ''}${shift ? '⇧' : ''}${meta ? '⌘' : ''}${key}`;
  }
  const parts: string[] = [];
  if (ctrl) parts.push('Ctrl');
  if (alt) parts.push('Alt');
  if (shift) parts.push('Shift');
  if (meta) parts.push('Meta');
  parts.push(OTHER_KEYS[chord.key] ?? keyText(chord.key));
  return parts.join('+');
}

/** A letter or a digit: Shift is part of what such a chord means. */
function isAlphanumeric(key: string): boolean {
  return /^[a-z0-9]$/.test(key);
}

/**
 * The keys a press can stand for. Its character (`event.key`) when that is a plain ASCII one; the physical key (`code`) as well where the
 * character is not what the key is called: under Alt (a Mac's Option+N types `˜`), Shift with a digit (`!` is Shift+1) and a non-Latin
 * layout (`т` is the N key).
 */
function pressedKeys(event: KeyboardEvent): string[] {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const code = event.code ?? '';
  const physical = /^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(code)?.[1];
  const ascii = key.length === 1 && key >= ' ' && key <= '~';
  if (physical === undefined || physical === key) return [key];
  if (ascii && !event.altKey && !(event.shiftKey && /^Digit/.test(code))) return [key];
  return [key, physical];
}

/** Whether `event` is the chord, on this platform: the modifiers held exactly, then the key. */
export function matchesChord(
  chord: Chord,
  event: KeyboardEvent,
  apple: boolean = isApplePlatform(),
): boolean {
  const wanted = modifiersOf(chord, apple);
  if (
    event.ctrlKey !== wanted.ctrl ||
    event.metaKey !== wanted.meta ||
    event.altKey !== wanted.alt ||
    // A symbol may need Shift to be typed at all (`?` on a US layout), so an undeclared Shift does not stop one; a letter, digit or
    // named key's does.
    (event.shiftKey !== wanted.shift &&
      (wanted.shift || chord.key.length > 1 || isAlphanumeric(chord.key)))
  ) {
    return false;
  }
  return pressedKeys(event).includes(chord.key);
}
