/** @jest-environment jsdom */
// The matched morph on the DOM (Bloom's outlined `OriginSheetCard` and `origin-sheet-transform.ts`): its geometry, frame
// by frame, against the original's numbers, and the layers a control lends the sheet while it unfolds and folds back.
import {
  cubicBezier,
  matchedCardFrame,
  offerMenuOrigin,
  originSheetOutline,
  outlinedSheetExposure,
  outlinedSheetFrame,
  registerGlassSource,
  registerMatchedGeometry,
  sheetGlassMotion,
} from '../glass-presentation';

const origin = { x: 8, y: 20, width: 96, height: 36 };
const card = { x: 12, y: 120, width: 360, height: 400 };

describe('the outlined geometry', () => {
  it('travels from the control’s centre to the panel’s, every edge on the same progress', () => {
    expect(outlinedSheetFrame(origin, card, 0)).toEqual({
      width: 96,
      height: 36,
      translateX: 8 + 48 - 12 - 180,
      translateY: 20 + 18 - 120 - 200,
      scale: 36 / 400,
    });
    const settled = outlinedSheetFrame(origin, card, 1);
    expect(settled).toMatchObject({ width: 360, height: 400, scale: 1 });
    expect(Math.abs(settled.translateX) + Math.abs(settled.translateY)).toBe(0);
    expect(outlinedSheetFrame(origin, card, 0.5).width).toBe(228);
  });

  it('turns the capsule’s corners into the panel’s by 42 % of the way', () => {
    const corners = [28, 28, 0, 0] as const;
    expect(originSheetOutline(origin, card, 0, corners)).toMatchObject({
      topLeft: 18,
      topRight: 18,
      bottomLeft: 18,
      bottomRight: 18,
    });
    const settled = originSheetOutline(origin, card, 0.42, corners);
    expect(settled.topLeft).toBeCloseTo(28);
    expect(settled.bottomLeft).toBeCloseTo(0);
  });

  it('lays the material under the tint before the tint lifts, and shows the text last', () => {
    expect(outlinedSheetExposure(0.42)).toEqual({
      material: 0,
      tint: 1,
      content: expect.any(Number),
    });
    expect(outlinedSheetExposure(0.61).material).toBe(1);
    expect(outlinedSheetExposure(0.84).tint).toBe(0);
    expect(outlinedSheetExposure(0.37).content).toBe(0);
    expect(outlinedSheetExposure(0.86).content).toBe(1);
  });

  it('eases as CSS’s cubic-bezier(0.2, 0, 0, 1)', () => {
    expect(cubicBezier(0.2, 0, 0, 1, 0)).toBe(0);
    expect(cubicBezier(0.2, 0, 0, 1, 1)).toBe(1);
    expect(cubicBezier(0.2, 0, 0, 1, 0.5)).toBeCloseTo(0.87783, 4);
    expect(cubicBezier(0, 0, 1, 1, 0.3)).toBeCloseTo(0.3, 5);
  });
});

/** The browser's run clock, which jsdom has not: finished when the test says. */
class FakeAnimation {
  currentTime = 0;
  playState = 'idle';
  private settle!: () => void;
  finished = new Promise<void>((resolve) => {
    this.settle = resolve;
  });
  play() {
    this.playState = 'running';
  }
  pause() {
    this.playState = 'paused';
  }
  cancel() {}
  finish() {
    this.end();
  }
  end() {
    this.settle();
  }
}

