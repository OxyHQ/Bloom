/**
 * A binding whose getter may be `none` (no row chosen): its value is the row's or `undefined`, and choosing a row hands its value
 * to the setter.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Binding<T> = readonly [T | (() => T), (value: T) => void];

// Required, not imported: see bloom.cost.test.tsx.
const { replySelection } = require('./bloom/optional-binding.bloom') as {
  replySelection: (
    anyone: boolean,
    nobody: boolean,
    onChange: (value: string[]) => void,
  ) => Binding<string | undefined>;
};

/** A binding's value: the value, or what its getter reads (`$r`, on the DOM). */
const valueOf = <T>([value]: Binding<T>): T =>
  typeof value === 'function' ? (value as () => T)() : value;

it('selects no row when the getter is none, and sets the chosen one', () => {
  const chosen: string[][] = [];
  const none = replySelection(false, false, (v) => chosen.push(v));
  expect(valueOf(none)).toBeUndefined();
  none[1]('nobody');
  expect(chosen).toEqual([['nobody']]);
  expect(valueOf(replySelection(true, false, () => {}))).toBe('anyone');
  expect(valueOf(replySelection(false, true, () => {}))).toBe('nobody');
});
