/** @jest-environment jsdom */
// Bloom's spinner (`spinner.ts`, `shape-morph/`): the loop's frames, the path a phase draws, and the nodes that draw it on the DOM (`Loading`,
// `SpinnerIcon`, a busy `Button`). The motion itself (its 650 ms morph and 5 s turn) is timed from `requestAnimationFrame`, stubbed here.

import { POINTS_PER_FRAME, STEPS_PER_SEGMENT } from '../shape-morph/constants';
import {
  FRAME_COUNT,
  getMorphFrames,
  morphFrame,
  morphPathD,
  spinnerPathD,
} from '../shape-morph/frames';
import { animatingSpinners, MORPH_MS, ROTATION_MS, spinnerGlyph } from '../spinner';
import { Button, Loading, SpinnerIcon, m$loading, m$size, m$tint, mount } from '../index';

describe('morphing spinner frames', () => {
  const { flat, frameCount } = getMorphFrames();

  it('builds one frame per step of every shape in the loop', () => {
    expect(frameCount).toBe(7 * STEPS_PER_SEGMENT);
    expect(FRAME_COUNT).toBe(frameCount);
    expect(flat).toHaveLength(frameCount * POINTS_PER_FRAME * 2);
  });

  it('keeps every point finite and inside the 100-unit box', () => {
    for (const v of flat) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-5);
      expect(v).toBeLessThanOrEqual(105);
    }
  });

  it('blends two frames into one closed path with a point per sample', () => {
    const d = morphPathD(flat, frameCount, 3.5);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/[ML]/g)).toHaveLength(POINTS_PER_FRAME);
  });

  it('wraps from the last frame back to the first', () => {
    expect(() => morphPathD(flat, frameCount, frameCount - 0.5)).not.toThrow();
    expect(spinnerPathD(frameCount - 0.5)).toBe(morphPathD(flat, frameCount, frameCount - 0.5));
  });

  it('draws the same outline whether its frames were built whole or one at a time', () => {
    for (const phase of [0, 3.5, 17.99, 64.25, 125.9]) {
      expect(spinnerPathD(phase)).toBe(morphPathD(flat, frameCount, phase));
    }
    expect(morphFrame(40)).toEqual(
      flat.slice(40 * POINTS_PER_FRAME * 2, 41 * POINTS_PER_FRAME * 2),
    );
  });

  it('starts every frame at the point nearest the top of its shape', () => {
    for (let f = 0; f < frameCount; f += STEPS_PER_SEGMENT) {
      const pts = morphFrame(f);
      let cy = 0;
      for (let k = 0; k < POINTS_PER_FRAME; k++) cy += pts[k * 2 + 1]!;
      cy /= POINTS_PER_FRAME;
      expect(pts[1]!).toBeLessThan(cy);
    }
  });
});

describe('morph outline sampling', () => {
  const { flat, frameCount } = getMorphFrames();

  it('spaces the points of every frame evenly along the outline', () => {
    let worst = 0;
    for (let f = 0; f < frameCount; f++) {
      const gaps: number[] = [];
      const base = f * POINTS_PER_FRAME * 2;
      for (let k = 0; k < POINTS_PER_FRAME; k++) {
        const next = (k + 1) % POINTS_PER_FRAME;
        gaps.push(
          Math.hypot(
            flat[base + next * 2]! - flat[base + k * 2]!,
            flat[base + next * 2 + 1]! - flat[base + k * 2 + 1]!,
          ),
        );
      }
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      worst = Math.max(worst, Math.max(...gaps) / mean);
    }
    // Chords across a tight corner are shorter than the arc they span, so a little
    // spread is real; samples in the wrong unit spread by whole multiples.
    expect(worst).toBeLessThan(1.6);
  });
});

describe('the spinner on the DOM', () => {
  // One stub for the file: the loop is the page's, and a frame it asked for stays asked for.
  let frames: FrameRequestCallback[] = [];
  const step = (now: number) => {
    const queued = frames;
    frames = [];
    for (const f of queued) f(now);
  };
  beforeAll(() => {
    Object.assign(globalThis, {
      requestAnimationFrame: jest.fn((f: FrameRequestCallback) => {
        frames.push(f);
        return frames.length;
      }),
      cancelAnimationFrame: jest.fn(),
    });
  });
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('draws its first shape in the markup, before any animation frame runs', () => {
    const svg = spinnerGlyph(26);
    const d = svg.querySelector('path')!.getAttribute('d')!;
    expect(d).toBe(spinnerPathD(0));
    expect(svg.getAttribute('width')).toBe('26');
    expect(svg.getAttribute('viewBox')).toBe('0 0 100 100');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('morphs one shape into the next in 650 ms while it turns once every 5 s', () => {
    const svg = spinnerGlyph(24);
    document.body.appendChild(svg);
    const path = svg.querySelector('path')!;
    step(1000);
    step(1000 + MORPH_MS);
    // One morph: the next shape of the loop, a whole segment on, and 650/5000 of a turn.
    expect(path.getAttribute('d')).toBe(spinnerPathD(STEPS_PER_SEGMENT));
    expect(svg.style.transform).toBe(`rotate(${(MORPH_MS * 360) / ROTATION_MS}deg)`);
  });

  it('leaves the loop once it is taken off the page', () => {
    const svg = spinnerGlyph(24);
    document.body.appendChild(svg);
    step(0);
    step(16);
    const before = animatingSpinners();
    svg.remove();
    step(32);
    expect(animatingSpinners()).toBe(before - 1);
  });

  it('is what Loading draws: the accent spinner at its rung, an indeterminate progressbar', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    mount(() => m$tint(m$size(Loading(), 'lg'), 'danger'), root);
    const loading = root.querySelector<HTMLElement>('.bl-progress')!;
    expect(loading.getAttribute('role')).toBe('progressbar');
    expect(loading.className).toContain('bl-progress-spinner');
    expect(loading.className).toContain('bl-tone-danger');
    expect(loading.className).not.toContain('bl-tone-accent');
    expect(loading.querySelector('.bl-spinner')!.getAttribute('width')).toBe('44');
  });

  it('is what SpinnerIcon draws: 26 across unless sized, in the text colour unless tinted', () => {
    const root = document.createElement('div');
    mount(() => SpinnerIcon(), root);
    expect(root.querySelector('.bl-spinner')!.getAttribute('width')).toBe('26');
    const sized = document.createElement('div');
    mount(() => m$tint(m$size(SpinnerIcon(), 'sm'), 'onPrimary'), sized);
    expect(sized.querySelector('.bl-spinner')!.getAttribute('width')).toBe('16');
    expect(sized.querySelector<HTMLElement>('.bl-spinner-icon')!.style.color).toBe(
      'var(--primary-foreground)',
    );
  });

  it('takes a busy button content place, which stays (its size, its name) unseen under it', () => {
    const root = document.createElement('div');
    mount(() => m$loading(Button('Save'), true), root);
    const button = root.querySelector('button')!;
    expect(button.getAttribute('aria-busy')).toBe('');
    expect(button.classList.contains('bl-loading')).toBe(true);
    expect(button.querySelector('.bl-button-label')!.textContent).toBe('Save');
    expect(button.querySelector(':scope > .bl-button-spinner > .bl-spinner')).not.toBeNull();
  });
});
