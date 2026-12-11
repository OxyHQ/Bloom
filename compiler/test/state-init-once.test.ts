/** @jest-environment jsdom */
/**
 * A `@State`'s initial value is read once, when its view is made, as SwiftUI reads it: never by the computation that is building the
 * view. Read there, a prop the initial value names subscribed that computation, so a change of the prop made the whole view again,
 * with fresh state and its `.task`s run again. The stories viewer opened from a profile's ring hung the page that way: its `.task`
 * marked the item seen, the seen mark changed the ring's person, which the viewer's `@State var page = storyStart(users, start)` read
 * through `start`, and the viewer was made again, its task marking the item again, without end (Chrome ran out of memory).
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const { StateInitHost } = require('./bloom/state-init-once.bloom') as {
  StateInitHost: (props: { onOpen: () => void }) => Node;
};

it('makes a view once when the prop its state starts from changes', async () => {
  let opened = 0;
  const host = document.createElement('div');
  document.body.append(host);
  host.append(
    StateInitHost({
      onOpen: () => {
        opened += 1;
      },
    }),
  );
  // Each made view's task runs in a microtask of its own: give the loop room to show itself (it stops itself at 20).
  for (let i = 0; i < 50; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  expect(opened).toBe(1);
  // The state kept what it started from.
  expect(host.textContent).toBe('at item 0');
  host.remove();
});
