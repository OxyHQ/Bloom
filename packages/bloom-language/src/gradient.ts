import type { AnchorName } from './motion/tokens';
import type { InkToken } from './tokens';

/**
 * A colour at a point along a gradient, from 0 (its start) to 1 (its end): SwiftUI's
 * `Gradient.Stop(color:location:)`.
 */
export interface GradientStop {
  readonly color: InkToken;
  readonly location: number;
}

/**
 * A gradient's colours: evenly spaced (`LinearGradient(colors:…)`), or each at its own
 * location (`LinearGradient(stops:…)`).
 */
export type GradientColors = readonly InkToken[] | readonly GradientStop[];

export interface LinearGradientProps {
  readonly gradient: GradientColors;
  readonly startPoint: AnchorName;
  readonly endPoint: AnchorName;
}

/** A unit point's place in its box: x from the left, y from the top, both from 0 to 1. */
const POINTS: Record<AnchorName, readonly [number, number]> = {
  center: [0.5, 0.5],
  top: [0.5, 0],
  bottom: [0.5, 1],
  leading: [0, 0.5],
  trailing: [1, 0.5],
  'top-leading': [0, 0],
  'top-trailing': [1, 0],
  'bottom-leading': [0, 1],
  'bottom-trailing': [1, 1],
};

function isStop(value: InkToken | GradientStop): value is GradientStop {
  return typeof value === 'object' && 'location' in value;
}

/**
 * The stops a gradient draws: `colors` evenly spaced, from the first at 0 to the last at 1,
 * as SwiftUI spaces them; stops clamped to [0, 1] and kept in order (a stop before the one
 * ahead of it is at that one's location, as CSS draws it).
 */
export function gradientStops(gradient: GradientColors): GradientStop[] {
  const last = gradient.length - 1;
  let previous = 0;
  return gradient.map((value, index) => {
    const stop = isStop(value) ? value : { color: value, location: last === 0 ? 0 : index / last };
    previous = Math.max(previous, Math.min(1, Math.max(0, stop.location)));
    return { color: stop.color, location: previous };
  });
}

const percent = (fraction: number): string => `${Number((fraction * 100).toFixed(4))}%`;

/**
 * The CSS gradient that draws `startPoint` to `endPoint` over its box, its stops' colours
 * resolved by `resolve` (a role's paint, or an app's own colour): React Native's
 * `experimental_backgroundImage`, and the web's `background-image`.
 *
 * Vertical, horizontal and corner-to-corner directions are CSS's own (`to bottom`,
 * `to bottom right`), with the stops placed between the two points along them, so
 * `.center` to `.bottom` fades over the lower half. Any other direction is an angle, its
 * stops placed as they would be on a square box. Leading is left and trailing is right, as
 * the language's other unit points are.
 */
export function linearGradientImage(
  { gradient, startPoint, endPoint }: LinearGradientProps,
  resolve: (color: InkToken) => string,
): string {
  const stops = gradientStops(gradient);
  const [x0, y0] = POINTS[startPoint];
  const [x1, y1] = POINTS[endPoint];
  const dx = x1 - x0;
  const dy = y1 - y0;
  let direction: string;
  // Where a point lies along the gradient's line: 0 at its start, 1 at its end.
  let along: (x: number, y: number) => number;
  if (dx === 0 && dy === 0) {
    // No direction: the first colour over the whole box.
    const color = stops[0] === undefined ? 'transparent' : resolve(stops[0].color);
    return `linear-gradient(${color}, ${color})`;
  }
  const down = dy > 0 ? 'bottom' : 'top';
  const across = dx > 0 ? 'right' : 'left';
  const ys = (y: number) => (dy > 0 ? y : 1 - y);
  const xs = (x: number) => (dx > 0 ? x : 1 - x);
  if (dx === 0) {
    direction = `to ${down}`;
    along = (_, y) => ys(y);
  } else if (dy === 0) {
    direction = `to ${across}`;
    along = (x) => xs(x);
  } else if (Math.abs(dx) === Math.abs(dy)) {
    // CSS's corner gradient: its lines of one colour run from corner to corner.
    direction = `to ${down} ${across}`;
    along = (x, y) => (xs(x) + ys(y)) / 2;
  } else {
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const sin = Math.sin((angle * Math.PI) / 180);
    const cos = Math.cos((angle * Math.PI) / 180);
    const length = Math.abs(sin) + Math.abs(cos);
    direction = `${Number(((angle + 360) % 360).toFixed(4))}deg`;
    along = (x, y) => 0.5 + ((x - 0.5) * sin - (y - 0.5) * cos) / length;
  }
  const from = along(x0, y0);
  const to = along(x1, y1);
  const drawn = stops.map(
    (stop) => `${resolve(stop.color)} ${percent(from + stop.location * (to - from))}`,
  );
  // One stop is a solid colour: CSS takes two.
  if (drawn.length === 1) drawn.push(drawn[0] as string);
  return `linear-gradient(${direction}, ${drawn.join(', ')})`;
}
