/**
 * @jest-environment jsdom
 *
 * `MediaRender.transcode` on the web (`stdlib/Bloom/media-render.ts`): the size a video is encoded again at (Android's `transcodeSize`
 * is the same), and none where the browser cannot record (jsdom has no `MediaRecorder`).
 */
import { mediaTranscode, transcodeSize } from '../../stdlib/Bloom/media-render';

describe('transcodeSize', () => {
  it.each([
    // A phone's 1080p, landscape and upright, down to 720p.
    [1920, 1080, 720, [1280, 720]],
    [1080, 1920, 720, [720, 1280]],
    // 4K down to 1080p.
    [3840, 2160, 1080, [1920, 1080]],
    // Square.
    [1440, 1440, 720, [720, 720]],
    // Already small enough: never sized up, kept as it is.
    [640, 360, 720, [640, 360]],
    [1280, 720, 720, [1280, 720]],
    [720, 1280, 1080, [720, 1280]],
    // Odd sides come out even.
    [1081, 1921, 4000, [1080, 1920]],
    [1000, 563, 360, [638, 360]],
    // An odd cap: the short side comes out even, below it.
    [1920, 1080, 721, [1282, 720]],
    // No cap (0): its own size, even.
    [1919, 1079, 0, [1918, 1078]],
    // A sliver keeps at least 2 pixels.
    [4000, 3, 1, [1332, 2]],
  ])('%i × %i capped at %i is %j', (width, height, cap, expected) => {
    expect(transcodeSize(width, height, cap)).toEqual(expected);
  });

  it('keeps the aspect within a pixel', () => {
    for (const [width, height] of [
      [1920, 1080],
      [1080, 1920],
      [1366, 768],
      [2160, 3840],
      [1000, 750],
    ] as const) {
      const [w, h] = transcodeSize(width, height, 480);
      expect(Math.min(w, h)).toBe(480);
      expect(Math.abs(w / h - width / height) * Math.min(w, h)).toBeLessThan(2);
    }
  });
});

describe('mediaTranscode', () => {
  it('gives none where the browser records nothing', async () => {
    expect((globalThis as { MediaRecorder?: unknown }).MediaRecorder).toBeUndefined();
    await expect(mediaTranscode('blob:video', 720, 2_500_000, () => {})).resolves.toEqual([]);
  });

  it('gives none without a video', async () => {
    await expect(mediaTranscode('', 720, 2_500_000, () => {})).resolves.toEqual([]);
  });
});
