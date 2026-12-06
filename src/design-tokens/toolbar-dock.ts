/**
 * A top toolbar that docks with the row pinned under it (owner rule, 2026-12: "if there are tabs, it makes sense that the
 * header stops being transparent when it joins the sticky tabs").
 *
 * A screen's top toolbar floats over its content: transparent, with the edge effect (blur and fade) under it. A screen can pin a row
 * under it (`VirtualList.stickyIndices([0])`, a profile's tab strip; `.sticky(.top)`), and that row paints the surface fill so the
 * rows pass under it. Once the row is held under the toolbar, the toolbar is the SAME surface as the row: its fill is the surface
 * fill and the edge effect is gone, so the toolbar and the row read as one block, whose foot (the row's own edge) is the only
 * edge. Before the row reaches the toolbar the toolbar keeps its transparent look.
 *
 * The original is Bloom's `ToolbarDockProvider` (`layout/toolbar-dock.tsx`): the toolbar's scrim is `1 - progress`, its docked
 * fill (the surface fill) is `progress`, and `progress` runs 0 to 1 over the last 12 before the row is pinned. Mention's own search
 * did the same by hand (`TAB_DOCK_FADE_DISTANCE`). The Kotlin runtime keeps the 12dp lead and reads it from the list's state
 * (`LazyVirtualList`, `ScreenScroll.docked`). The DOM runs the same change over time, not over the scroll: a short transition
 * (the 150 ms ease-out of the screen's own fade-in), none under reduced motion.
 *
 * The state is derived with no measuring. A mark rides the pinned row (it spans from a lead above where the row holds to just inside the
 * row's top) and the browser says whether it crosses the window's top edge (one `IntersectionObserver`, `dom/dock.ts`, whose root is that edge as a
 * line): the row has `data-docked`, and the screen's toolbar styles itself from it (`:has`). Neither `@container scroll-state(stuck: top)` (Chrome
 * only) nor a scroll timeline (Chrome and Safari) is in all three engines; the observer is, and it reads no scroll position.
 */

/** Where the toolbar starts to dock: this far (px) before the row is held under it. Bloom's `TAB_DOCK_FADE_DISTANCE`, Kotlin's `12.dp`. */
export const TOOLBAR_DOCK_LEAD = 12;

/** The change of the toolbar's fill and of its edge effect, in ms: the motion of a screen's own fade-in. */
export const TOOLBAR_DOCK_DURATION = 150;

/** What the rules below leave alone: a bar that is opaque already (`bar`, `navigation`) and one that is the app's own view (`content`). */
const FLOATING =
  ':not([data-presentation="bar"],[data-presentation="navigation"],[data-presentation="content"])';

/** The screen whose content holds a docked row. A screen inside it (a view that wraps another's) is covered too: only the toolbar that is drawn shows. */
const DOCKED = '.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-docked])';

/** Where a pinned row holds, as the row's own `top` says (`modifiers.ts`'s `.sticky`, the list's pinned row): the chrome's foot, else the frame's gap. */
export const PINNED_TOP = 'var(--bl-chrome-top,var(--bl-frame-top,0px))';

/** The mark's height past the row's top: the line must still cross it where the row is held (`PINNED_TOP` below the window's top). */
const MARK_OVERLAP = 1;

/**
 * The rules of the dock (the stylesheet keeps them for a page whose runtime holds `bl-dock-mark`, the class it gives the mark). The mark is the row's own child,
 * out of its flow (no room, no gap), as wide as the row (a Deck panel scrolled partly out of the window still counts as in sight), from `TOOLBAR_DOCK_LEAD` above
 * the place the row holds to `MARK_OVERLAP` inside the row's top: it crosses the window's top while the row is held or within the lead of being held, never
 * before, and its end is in the row, so it adds nothing to the page's scroll.
 */
export function toolbarDockRules(): string {
  return [
    `.bl-dock-mark{position:absolute;inset-inline:0;top:calc(-1*(${PINNED_TOP} + ${TOOLBAR_DOCK_LEAD}px));height:calc(${PINNED_TOP} + ${TOOLBAR_DOCK_LEAD + MARK_OVERLAP}px);pointer-events:none}`,
    // The toolbar is the row's surface; its edge effect (the layer under its controls) gives way, so no ramp is left between the two.
    `${DOCKED}>.bl-top-toolbar${FLOATING}{background-color:var(--bloom-surface,var(--background))}`,
    `${DOCKED}>.bl-top-toolbar${FLOATING}::before{opacity:0}`,
    `@media (prefers-reduced-motion:no-preference){.bl-top-toolbar${FLOATING}{transition:background-color ${TOOLBAR_DOCK_DURATION}ms ease-out}.bl-top-toolbar${FLOATING}::before{transition:opacity ${TOOLBAR_DOCK_DURATION}ms ease-out}}`,
    '',
  ].join('\n');
}
