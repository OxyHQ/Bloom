/** @jest-environment jsdom */
/**
 * A function whose view is an `if` (`func tabList(_ key: String) -> View { if let shown = name() { … } else { … } }`) keeps the arm it drew
 * while the branch holds, as SwiftUI and Compose keep a view by its place: what the tests read (a store any read writes) chooses the arm,
 * and the arm's views follow the values they draw. Built again on every read of its test instead, Mention's profile made its whole tab list
 * again (its Feed, its rows, its pictures) each time anyone was read into the store of people, a hover card's read of the person just
 * tapped included: the profile blinked as if the page had loaded again.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const { PersonScreen, holdPerson } = require('./bloom/function-view-branch.bloom') as {
  PersonScreen: (props: { id: string }) => Node;
  holdPerson: (id: string, name: string) => void;
};

const settle = async () => {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

it("keeps a function view's arm while another person is read, and draws the shown one's change in place", async () => {
  const host = document.createElement('div');
  document.body.append(host);
  host.append(PersonScreen({ id: 'a' }));
  await settle();
  // No one read yet: the skeleton.
  expect(host.querySelector('[data-testid="skeleton"]')).not.toBeNull();
  holdPerson('a', 'Ana');
  await settle();
  const rows = host.querySelector('[data-testid="rows"]');
  expect(rows?.textContent).toBe('posts of Ana');
  expect(host.querySelector('[data-testid="skeleton"]')).toBeNull();
  // Someone else read into the store: the list in front is the same one, never made again.
  holdPerson('b', 'Bea');
  await settle();
  expect(host.querySelector('[data-testid="rows"]')).toBe(rows);
  // The person shown read again with another name: the same list, drawing the new name.
  holdPerson('a', 'Ana María');
  await settle();
  expect(host.querySelector('[data-testid="rows"]')).toBe(rows);
  expect(rows?.textContent).toBe('posts of Ana María');
  host.remove();
});
