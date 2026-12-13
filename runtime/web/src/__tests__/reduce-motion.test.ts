/** @jest-environment jsdom */
// `@Environment(\.accessibilityReduceMotion)` on the DOM (`environment.ts`' `$reduceMotion`): the page's `prefers-reduced-motion`, a
// getter that follows the system's setting as it changes, one media query for the page.

type Listener = (event: { matches: boolean }) => void;

test('reduce motion is the page’s preference and follows it', async () => {
  const listeners: Listener[] = [];
  const query = {
    matches: false,
    addEventListener: (_: string, listener: Listener) => listeners.push(listener),
  };
  const asked: string[] = [];
  window.matchMedia = ((q: string) => {
    asked.push(q);
    return query;
  }) as never;
  const { $reduceMotion } = await import('../environment');
  const reduce = $reduceMotion();
  expect(reduce()).toBe(false);
  for (const listener of listeners) listener({ matches: true });
  expect(reduce()).toBe(true);
  // One query for the page: a second view reads the same getter.
  expect($reduceMotion()).toBe(reduce);
  expect(asked).toEqual(['(prefers-reduced-motion: reduce)']);
});
