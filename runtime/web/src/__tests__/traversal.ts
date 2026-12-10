// jsdom moves through the session history in a later task (`history.back()`, `go(n)`, a navigator's Back on the page's stack), and
// says `popstate` after it: a fixed wait after a Back can end first on a busy machine (the full suite in parallel), and the test reads
// the screen before the browser went back. `traversed()` waits until every move asked for has been answered, then for `ms`.

let pending = 0;

const proto = Object.getPrototypeOf(globalThis.history) as History;
for (const name of ['go', 'back', 'forward'] as const) {
  const original = proto[name] as (...args: unknown[]) => void;
  (proto as unknown as Record<string, unknown>)[name] = function (
    this: History,
    ...args: unknown[]
  ) {
    // `go(0)` and a move past either end of the history go nowhere, and say nothing.
    const delta = name === 'back' ? -1 : name === 'forward' ? 1 : Number(args[0] ?? 0);
    if (delta !== 0) pending++;
    return original.apply(this, args);
  };
}
globalThis.addEventListener('popstate', () => {
  pending = Math.max(0, pending - 1);
});

/** Every history move asked for has landed (or two seconds have passed: a move past an end says nothing), then `ms` more. */
export async function traversed(ms = 0): Promise<void> {
  const started = Date.now();
  while (pending > 0 && Date.now() - started < 2000)
    await new Promise((resolve) => setTimeout(resolve, 2));
  pending = 0;
  await new Promise((resolve) => setTimeout(resolve, ms));
}
