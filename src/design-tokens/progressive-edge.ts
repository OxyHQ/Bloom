/** Position and opacity of the backdrop mask, measured from the covered edge. */
export const PROGRESSIVE_EDGE_LENGTH = 48;
export const PROGRESSIVE_EDGE_RADIUS = 12;

export const PROGRESSIVE_EDGE_STOPS = [
  [0, 1],
  [0.2, 0.9],
  [0.5, 0.5],
  [0.8, 0.2],
  [1, 0],
] as const;

/**
 * The top toolbar's edge effect lives inside the toolbar's own box (owner decision, 2026-12: it starts at the
 * screen's top edge, behind the status bar and the camera cut-out, and ends exactly where the toolbar's row
 * ends, with no tail past it). So the top edge has no tail (the bottom edge keeps `PROGRESSIVE_EDGE_LENGTH`
 * below its box) and its ramp is a smoothstep, flat where it starts and where it ends, so that arriving at
 * nothing on the row's foot is not a visible line. `[position, covered opacity]`, 17 stops from the covered
 * edge, rounded to 4 places as `EdgeScrim`'s are.
 */
export const PROGRESSIVE_TOP_EDGE_TAIL = 0;
export const PROGRESSIVE_TOP_EDGE_STOPS: ReadonlyArray<readonly [number, number]> = Array.from(
  { length: 17 },
  (_, i) => {
    const t = i / 16;
    return [t, Math.round((1 - t * t * (3 - 2 * t)) * 1e4) / 1e4] as const;
  },
);

export function progressiveEdgeMask(
  direction: 'top' | 'bottom',
  edgeStops: ReadonlyArray<readonly [number, number]> = PROGRESSIVE_EDGE_STOPS,
  length: number = PROGRESSIVE_EDGE_LENGTH,
): string {
  const stops = edgeStops.map(([position, opacity]) => {
    // A tall status/navigation region stays covered. Only its reading edge fades.
    const remaining = Number(((1 - position) * length).toFixed(2));
    const stop = position === 1 ? '100%' : `max(${position * 100}%, calc(100% - ${remaining}px))`;
    return `rgba(0, 0, 0, ${opacity}) ${stop}`;
  });
  return `linear-gradient(to ${direction === 'top' ? 'bottom' : 'top'}, ${stops.join(', ')})`;
}

/**
 * The bottom edge (a banner, a composer, a tab bar) fades what runs under it over `PROGRESSIVE_BOTTOM_EDGE_LENGTH` (72) above its box, on the same smoothstep as the top edge: flat where it
 * starts and where it ends, so the fade is spread over the whole length and does not trail off in a faint tail at its far end (the old ramp spent its last fifth going from 0.2 to 0, which
 * read as a gradient that ended too late). The sign-in banner's own scrim was 96 in the original; 72 is the owner's middle: 48 ended too late, 96 reached too far up over the posts.
 */
export const PROGRESSIVE_BOTTOM_EDGE_LENGTH = 72;

export function progressiveBottomEdgeMask(): string {
  return progressiveEdgeMask('bottom', PROGRESSIVE_TOP_EDGE_STOPS, PROGRESSIVE_BOTTOM_EDGE_LENGTH);
}

/**
 * The scrolling foreground over a bottom toolbar (where a bounded host masks the content's own view): clear over the bar's box, back on the same smoothstep over the
 * `PROGRESSIVE_BOTTOM_EDGE_LENGTH` above it, whole at the ramp's far end (`--bl-reading-bottom` is the bar's height).
 */
export function bottomEdgeForegroundMask(): string {
  const box = 'var(--bl-reading-bottom, 0px)';
  const stops = PROGRESSIVE_TOP_EDGE_STOPS.map(([position, covered]) => {
    const at = position === 0 ? box : `calc(${box} + ${Number((position * PROGRESSIVE_BOTTOM_EDGE_LENGTH).toFixed(2))}px)`;
    return `rgba(0,0,0,${Number((1 - covered).toFixed(4))}) ${at}`;
  });
  return `linear-gradient(to top,${stops.join(',')})`;
}

/**
 * The top toolbar's blur mask: its box is the toolbar's border box (status inset included), the ramp is the box's
 * last `min(48px, box)` and what is above the ramp stays covered. The ramp ends at the box's bottom edge.
 */
export function progressiveTopEdgeMask(): string {
  return progressiveEdgeMask('top', PROGRESSIVE_TOP_EDGE_STOPS);
}

/**
 * The scrolling foreground under the top toolbar: clear over the toolbar's box except its last `min(48px, box)`,
 * where it comes back on the same smoothstep as the blur mask and is whole exactly at the box's foot
 * (`--bl-reading-top` is the toolbar's border-box height). Nothing of it reaches past the row.
 */
