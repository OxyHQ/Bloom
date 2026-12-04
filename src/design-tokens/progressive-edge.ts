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

export function progressiveEdgeMask(direction: 'top' | 'bottom'): string {
  const stops = PROGRESSIVE_EDGE_STOPS.map(
    ([position, opacity]) => {
      // A tall status/navigation region stays covered. Only its reading edge fades.
      const remaining = Number(((1 - position) * PROGRESSIVE_EDGE_LENGTH).toFixed(2));
      const stop = position === 1 ? '100%' : `max(${position * 100}%, calc(100% - ${remaining}px))`;
      return `rgba(0, 0, 0, ${opacity}) ${stop}`;
    },
  );
  return `linear-gradient(to ${direction === 'top' ? 'bottom' : 'top'}, ${stops.join(', ')})`;
}

/** Fade the scrolling foreground alone. The wallpaper underneath keeps its colour and position. */
export function readingEdgeStyles(top: string, bottom: string): string {
  const mask = (edge: string) => {
    const size = `var(--bl-reading-${edge}, 0px)`;
    return `linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'},transparent ${size},#000 calc(${size} + ${PROGRESSIVE_EDGE_LENGTH}px))`;
  };
  return `
    :where(.bl-header-viewport,.bl-footer-viewport,[data-bloom-reading-content]) { --bl-foreground-top-mask: linear-gradient(#000,#000); --bl-foreground-bottom-mask: linear-gradient(#000,#000) }
    ${top} { --bl-foreground-top-mask: ${mask('top')} }
    ${bottom} { --bl-foreground-bottom-mask: ${mask('bottom')} }
    ${top}, ${bottom} {
      -webkit-mask-image: var(--bl-foreground-top-mask, linear-gradient(#000,#000)),var(--bl-foreground-bottom-mask, linear-gradient(#000,#000));
      mask-image: var(--bl-foreground-top-mask, linear-gradient(#000,#000)),var(--bl-foreground-bottom-mask, linear-gradient(#000,#000));
      -webkit-mask-composite: source-in;
      mask-composite: intersect;
    }
  `;
}
