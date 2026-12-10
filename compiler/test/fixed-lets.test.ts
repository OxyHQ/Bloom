/**
 * A struct's `let` with a `Bool`, `String` or number literal default is fixed (shared types'
 * `paidSubscriptionsAvailable: false`): its TS type is the literal, the memberwise init leaves it
 * out, decoding does not read it and encoding writes it.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

interface Subscriptions {
  readonly paidSubscriptionsAvailable: false;
  readonly kind: 'subscriptions';
  readonly version: 2;
  readonly count: number;
  readonly note: string;
}

const m = require('./packages/format-app/Sources/App/FixedLets.bloom') as {
  decodeSubscriptions: (text: string) => Subscriptions;
  encodeSubscriptions: (value: Subscriptions) => string;
  subscriptions: (count: number) => Subscriptions;
  paidAvailable: (value: Subscriptions) => boolean;
};

it('decodes without reading a fixed let, and encodes it', () => {
  // The wire's value is not read (nor checked): the field is its literal.
  const decoded = m.decodeSubscriptions('{"count":4,"paidSubscriptionsAvailable":true}');
  expect(decoded).toEqual({
    paidSubscriptionsAvailable: false,
    kind: 'subscriptions',
    version: 2,
    count: 4,
    note: '',
  });
  expect(m.paidAvailable(decoded)).toBe(false);
  expect(JSON.parse(m.encodeSubscriptions(m.subscriptions(2)))).toEqual({
    paidSubscriptionsAvailable: false,
    kind: 'subscriptions',
    version: 2,
    count: 2,
    note: 'n',
  });
});
