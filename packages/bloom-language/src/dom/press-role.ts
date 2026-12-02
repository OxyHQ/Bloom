// A view that takes presses (`.onPress`), on the web under either renderer: the DOM's `m$onPress`
// and the React path's pressable host (`render.tsx`) both use this, so the two cannot drift.
//
// It is a button (`role="button"`) only while it holds no focusable control of its own. ARIA makes
// a button's children presentational, so a row that holds its own buttons (a post with like and
// reply) would hide them from assistive technology: such a row takes presses with no role. Its
// subtree can change after it is drawn (controls that appear once data loads), so the role is kept
// as the subtree changes. Neither path renders a `<button>` element for it (react-native-web
// renders `role: 'button'` given as a prop as one): the role is the element's attribute.

/** What counts as a focusable control inside a pressable: one selector for both renderers. */
export const FOCUSABLE_CONTROL =
  'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"]), [role=button]';

/** The attribute that marks a pressable for Bloom's keyboard focus ring (`PRESS_RING_CSS`). */
export const PRESS_ATTRIBUTE = 'data-bloom-press';

/**
 * Bloom's focus ring on a pressable, on keyboard focus only (`:focus-visible`), as Bloom's Button
 * draws it: 2px of the theme's `--ring`, 2px out. The React path adopts it; the DOM's stylesheet
 * draws the same ring on `.bl-pressable` (`nodes.css`).
 */
export const PRESS_RING_CSS = `[${PRESS_ATTRIBUTE}]:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}`;

/**
 * Keeps `role="button"` on the pressable `e` while it holds no focusable control, from now on as
 * its subtree changes. A role the element was given otherwise (`.accessibilityRole`, a link) is
 * left alone, then or later. Gives back what stops it.
 */
export function trackPressRole(e: HTMLElement): () => void {
  if (e.hasAttribute('role')) return () => {};
  let ours: string | null = null;
  let observer: MutationObserver | undefined;
  const update = () => {
    const role = e.getAttribute('role');
    // Another owner named its role after this one: it is theirs from now on.
    if (role !== ours) {
      observer?.disconnect();
      return;
    }
    const next = e.querySelector(FOCUSABLE_CONTROL) === null ? 'button' : null;
    if (next === ours) return;
    ours = next;
    if (next === null) e.removeAttribute('role');
    else e.setAttribute('role', next);
  };
  update();
  if (typeof MutationObserver === 'undefined') return () => {};
  observer = new MutationObserver(update);
  observer.observe(e, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['role', 'tabindex', 'href'],
  });
  return () => observer?.disconnect();
}
