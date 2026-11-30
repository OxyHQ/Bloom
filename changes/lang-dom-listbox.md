---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws a `SettingsSelect` as Bloom's web `Select` draws it, in place of the
  platform's `<select>`.
  - **The trigger** is a button (`aria-haspopup="listbox"`, `aria-expanded`), named by the select's
    label and holding the field. Its chevron turns over while the list is open, and its
    focus-visible ring is `SelectTrigger`'s.
  - **The list** (`listbox.ts`) is `SelectContent` in a `FloatingPanel`:
    - the floating material in the menu palette, 16px corners, 6px of padding, at least 266px or
      the trigger's width;
    - 4px under the trigger, flipped above and clamped 8px inside the viewport, scrolling past
      240px;
    - 28px `option` rows, the chosen one highlighted and checked;
    - modal, as Bloom's is: the press outside closes it and goes no further.
  - **The keys** are the ARIA listbox contract: a keyboard open focuses the chosen option;
    ArrowUp, ArrowDown, Home and End move; Enter and Space choose; Tab and Escape close it and give
    focus back to the trigger, after a press opened it too (Bloom's React `Select` lets that Tab
    move focus behind its open list). Escape closes a list inside a dialog, not the dialog.
  - **Stacking:** outside a dialog, the list takes a rank in Bloom's overlay registry, in Bloom's
    portal root in a React app.
  - **Weight:** its rules are a `needs:bl-listbox` part of `bloom.css`.
- `bench/noreact/verify-listbox.mjs` compares the open list against the React path in Chrome and
  checks its keys and dismissal on both builds. `run.sh` runs it for AddPanel and DeckSettings.
  The select's two parity differences are gone: AddPanel and DeckSettings have 0, with the
  admonition wash #1189 fixed.
