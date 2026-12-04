/** Position and opacity of the backdrop mask, measured from the covered edge. */
export const PROGRESSIVE_EDGE_STOPS = [
  [0, 1],
  [0.2, 0.9],
  [0.5, 0.5],
  [0.8, 0.2],
  [1, 0],
] as const;

export function progressiveEdgeMask(direction: 'top' | 'bottom'): string {
  const stops = PROGRESSIVE_EDGE_STOPS.map(
    ([position, opacity]) => `rgba(0, 0, 0, ${opacity}) ${position * 100}%`,
  );
  return `linear-gradient(to ${direction === 'top' ? 'bottom' : 'top'}, ${stops.join(', ')})`;
}
