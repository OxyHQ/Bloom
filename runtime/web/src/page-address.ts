// The page's address changed: a navigator wrote a history entry (`navigation-url.ts`) or the browser went to one. What follows
// the address without being a navigator listens here: the document's head lets the server's head of the first address go
// (`document-head.ts`, ADR 0013) once the page is at another.

const listeners = new Set<() => void>();

/** `listener` runs after each change of the page's address; the returned function stops it. */
export function onAddressChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The page's address may have changed. */
export function addressChanged(): void {
  for (const listener of [...listeners]) listener();
}