test('the control lends its face and light to the outline, and gets them back when the sheet has folded into it', async () => {
  const runs: FakeAnimation[] = [];
  const win = window as unknown as Record<string, unknown>;
  win.KeyframeEffect = class {};
  win.Animation = class extends FakeAnimation {
    constructor() {
      super();
      runs.push(this);
    }
  };
  const frames: FrameRequestCallback[] = [];
  const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  const control = document.body.appendChild(document.createElement('button'));
  control.textContent = 'Ask Alia';
  const root = document.body.appendChild(document.createElement('section'));
  const backdrop = root.appendChild(document.createElement('button'));
  backdrop.className = 'bl-dialog-backdrop';
  const panel = root.appendChild(document.createElement('div'));
  panel.appendChild(document.createElement('div')).className = 'bl-dialog-body';
  const namespace = { id: 'ask', namespace: {} };
  registerGlassSource(control, namespace);
  const motion = sheetGlassMotion();
  jest
    .spyOn(control, 'getBoundingClientRect')
    .mockReturnValue({ left: 8, top: 20, width: 96, height: 36 } as DOMRect);
  jest
    .spyOn(panel, 'getBoundingClientRect')
    .mockReturnValue({ left: 12, top: 120, width: 360, height: 400 } as DOMRect);
  try {
    const opening = motion.play(panel, namespace, 'matchedGeometry', true);
    expect(opening).toBe(runs[0]);
    expect(control.classList.contains('bl-sheet-glass-origin')).toBe(true);
    expect(root.classList.contains('bl-sheet-glass-matched')).toBe(true);
    expect(panel.classList.contains('bl-sheet-morph')).toBe(true);
    // At 0 the outline is the control: where it is, its size, its face whole, no material and no text yet.
    expect(panel.style.transform).toBe('translate(-136px, -282px)');
    const outline = root.querySelector<HTMLElement>('.bl-sheet-morph-outline')!;
    expect(outline.style.left).toBe('8px');
    expect(outline.style.top).toBe('20px');
    expect(outline.style.width).toBe('96px');
    expect(outline.style.height).toBe('36px');
    const face = outline.firstElementChild as HTMLElement;
    expect(face.textContent).toBe('Ask Alia');
    expect(face.getAttribute('aria-hidden')).toBe('true');
    expect(face.style.opacity).toBe('1');
    expect(panel.style.getPropertyValue('--glass-presence')).toBe('0');
    expect(panel.style.getPropertyValue('--bl-morph-content')).toBe('0');
    expect(backdrop.style.opacity).toBe('0');
    // 5.5 % of the way the face is gone: 8 % of the time, 9 % of the way on the curve.
    // The run's time starts on the first frame drawn, however long the page was held before it.
    let now = 5000;
    const clock = jest.spyOn(performance, 'now').mockImplementation(() => now);
    frames.shift()?.(0);
    expect(face.style.opacity).toBe('1');
    now += 280 * 0.08;
    frames.shift()?.(0);
    clock.mockRestore();
    expect(Number(face.style.opacity)).toBe(0);
    // Settled: the panel is the ordinary sheet again; the control stays hidden while it is open.
    runs[0]!.end();
    await Promise.resolve();
    await Promise.resolve();
    expect(panel.classList.contains('bl-sheet-morph')).toBe(false);
    expect(panel.style.transform).toBe('');
    expect(root.querySelector('.bl-sheet-morph-outline')).toBeNull();
    expect(control.classList.contains('bl-sheet-glass-origin')).toBe(true);
    // Closing folds back from the sheet, over 220 ms.
    const closing = motion.play(panel, namespace, 'matchedGeometry', false);
    expect(closing).toBe(runs[1]);
    expect(panel.style.transform).toBe('translate(0px, 0px)');
    expect(backdrop.style.opacity).toBe('1');
    runs[1]!.end();
    await Promise.resolve();
    await Promise.resolve();
    expect(panel.style.transform).toBe('translate(-136px, -282px)');
    motion.release();
    expect(control.classList.contains('bl-sheet-glass-origin')).toBe(false);
    expect(root.classList.contains('bl-sheet-glass-matched')).toBe(false);
    expect(panel.classList.contains('bl-sheet-morph')).toBe(false);
  } finally {
    motion.release();
    raf.mockRestore();
    delete win.KeyframeEffect;
    delete win.Animation;
    root.remove();
    control.remove();
  }
});

