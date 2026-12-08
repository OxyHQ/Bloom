/**
 * Where a top toolbar sits, as the web draws it (owner rule, 2026-12: the toolbar's gradient and blur always start at the
 * top of the window, behind the status bar and the camera cut-out, and end where its title and buttons end).
 *
 * The toolbar's box is the effect's box (`.bl-top-toolbar::before`), so the inset the toolbar owes is padding on that box.
 * Two custom properties say how much, and both are inherited, so no toolbar measures anything:
 *
 * - `--bl-safe-top`: the device's top safe area still owed by the page. The connection notice that draws above the app
 *   consumes it (`--bl-unconsumed-safe-top: 0px`), and then nothing below owes it again.
 * - `--bl-top-inset`: what a toolbar HERE owes. The page is the window, so it is `--bl-safe-top`; a frame whose top is
 *   not the window's top (a panel that is a gap from the edge) says `0px`, and a frame that fills the window says
 *   `--bl-safe-top`. A frame says it from the gap it keeps, the one token its own margin reads, so the two can never
 *   disagree (a Deck with `deckGap(0)` is flush, a docked page 12 px from the edge is not).
 *
 * The Android runtime's rule is the same (`ScreenChrome`: a screen's top toolbar draws from the window's top; a sheet, which
 * sits below the status bar, does not add it again).
 */

/** The device's top safe area, less what a frame above the app already consumed. */
export const SAFE_TOP = '--bl-safe-top';
/** The top safe area a toolbar owes where it sits. */
export const TOP_INSET = '--bl-top-inset';

/**
 * How many times a frame's gap is counted against the inset. A custom property cannot be compared, so "flush or not" is the
 * step `max(0, inset - SHARPNESS * gap)`: a gap of 0 leaves the whole inset, and any gap from 1/SHARPNESS of the inset (0.5px
 * for the tallest cut-out) on takes all of it.
 */
export const FLUSH_SHARPNESS = 100;

/** The inset of a frame that keeps `gap` (a length) between its top and the window's top. */
export function topInsetAfterGap(gap: string): string {
  return `max(0px, calc(var(${SAFE_TOP}) - ${FLUSH_SHARPNESS} * ${gap}))`;
}

/** The narrow window's page fills the window; from this width the docked sidebar leaves the page a card beside it. */
export const DOCKED_MIN_WIDTH = 768;

/**
 * The rules that give `--bl-top-inset` its value in each frame the DOM draws. A frame that is not named here is the page's:
 * its toolbar is at the window's top and owes the safe area.
 */
export function topInsetRules(): string {
  return [
    // The page: the window, with the notice that may draw above the app already taken out of the inset.
    `body{${SAFE_TOP}:var(--bl-unconsumed-safe-top,env(safe-area-inset-top,0px));${TOP_INSET}:var(${SAFE_TOP})}`,
    // A panel in a row (a Deck's) and a card that is a panel (`Card(…).pinned()`): `--bl-panel-gap` from the edge, its own margin.
    `.bl-deck-panel,.bl-card-panel{${TOP_INSET}:${topInsetAfterGap('var(--bl-panel-gap)')}}`,
    // The chat shell's page fills a narrow window (the open drawer slides it, it does not move its toolbar: no jump while it
    // slides); docked, it is a card `--bl-chat-pane-gap` from the edge.
    `.bl-chat-pane{${TOP_INSET}:var(${SAFE_TOP})}`,
    `@media (min-width:${DOCKED_MIN_WIDTH}px){.bl-chat-shell>.bl-chat-pane{${TOP_INSET}:${topInsetAfterGap('var(--bl-chat-pane-gap)')}}}`,
    // Not at the window's top: a card in the page's flow, and the overlays (a sheet keeps `max(16px, safe area)` above it).
    `.bl-card:not(.bl-card-panel),.bl-dialog-root,.bl-floating{${TOP_INSET}:0px}`,
    '',
  ].join('\n');
}
