import {
  outlinedSheetFrame,
  outlinedSheetExposure,
  originSheetOutline,
  originSheetTransform,
} from '../origin-sheet-transform';

const source = { x: 24, y: 32, width: 120, height: 40 };
const sheet = { x: 12, y: 240, width: 360, height: 480 };

it('fits the control exactly when closed and the resting sheet exactly when open', () => {
  expect(originSheetTransform(source, sheet, 0, 90)).toEqual([
    { translateX: -108 },
    { translateY: -428 },
    { scaleX: 1 / 3 },
    { scaleY: 1 / 12 },
  ]);
  expect(originSheetTransform(source, sheet, 1, 0)).toEqual([
    { translateX: expect.closeTo(0) },
    { translateY: 0 },
    { scaleX: 1 },
    { scaleY: 1 },
  ]);
});

it('opens vertically before widening, then lets a drag move the laid-out surface', () => {
  const frame = originSheetTransform(source, sheet, 0.5, 0);
  expect(frame[2]?.scaleX).toBeCloseTo(0.5);
  expect(frame[3]?.scaleY).toBeCloseTo(0.75 + 0.25 / 12);
  expect(originSheetTransform(source, sheet, 1, 24)[1]).toEqual({ translateY: 24 });
});

const corners = {
  borderTopLeftRadius: 28,
  borderTopRightRadius: 22,
  borderBottomLeftRadius: 0,
  borderBottomRightRadius: 6,
};

it('starts as the undistorted capsule and lands on each individual panel corner', () => {
  expect(originSheetOutline(source, sheet, 0, corners)).toEqual({
    width: 120,
    height: 40,
    radius: 20,
    topRightRadius: 20,
    bottomRadius: 20,
    bottomRightRadius: 20,
  });
  expect(originSheetOutline(source, sheet, 1, corners)).toEqual({
    width: 360,
    height: 480,
    radius: 28,
    topRightRadius: 22,
    bottomRadius: 0,
    bottomRightRadius: 6,
  });
});

it('gives the decoration the physical viewport everywhere along the returnable center path', () => {
  for (const p of [0, 0.02, 0.18, 0.5, 0.68, 0.9, 1, 0.68, 0.2, 0]) {
    const outline = originSheetOutline(source, sheet, p, corners);
    const frame = outlinedSheetFrame(source, sheet, p, 5);
    expect(outline.width).toBeCloseTo(frame.width);
    expect(outline.height).toBeCloseTo(frame.height);
    expect(frame.translateX).toBeCloseTo(-108 * (1 - p));
    expect(frame.translateY).toBeCloseTo(-428 * (1 - p) + 5 * p);
    expect(outline.radius + outline.bottomRadius).toBeLessThanOrEqual(outline.height);
    if (outlinedSheetExposure(p).material > 0) {
      expect(outline.radius).toBe(28);
      expect(outline.bottomRadius).toBe(0);
    }
  }
});
it.each([
  [78, 36, 390, 701],
  [154, 44, 600, 701],
  [310, 44, 360, 480],
])(
  'grows monotonically and carries the whole page without distorting or cropping it',
  (ow, oh, width, height) => {
    const button = { ...source, width: ow, height: oh },
      destination = { ...sheet, width, height };
    let previous = outlinedSheetFrame(button, destination, 0);
    for (let i = 1; i <= 64; i++) {
      const p = i / 64;
      const frame = outlinedSheetFrame(button, destination, p);
      expect(frame.width).toBeGreaterThanOrEqual(previous.width);
      expect(frame.height).toBeGreaterThanOrEqual(previous.height);
      expect(width * frame.scale).toBeLessThanOrEqual(frame.width + 1e-8);
      expect(height * frame.scale).toBeLessThanOrEqual(frame.height + 1e-8);
      previous = frame;
    }
    expect(previous).toMatchObject({ width, height, scale: 1 });
    expect(outlinedSheetExposure(0)).toEqual({ material: 0, tint: 1, content: 0 });
    expect(outlinedSheetExposure(1)).toEqual({ material: 1, tint: 0, content: 1 });
    expect(outlinedSheetExposure(0.2).content).toBe(0);
    expect(outlinedSheetExposure(0.65).content).toBeGreaterThan(0.5);
  },
);

it('keeps the source tint until its destination material reaches full presence', () => {
  for (let i = 0; i <= 100; i++) {
    const { material, tint } = outlinedSheetExposure(i / 100);
    expect(Math.max(material, tint)).toBeCloseTo(1);
  }
  expect(outlinedSheetExposure(0.51).material).toBeGreaterThan(0);
  expect(outlinedSheetExposure(0.51).material).toBeLessThan(1);
  expect(outlinedSheetExposure(0.74).tint).toBeGreaterThan(0);
  expect(outlinedSheetExposure(0.74).tint).toBeLessThan(1);
});

it('keeps every edge between its endpoints as an offset launcher expands or contracts', () => {
  const launcher = { x: 256, y: 12, width: 78, height: 36 };
  const panel = { x: 0, y: 144, width: 390, height: 700 };
  for (const progress of [0, 0.1, 0.3, 0.5, 0.85, 1]) {
    const frame = outlinedSheetFrame(launcher, panel, progress);
    const right = panel.x + panel.width / 2 + frame.translateX + frame.width / 2;
    expect(right).toBeCloseTo(334 + (390 - 334) * progress);
  }
});
