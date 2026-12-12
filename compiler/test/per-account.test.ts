/** @jest-environment jsdom */
/**
 * A screen drawn for the account in front (`PerAccount`, AccountScope.bloom) is made again when another account comes in front: its
 * `@State` starts afresh, so nothing a screen held as one account is drawn for another. The same account in front keeps it.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const {
  PerAccountScreen: Screen,
  frontPerAccount: front,
  followPerAccountFront: followTestFront,
} = require('./packages/format-app/Sources/App/PerAccount.bloom') as {
  PerAccountScreen: (props: Record<string, never>) => Node;
  frontPerAccount: (account: string | undefined) => void;
  followPerAccountFront: () => void;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function counter(host: HTMLElement): HTMLElement {
  return host.querySelector('[data-testid="counter"]') as HTMLElement;
}

it('makes the screen again, its @State fresh, when another account comes in front', async () => {
  followTestFront();
  const host = document.createElement('div');
  document.body.append(host);
  host.append(Screen({}));
  await settle();
  counter(host).click();
  counter(host).click();
  await settle();
  expect(counter(host).textContent).toContain('count 2');
  const before = counter(host);
  // A redraw for the same account keeps the screen.
  front('a');
  await settle();
  expect(counter(host)).toBe(before);
  expect(counter(host).textContent).toContain('count 2');
  // Another account in front: the screen is made again, from nothing.
  front('b');
  await settle();
  expect(host.querySelector('[data-testid="key"]')?.textContent).toContain('key b');
  expect(counter(host)).not.toBe(before);
  expect(counter(host).textContent).toContain('count 0');
  counter(host).click();
  await settle();
  expect(counter(host).textContent).toContain('count 1');
  // Back to the first: drawn again for it, never with the other's state.
  front('a');
  await settle();
  expect(counter(host).textContent).toContain('count 0');
  host.remove();
});
