/**
 * Actors are serialised and re-entrant at `await`, as Swift's are (the owner's ruling): the
 * conformance trace of `ActorReentrancy.bloom`, the lines Kotlin and Swift print for it too.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/ActorReentrancy.bloom') as {
  actorReentrancyTrace: () => Promise<string[]>;
  tokenGateTrace: () => Promise<string[]>;
};

/** The trace every backend gives (the module's doc comment). */
export const ACTOR_REENTRANCY_TRACE = [
  'start 1',
  'start 2',
  'start 3',
  'end 1',
  'end 2',
  'end 3',
  'refreshed 1 2 3',
];

it('re-enters an actor at await, starting its calls in call order', async () => {
  expect(await m.actorReentrancyTrace()).toEqual(ACTOR_REENTRANCY_TRACE);
});

/** The Gate's trace on every backend: one refresh shared by its three callers. */
export const TOKEN_GATE_TRACE = ['token token token', 'refreshes 1 notes 1'];

it('shares one in-flight refresh, and takes a call back into the actor meanwhile', async () => {
  expect(await m.tokenGateTrace()).toEqual(TOKEN_GATE_TRACE);
});
