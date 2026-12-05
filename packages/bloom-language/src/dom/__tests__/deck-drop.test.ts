// The drop zones of a Deck: the kit's three stages as shares of the panel, the lean toward the pointer, the nearest zone, the one that stays active, the page's direction.
import { DROP_LABELS, physicalEdge, resolveZone, zoneBox } from '../deck-drop';

const W = 400;
const H = 800;

test('a zone waits at the edge and is bigger at each stage', () => {
  const rest = zoneBox(W, H, 'start', 'rest', false);
  const grown = zoneBox(W, H, 'start', 'grown', false);
  const active = zoneBox(W, H, 'start', 'active', false);
  expect(rest.left).toBeCloseTo(0.025 * W);
  expect(rest.width).toBeCloseTo(0.1324 * W);
  expect(rest.height).toBeCloseTo(0.383 * H);
  expect(grown.width).toBeGreaterThan(rest.width);
  expect(active.width).toBeGreaterThan(grown.width);
  expect(active.height).toBeCloseTo(0.69 * H);
  // Centred along the edge.
  expect(rest.top + rest.height / 2).toBeCloseTo(H / 2);
});

test('a top or bottom zone is as deep as the panel is tall, within bounds, and as long as it is wide', () => {
  const top = zoneBox(W, H, 'top', 'active', false);
  const bottom = zoneBox(W, H, 'bottom', 'active', false);
  expect(top.height).toBe(160);
  expect(top.width).toBeCloseTo(0.69 * W);
  expect(bottom.top + bottom.height).toBeCloseTo(H - 0.02 * H);
  expect(zoneBox(W, 100, 'top', 'rest', false).height).toBe(48);
});

test('the active zone leans toward the pointer, inside the edge', () => {
  const centred = zoneBox(W, H, 'end', 'active', false);
  const leaning = zoneBox(W, H, 'end', 'active', false, { x: W, y: 100 });
  expect(leaning.top).toBeLessThan(centred.top);
  expect(leaning.top).toBeGreaterThanOrEqual(0.02 * W);
});

test('start is the right edge in a right-to-left page', () => {
  expect(physicalEdge('start', false)).toBe('left');
  expect(physicalEdge('start', true)).toBe('right');
  expect(physicalEdge('end', true)).toBe('left');
  expect(physicalEdge('top', true)).toBe('top');
  expect(zoneBox(W, H, 'start', 'rest', true).left).toBeGreaterThan(W / 2);
});

test('the nearest zone is the pointer\'s; it is active over its box, and keeps active over the larger one', () => {
  expect(resolveZone(W, H, { x: 10, y: H / 2 }, false)).toEqual({ edge: 'start', active: true });
  expect(resolveZone(W, H, { x: W / 2, y: H / 2 }, false).active).toBe(false);
  expect(resolveZone(W, H, { x: W / 2, y: H - 40 }, false)).toEqual({ edge: 'bottom', active: true });
  expect(resolveZone(W, H, { x: W - 20, y: H / 2 }, true)).toEqual({ edge: 'start', active: true });
  // Just outside the grown box of 'start', inside its active one: active only if it already was.
  const edgePoint = { x: zoneBox(W, H, 'start', 'active', false).width + 0.02 * W - 1, y: H / 2 };
  expect(resolveZone(W, H, edgePoint, false, 'start').active).toBe(true);
});

test('each zone has its label', () => {
  expect(Object.values(DROP_LABELS)).toEqual(['Add left split', 'Add right split', 'Add top split', 'Add bottom split']);
});