export function topEdgeForegroundMask(): string {
  const box = 'var(--bl-reading-top, 0px)';
  const stops = PROGRESSIVE_TOP_EDGE_STOPS.map(([position, covered]) => {
    const remaining = Number((1 - position).toFixed(4));
    const at = remaining === 0 ? box : `calc(${box} - var(--bl-top-edge-ramp) * ${remaining})`;
    return `rgba(0,0,0,${Number((1 - covered).toFixed(4))}) ${at}`;
  });
  return `linear-gradient(to bottom,${stops.join(',')})`;
}

/** Fade the scrolling foreground alone. The wallpaper underneath keeps its colour and position. */
export function readingEdgeStyles(top: string, bottom: string, topMask?: string, bottomMask?: string): string {
  const mask = (edge: string) => {
    if (edge === 'top' && topMask !== undefined) return topMask;
    if (edge === 'bottom' && bottomMask !== undefined) return bottomMask;
    const size = `var(--bl-reading-${edge}, 0px)`;
    return `linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'},transparent ${size},#000 calc(${size} + ${PROGRESSIVE_EDGE_LENGTH}px))`;
  };
  return `
    :where(.bl-top-toolbar-viewport,.bl-bottom-toolbar-viewport,[data-bloom-reading-content]) { --bl-foreground-top-mask: linear-gradient(#000,#000); --bl-foreground-bottom-mask: linear-gradient(#000,#000) }
    ${top} { ${topMask === undefined ? '' : `--bl-top-edge-ramp: min(${PROGRESSIVE_EDGE_LENGTH}px, var(--bl-reading-top, 0px)); `}--bl-foreground-top-mask: ${mask('top')} }
    ${bottom} { --bl-foreground-bottom-mask: ${mask('bottom')} }
    ${top}, ${bottom} {
      -webkit-mask-image: var(--bl-foreground-top-mask, linear-gradient(#000,#000)),var(--bl-foreground-bottom-mask, linear-gradient(#000,#000));
      mask-image: var(--bl-foreground-top-mask, linear-gradient(#000,#000)),var(--bl-foreground-bottom-mask, linear-gradient(#000,#000));
      -webkit-mask-composite: source-in;
      mask-composite: intersect;
    }
  `;
}

/**
 * The room the document keeps clear of a panel's bottom toolbar past the bar itself: the original's `contentClearance` (16, `ScreenBase.tsx`). In the document the bar is in the flow after the
 * content, so nothing runs under it at the end of the page, and its fade goes out as the end comes (below), so 16 is all the end needs. A bounded host keeps the fade's own length
 * (`PROGRESSIVE_BOTTOM_EDGE_LENGTH`): there the bar floats over the content to the end.
 */
export const PROGRESSIVE_BOTTOM_CLEARANCE_DOCUMENT = 16;

const DOCUMENT = 'html:not(:has(#root > .bl-fill-h, [data-bl-id="app-shell-bounded"]))';
const BOTTOM_LAYER = `.bl-bottom-toolbar-screen[data-bottom-toolbar-placement="overlay"]:not([data-bottom-toolbar-scroll-edge="none"],[data-bottom-toolbar-scroll-edge="softToolbar"])>.bl-screen-bottom-toolbar::before`;

/**
 * A bottom toolbar's fade goes out as the end of the page comes (the kit's `BottomToolbar` `scrim="auto"`: `min(1, remainingScrollDistance / threshold)`): over the last
 * `PROGRESSIVE_BOTTOM_EDGE_LENGTH` of the document's scroll the layer (its blur and its tint) goes from whole to nothing, linked to the scroll like the top edge's, so the last post
 * rests above the bar with the room of the original's 16 and no fade over it. Only the document: a bounded host's bar floats over the content to the end.
 */
export function bottomEdgeEndRules(): string {
  return [
    `${DOCUMENT} .bl-bottom-toolbar-screen[data-bottom-toolbar-scope="panel"]{--bl-bottom-clearance:${PROGRESSIVE_BOTTOM_CLEARANCE_DOCUMENT}px}`,
    '@keyframes bl-bottom-edge-out{to{opacity:0}}',
    `@supports (animation-timeline: scroll()) and (animation-range: calc(100% - 1px) 100%){${DOCUMENT} ${BOTTOM_LAYER}{animation:bl-bottom-edge-out linear both;animation-timeline:scroll(root block);animation-range:calc(100% - ${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px) 100%}}`,
  ].join('\n');
}
