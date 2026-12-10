// One Button (ADR 0015): a pressable that acts as a button is Bloom's Button, configured, never a `<button>` of its own with its own sizes and
// states. A raw `<button>` element is made in one place, `buttonNode` (nodes.ts); the other controls that are a `<button>` for the keyboard but
// another concept (a switch, a select's field, a calendar's day, a column's header…) are named below, each with what it is, and the list
// fails when one of them is no longer found (it only shrinks).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(__dirname, '..');

/** The other concepts a `<button>` element still draws, by file and class: what each is, and why it is not a Button. */
const OTHER_CONCEPTS: Record<string, string> = {
  'accordion.ts bl-acc-trigger': 'a disclosure row: the section header that folds it',
  'app-nodes.ts bl-tabitem': "a tab of a tab strip (role tab, the strip's underline)",
  'backdrop.ts bl-backdrop': 'the scrim behind a modal (Surface .scrim): a press dismisses',
  'composer-states.ts bl-composer-suggestion': "a row of the composer's suggestion list",
  'date-picker.ts bl-date-picker-day': "a day of the calendar's grid",
  'deck.ts bl-deck-handle': "a deck column's resize handle",
  'forms.ts bl-select': "a select's field (a form control)",
  'gallery.ts bl-gallery-tile': "a picture's tile in the media viewer's strip",
  'nodes.ts bl-switch': 'a switch',
  'nodes.ts bl-select': "a select's field (a form control)",
  'phone-input.ts bl-select': "the phone field's country select",
  'table.ts bl-table-sort': "a table column's sortable header",
  // Still to become Button configurations (ADR 0015, phase 2).
  'actions.ts bl-action':
    "a post's action (like, reply, repost): to become Button(Icon, count).style(.plain).size(.compact)",
  'app-nodes.ts bl-suggestion-button': "a suggestion card's action: to become a plain Button",
  'bottom-bar.ts bl-bottom-tab':
    "the bottom bar's tab: to become Button.style(.plain).shape(.pill).selected on the capsule",
};

test('a raw <button> is made only by buttonNode, or by a control that is another concept', () => {
  const found: string[] = [];
  for (const file of readdirSync(src).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'))) {
    const text = readFileSync(join(src, file), 'utf8');
    for (const m of text.matchAll(
      /el\(\s*'button'\s*,([^)]*)\)|createElement\(\s*'button'\s*\)/g,
    )) {
      const cls = m[1]?.match(/bl-[\w-]+/)?.[0];
      if (file === 'nodes.ts' && cls === 'bl-button') continue;
      found.push(`${file} ${cls ?? '(createElement)'}`);
    }
  }
  expect(found.filter((k) => !(k in OTHER_CONCEPTS))).toEqual([]);
  expect(Object.keys(OTHER_CONCEPTS).filter((k) => !found.includes(k))).toEqual([]);
});