test('a selected menu lends its own bounds and inert rows once, then closes to its trigger', async () => {
  const win = window as unknown as Record<string, unknown>;
  win.KeyframeEffect = class {};
  win.Animation = FakeAnimation;
  const control = document.body.appendChild(document.createElement('div'));
  const trigger = control.appendChild(document.createElement('button'));
  const menu = document.body.appendChild(document.createElement('div'));
  menu.className = 'bl-menu bl-menu-prominent';
  menu.style.borderTopLeftRadius = '34px';
  menu.innerHTML =
    '<div class="bl-menu-list"><div id="lens" role="menuitem" tabindex="-1">Camera</div></div>';
  const root = document.body.appendChild(document.createElement('section'));
  root.className = 'bl-sheet-bleed';
  const panel = root.appendChild(document.createElement('div'));
  const identity = { id: 'lens', namespace: {} };
  registerGlassSource(control, identity);
  const motion = sheetGlassMotion();
  const bounds = (el: HTMLElement, left: number, top: number, width: number, height: number) =>
    jest
      .spyOn(el, 'getBoundingClientRect')
      .mockReturnValue({ left, top, width, height } as DOMRect);
  bounds(control, 12, 716, 44, 44);
  bounds(menu, 12, 560, 289, 208);
  bounds(panel, 0, 312, 411, 468);
  const outline = () => root.querySelector<HTMLElement>('.bl-sheet-morph-outline')!;
  try {
    offerMenuOrigin(trigger, menu);
    const opening = motion.play(panel, identity, 'matchedGeometry', true);
    expect(outline().style).toMatchObject({
      left: '12px',
      top: '560px',
      width: '289px',
      height: '208px',
    });
    expect(outline().style.borderRadius).toContain('34px');
    expect(outline().querySelector('.bl-menu-prominent')?.textContent).toBe('Camera');
    expect(outline().firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(outline().querySelector('[id],[role],[tabindex]')).toBeNull();
    expect(menu.style.visibility).toBe('hidden');
    expect(Number(panel.style.getPropertyValue('--bl-morph-scale'))).toBeCloseTo(289 / 411);
    opening!.finish();
    await opening!.finished;
    expect(outline()).toBeNull();
    const closing = motion.play(panel, identity, 'matchedGeometry', false);
    closing!.finish();
    await closing!.finished;
    expect(outline().style.width).toBe('44px');
    expect(outline().querySelector('.bl-menu')).toBeNull();
  } finally {
    motion.release();
    root.remove();
    menu.remove();
    control.remove();
    delete win.KeyframeEffect;
    delete win.Animation;
  }
});

test('a materialize transition, or reduced motion, presents the sheet in place', () => {
  const control = document.body.appendChild(document.createElement('button'));
  const panel = document.body.appendChild(document.createElement('div'));
  const namespace = { id: 'ask', namespace: {} };
  registerGlassSource(control, namespace);
  const motion = sheetGlassMotion();
  try {
    expect(motion.play(panel, namespace, 'materialize', true)).toBeUndefined();
    expect(control.classList.contains('bl-sheet-glass-origin')).toBe(false);
  } finally {
    motion.release();
    panel.remove();
    control.remove();
  }
});

describe('the matched card', () => {
  const ring = { x: 94, y: 64, width: 74, height: 74 };
  const story = { x: 0, y: 0, width: 412, height: 818 };
  it('covers the ring at 0, clipped to it as a circle, and stands at its place at 1', () => {
    const start = matchedCardFrame(ring, story, 37, 12, 0);
    // Covering the 74 ring: 74 / 412 wide, its middle on the ring's.
    expect(start.scale).toBeCloseTo(74 / 412);
    expect(start.dx).toBeCloseTo(131 - 206);
    expect(start.dy).toBeCloseTo(101 - 409);
    // A square band of the card, its corner half its side: the ring's circle.
    expect(start.insetX).toBe(0);
    expect(start.insetY).toBeCloseTo((818 - 412) / 2);
    expect(start.radius).toBeCloseTo(206);
    expect(matchedCardFrame(ring, story, 37, 12, 1)).toEqual({
      dx: 0,
      dy: 0,
      scale: 1,
      insetX: 0,
      insetY: 0,
      radius: 12,
    });
    const half = matchedCardFrame(ring, story, 37, 12, 0.5);
    expect(half.scale).toBeGreaterThan(start.scale);
    expect(half.scale).toBeLessThan(1);
  });

  it('a clear sheet unfolds only its card from the control, the backdrop over the whole window on its own fade', async () => {
    const runs: FakeAnimation[] = [];
    const win = window as unknown as Record<string, unknown>;
    win.KeyframeEffect = class {};
    win.Animation = class extends FakeAnimation {
      constructor() {
        super();
        runs.push(this);
      }
    };
    const frames: FrameRequestCallback[] = [];
    const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const control = document.body.appendChild(document.createElement('div'));
    control.style.borderTopLeftRadius = '9999px';
    const root = document.body.appendChild(document.createElement('section'));
    root.className = 'bl-sheet-root bl-sheet-clear';
    const backdrop = root.appendChild(document.createElement('button'));
    backdrop.className = 'bl-backdrop bl-dialog-backdrop';
    const panel = root.appendChild(document.createElement('div'));
    const page = panel.appendChild(document.createElement('div'));
    const cardView = page.appendChild(document.createElement('div'));
    const reply = page.appendChild(document.createElement('div'));
    const identity = { id: 'ana', namespace: {} };
    registerGlassSource(control, identity);
    // The card marks itself in a namespace of its own: the sheet's id is what matches.
    registerMatchedGeometry(cardView, { id: 'ana', namespace: {} });
    jest
      .spyOn(control, 'getBoundingClientRect')
      .mockReturnValue({ left: 94, top: 64, width: 74, height: 74 } as DOMRect);
    jest
      .spyOn(cardView, 'getBoundingClientRect')
      .mockReturnValue({ left: 0, top: 0, width: 412, height: 818 } as DOMRect);
    const motion = sheetGlassMotion();
    try {
      motion.play(panel, identity, 'matchedGeometry', true);
      // No panel morph: the card alone, on the ring, cropped to it; the reply field not there yet.
      expect(panel.classList.contains('bl-sheet-morph')).toBe(false);
      expect(control.classList.contains('bl-sheet-glass-origin')).toBe(false);
      expect(control.style.visibility).toBe('hidden');
      const [, tx, ty, scale] =
        /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.e-]+)\)/.exec(
          cardView.style.transform,
        ) ?? [];
      expect(Number(tx)).toBeCloseTo(-75);
      expect(Number(ty)).toBeCloseTo(-308);
      expect(Number(scale)).toBeCloseTo(74 / 412);
      expect(cardView.style.clipPath).toMatch(/^inset\(203px 0px round 20[56]/);
      expect(reply.style.opacity).toBe('0');
      expect(backdrop.style.opacity).toBe('0');
      let now = 1000;
      const clock = jest.spyOn(performance, 'now').mockImplementation(() => now);
      frames.shift()?.(0);
      now += 140;
      frames.shift()?.(0);
      clock.mockRestore();
      // Halfway in time: the backdrop well on its own fade, the card between the ring and its place.
      expect(Number(backdrop.style.opacity)).toBeGreaterThan(0.8);
      const mid = Number(/scale\(([\d.e-]+)\)/.exec(cardView.style.transform)?.[1]);
      expect(mid).toBeGreaterThan(74 / 412);
      expect(mid).toBeLessThan(1);
      runs[0]!.end();
      await Promise.resolve();
      await Promise.resolve();
      expect(cardView.style.transform).toBe('');
      expect(cardView.style.clipPath).toBe('');
      expect(reply.style.opacity).toBe('');
    } finally {
      motion.release();
      raf.mockRestore();
      delete win.KeyframeEffect;
      delete win.Animation;
      root.remove();
      control.remove();
    }
  });
});
