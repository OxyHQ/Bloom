// Focus eligibility is shared by keyboard navigation and overlay dismissal.
function visible(element: HTMLElement): boolean {
  for (let n: HTMLElement | null = element; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

export function available(element: HTMLElement): boolean {
  return (
    !element.matches(':disabled, [aria-disabled="true"]') &&
    // A responsive display variant can override the base hidden state.
    // Its computed display below is also what the browser tabs through.
    !element.closest('[aria-hidden="true"], [inert]') &&
    visible(element)
  );
}

export function tabbable(element: HTMLElement): boolean {
  return element.tabIndex >= 0 && available(element);
}

// A breakpoint may replace the branch that presented the layer. Only a
// uniquely identified control with the same accessible name and role can
// receive focus in its place. No DOM lookup on an ordinary dismissal.
export function replacementFor(target: HTMLElement): HTMLElement | undefined {
  const id = target.dataset.blId;
  const label = target.getAttribute('aria-label');
  if (!id || !label) return;
  let found: HTMLElement | undefined;
  const matches = document.querySelectorAll<HTMLElement>('[data-bl-id="' + CSS.escape(id) + '"]');
  for (const candidate of matches) {
    if (
      candidate.tagName !== target.tagName ||
      candidate.getAttribute('role') !== target.getAttribute('role') ||
      candidate.getAttribute('aria-label') !== label ||
      !tabbable(candidate)
    )
      continue;
    if (found) return;
    found = candidate;
  }
  return found;
}

/**
 * A resize can swap navigation columns immediately after a layer returns
 * focus to its opener. Hand off only a named action in the same landmark,
 * after the new branch has mounted and explicit focus requests have run.
 */
export function keepNavigationFocus(column: HTMLElement): void {
  const doc = column.ownerDocument;
  const active = doc.activeElement;
  if (!(active instanceof HTMLElement) || !active.dataset.blId || !column.contains(active)) return;
  if (!active.matches('button, a[href], [role="button"], [role="link"]')) return;
  const label = column.getAttribute('aria-label');
  if (!label) return;
  queueMicrotask(() => {
    if (active.isConnected || doc.activeElement !== doc.body) return;
    const target = replacementFor(active);
    const group = target?.closest('[role="navigation"]');
    if (group?.getAttribute('aria-label') === label) target?.focus({ preventScroll: true });
  });
}
