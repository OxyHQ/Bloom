// `Kbd("Mod+K")` on the DOM (kit `src/kbd/Kbd.tsx`): a hint for a keyboard shortcut, each chord on a fully rounded neutral pill.
//
// ```swift
// Kbd("Mod+K")      // ⌘K on a Mac, Ctrl+K elsewhere
// Kbd("g h")        // g, then h
// Kbd("Esc").size(.sm)
// ```
//
// - **It reads what `.keyboardShortcut` reads**: the text is a chord (`chord.ts`, the kit's grammar), or several separated by a space, and
//   is written as the platform writes it, so a shortcut and its hint can be one string. A text that is no chord (`Ctrl`, `Page Up`, a glyph
//   of its own) is drawn as it is.
// - **One pill for each chord**, with `then` between the steps of a sequence. `.size(.sm)` steps the ramp down one rung for a dense menu
//   row (`md` by default).

import { type Value } from './reactive';
import { bind, el } from './core';
import { type BloomElement, own } from './nodes';
import { formatChord, parseSequence } from './chord';

/** The word between the steps of a sequence, in English until the per-language catalog exists (as the runtime's other words). */
const THEN = 'then';

function pill(text: string): HTMLElement {
  const key = el('kbd', 'bl-kbd');
  key.textContent = text;
  return key;
}

/** The pills of a hint: one for each chord of the text, or the text itself when it is no chord. */
function pills(text: string): Node[] {
  const steps = parseSequence(text);
  if (steps === null) return [pill(text)];
  return steps.flatMap((step, at) => {
    if (at === 0) return [pill(formatChord(step))];
    const then = el('span', 'bl-kbd-then');
    then.textContent = THEN;
    return [then, pill(formatChord(step))];
  });
}

/** `Kbd(text)`: a shortcut's hint. */
export function Kbd(text: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-kbd-group bl-kbd-md');
  bind(text, (value) => e.replaceChildren(...pills(String(value ?? ''))));
  let size = 'md';
  return own(e, {
    size: (value: Value<string>) =>
      bind(value, (next) => {
        e.classList.replace(`bl-kbd-${size}`, `bl-kbd-${next}`);
        size = next;
      }),
  });
}
