/**
 * The TS-to-struct interop rule (core31's ruling): a TS value whose type fits a Bloom struct that
 * is a plain object at runtime passes through as it is. A DTO missing a nested optional field
 * (`commerce`) is never read through it, the struct is the same object (`===`, a memo's input),
 * and a TS field the struct does not declare (`secret`) does not reach `==`.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Post = {
  id: string;
  text: string;
  commerce?: { price: { amount: number; currency: string } } | null;
  replies: Post[];
  secret: string;
};

const m = require('./bloom/ts-pass-through.bloom') as {
  itemOf: (post: Post) => unknown;
  amountOf: (post: Post) => number | undefined;
  sameItem: (a: Post, b: Post) => boolean;
};

const reply: Post = { id: 'r1', text: 'hi', replies: [], secret: 'r' };
const post: Post = { id: 'p1', text: 'hello', replies: [reply], secret: 'one' };

it('passes a TS value through as the struct, the same object', () => {
  expect(m.itemOf(post)).toBe(post);
});

it('never reads a nested optional field the DTO leaves out', () => {
  expect(m.amountOf(post)).toBeUndefined();
  expect(m.amountOf({ ...post, commerce: null })).toBeUndefined();
  const priced = { ...post, commerce: { price: { amount: 3, currency: 'EUR' } } };
  expect(m.amountOf(priced)).toBe(3);
});

it('compares the declared fields alone', () => {
  expect(m.sameItem(post, { ...post, secret: 'two' })).toBe(true);
  expect(m.sameItem(post, { ...post, text: 'other' })).toBe(false);
});
