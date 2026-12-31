/** @jest-environment jsdom */
// The chord grammar converted from the kit (`src/kbd/chord.ts`): what a declared text is, how a press matches it, and how it is written on each
// platform. The kit's own tests hold the same cases for the original.
import { formatChord, matchesChord, parseChord, parseSequence } from '../chord';

function press(init: KeyboardEventInit & { key: string }): KeyboardEvent {
  return new KeyboardEvent('keydown', init);
}

describe('parseChord', () => {
  it('reads modifiers in any case and order, then one key', () => {
    expect(parseChord('Mod+Shift+Z')).toEqual({
      key: 'z',
      mod: true,
      ctrl: false,
      alt: false,
      shift: true,
      meta: false,
    });
    expect(parseChord('shift+ctrl+alt+meta+k')).toMatchObject({
      ctrl: true,
      alt: true,
      shift: true,
      meta: true,
      mod: false,
    });
  });

  it('reads named keys in any case, the short names, and Space and Plus', () => {
    expect(parseChord('Enter')?.key).toBe('Enter');
    expect(parseChord('arrowup')?.key).toBe('ArrowUp');
    expect(parseChord('esc')?.key).toBe('Escape');
    expect(parseChord('Up')?.key).toBe('ArrowUp');
    expect(parseChord('return')?.key).toBe('Enter');
    expect(parseChord('f5')?.key).toBe('F5');
    expect(parseChord('Mod+Space')?.key).toBe(' ');
    expect(parseChord('Mod+Plus')?.key).toBe('+');
    expect(parseChord('Mod++')?.key).toBe('+');
    expect(parseChord(' + ')?.key).toBe('+');
    expect(parseChord(' ctrl + shift + + ')).toMatchObject({ ctrl: true, shift: true, key: '+' });
  });

  it('is null for what is no chord', () => {
    expect(parseChord('Ctrl')).toBeNull();
    expect(parseChord('Page Up')).toBeNull();
    expect(parseChord('Hyper+K')).toBeNull();
    expect(parseChord('Mod+')).toBeNull();
    expect(parseChord('Mod++K')).toBeNull();
    expect(parseChord('constructor')).toBeNull();
    expect(parseChord('constructor+k')).toBeNull();
    expect(parseChord('')).toBeNull();
  });
});

describe('parseSequence', () => {
  it('is the chords between spaces', () => {
    expect(parseSequence('g h')?.map((step) => step.key)).toEqual(['g', 'h']);
    expect(parseSequence('Mod+K Mod+S')?.every((step) => step.mod)).toBe(true);
    expect(parseSequence('j')).toHaveLength(1);
  });

  it('reads a lone space as the space key, and a step that is no chord as no sequence', () => {
    expect(parseSequence(' ')?.map((step) => step.key)).toEqual([' ']);
    expect(parseSequence('g Hyper+h')).toBeNull();
  });
});

describe('formatChord', () => {
  it('runs the symbols together on an Apple platform, in their own order', () => {
    expect(formatChord(parseChord('Mod+Shift+Z')!, true)).toBe('⇧⌘Z');
    expect(formatChord(parseChord('Ctrl+Alt+Mod+K')!, true)).toBe('⌃⌥⌘K');
    expect(formatChord(parseChord('Escape')!, true)).toBe('⎋');
    expect(formatChord(parseChord('Meta+ArrowRight')!, true)).toBe('⌘→');
  });

  it('joins the names with + elsewhere, and Mod is Ctrl', () => {
    expect(formatChord(parseChord('Mod+Shift+Z')!, false)).toBe('Ctrl+Shift+Z');
    expect(formatChord(parseChord('Escape')!, false)).toBe('Esc');
    expect(formatChord(parseChord('Meta+K')!, false)).toBe('Meta+K');
    expect(formatChord(parseChord('g')!, false)).toBe('G');
    expect(formatChord(parseChord('/')!, false)).toBe('/');
  });
});

describe('matchesChord', () => {
  it('holds the modifiers exactly, Mod being Cmd on a Mac and Ctrl elsewhere', () => {
    const chord = parseChord('Mod+K')!;
    expect(matchesChord(chord, press({ key: 'k', metaKey: true }), true)).toBe(true);
    expect(matchesChord(chord, press({ key: 'k', ctrlKey: true }), true)).toBe(false);
    expect(matchesChord(chord, press({ key: 'k', ctrlKey: true }), false)).toBe(true);
    expect(matchesChord(chord, press({ key: 'k', metaKey: true, shiftKey: true }), true)).toBe(
      false,
    );
  });

  it('lets a symbol carry the Shift it takes to type, and a letter or a named key not', () => {
    expect(matchesChord(parseChord('?')!, press({ key: '?', shiftKey: true }), false)).toBe(true);
    expect(matchesChord(parseChord('k')!, press({ key: 'K', shiftKey: true }), false)).toBe(false);
    expect(matchesChord(parseChord('Enter')!, press({ key: 'Enter', shiftKey: true }), false)).toBe(
      false,
    );
  });

  it('takes the physical key where the character is not what the key is called', () => {
    // Option+N on a Mac types a tilde; a Cyrillic layout types `т` on the N key.
    expect(
      matchesChord(parseChord('Alt+N')!, press({ key: '˜', code: 'KeyN', altKey: true }), true),
    ).toBe(true);
    expect(
      matchesChord(parseChord('Mod+N')!, press({ key: 'т', code: 'KeyN', ctrlKey: true }), false),
    ).toBe(true);
    // Shift+1 types `!`, which is the 1 key's, not a key of its own.
    expect(
      matchesChord(
        parseChord('Shift+1')!,
        press({ key: '!', code: 'Digit1', shiftKey: true }),
        false,
      ),
    ).toBe(true);
    // A plain ASCII character is the key's, whatever the code says.
    expect(matchesChord(parseChord('k')!, press({ key: 'j', code: 'KeyK' }), false)).toBe(false);
  });
});
