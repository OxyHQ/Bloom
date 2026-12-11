// Where a `Dialog` presents (`.presentAt(.bottom, { md: .right })`, the kit's `placement`, `dialog/placement.ts`): a card centred over
// the page (`center`, the default), Bloom's bottom sheet (`bottom`: the grabber its first row, a pull down closes it), or a side sheet
// on an edge of the window (`left` and `right`, or `start` and `end`, which follow the writing direction). A map of breakpoints
// (`{ sm, md, lg, xl }`) says what it is from each width up, the base below the first; it is resolved when the dialog opens and kept
// until it has gone, so a window crossing a breakpoint never swaps the surface under the person.
//
//   side sheet  the window's height, on its edge; 460 wide (or `.frame(width:)`), never closer than 24 to the other edge; 28 round on
//               the corners away from the edge (the window's own edge has the window's corners, none); in from the edge over 280 ms
//               (`EASE_OUT`), back out over the same
//   bottom      Bloom's bottom sheet (`.bl-bottom-sheet-root`, `dialog.css`), at most `.maxHeightRatio` of the window (0.9)

import { breakpoint } from './tokens.generated';

/** What the dialog presents as, once resolved: a side is a physical edge. */
export type ResolvedDialogPlacement = 'center' | 'bottom' | 'left' | 'right';

/** A placement the language names (`dialogPlacement`). */
export type DialogPlacement = ResolvedDialogPlacement | 'start' | 'end';

/** `{ sm, md, lg, xl }`: the placement from each breakpoint up (the spec's `placement` object). */
export type DialogPlacementMap = Readonly<
  Partial<Record<'sm' | 'md' | 'lg' | 'xl', DialogPlacement>>
>;

/** The breakpoints a map names, widest first, so the first one the window reaches wins (`RESPONSIVE_KEYS`). */
const KEYS = ['xl', 'lg', 'md', 'sm'] as const;

/** The side sheet's travel and the bottom sheet's, as the kit times them (`ANIMATION_DURATION`; the sheet's leave is 150). */
export const SIDE_SHEET_DURATION = 280;

/**
 * The placement for a window `width` wide: the widest breakpoint of `from` the window reaches, else `base`; `start` and `end` on the
 * edge the writing direction gives them (`physicalDialogSide`).
 */
export function resolveDialogPlacement(
  base: DialogPlacement | null | undefined,
  from: DialogPlacementMap | null | undefined,
  width: number,
  rtl: boolean,
): ResolvedDialogPlacement {
  let chosen: DialogPlacement = base ?? 'center';
  for (const key of KEYS) {
    const value = from?.[key];
    if (value !== undefined && width >= Number(breakpoint[key])) {
      chosen = value;
      break;
    }
  }
  if (chosen === 'start') return rtl ? 'right' : 'left';
  if (chosen === 'end') return rtl ? 'left' : 'right';
  return chosen;
}

/** Whether a resolved placement is a side sheet. */
export function isSideSheet(placement: ResolvedDialogPlacement | null | undefined): boolean {
  return placement === 'left' || placement === 'right';
}
