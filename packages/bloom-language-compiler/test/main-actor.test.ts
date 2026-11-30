/**
 * `@MainActor` classes: their state on the main thread, called in place there and with `await`
 * from anywhere else. These are the lines `MainActorLane.bloom` gives on every backend; Kotlin's
 * run is `crates/native/tests/jvm/MainActorConformance.kt`.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/MainActorLane.bloom') as {
  mainActorBumps: () => Promise<string>;
  mainActorRefreshTrace: () => Promise<string[]>;
};

it('takes every write made from off the main actor', async () => {
  expect(await m.mainActorBumps()).toBe('bumped 200');
});

it('shares one refresh among concurrent callers, its task on the main actor', async () => {
  expect(await m.mainActorRefreshTrace()).toEqual([
    'before 2',
    '102 102 102',
    'count 102 refreshes 1',
  ]);
});
