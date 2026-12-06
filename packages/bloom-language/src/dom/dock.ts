// A row pinned under the top toolbar says when it is docked, so the screen's toolbar can become its surface (`design-tokens/toolbar-dock.ts` has the why).
// Nothing is measured and no scroll position is read: the browser says when a mark that rides the row has crossed the top of the window.

/**
 * Sets `data-docked` on `pinned` (a row held at the chrome's foot: a list's pinned row, a `.sticky(.top)` view) while it is held, or within the dock's lead of
 * being held, and returns what stops it. The toolbar of the screen that holds the row reads the attribute (`:has`).
 *
 * The mark is a child of the row, out of the flow and as wide as the row, from a lead above where the row holds to just inside the row's top (`.bl-dock-mark`,
 * `nodes.css`). The observer's root is the top edge of the window as a line (a zero-height root: `rootMargin` takes the whole height off the bottom), so the
 * mark intersects it exactly while the row is within the lead of being held or held: the state is the observer's one boolean, with no rectangle read and no
 * crossing to miss (a row far below the fold that the page jumps past still flips it). Where there is no observer (a test's DOM) the row is never docked.
 */
export function watchDock(pinned: Element): () => void {
  // An element that holds no child (an image, a field) cannot carry the mark, and an SVG mark does not draw an HTML one.
  if (
    typeof IntersectionObserver === 'undefined' ||
    !(pinned instanceof HTMLElement) ||
    /^(?:br|hr|img|input|textarea)$/i.test(pinned.localName)
  ) {
    return () => {};
  }
  const mark = pinned.ownerDocument.createElement('span');
  mark.className = 'bl-dock-mark';
  mark.setAttribute('aria-hidden', 'true');
  pinned.appendChild(mark);
  // The window's top is the root, as a line, the document being what scrolls under a screen's toolbar (the panel is a column of the page, `nodes.css`).
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (entry) pinned.toggleAttribute('data-docked', entry.isIntersecting);
    },
    { rootMargin: '0px 0px -100% 0px' },
  );
  observer.observe(mark);
  return () => {
    observer.disconnect();
    mark.remove();
    pinned.removeAttribute('data-docked');
  };
}
