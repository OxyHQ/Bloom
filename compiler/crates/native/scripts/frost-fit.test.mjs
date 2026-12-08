// `node --test crates/native/scripts/frost-fit.test.mjs`: the frost measurement recovers a known blur from synthetic captures.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeSigma, findShift, fitFrost, frostedReference, gaussian, psnr } from './frost-fit.mjs';

const W = 200;
const H = 600;
/** A page of aperiodic green bars (the green channel carries them) as an RGBA image. */
function page() {
  const image = { width: W, height: H, data: new Uint8Array(W * H * 4) };
  let y = 0;
  let k = 0;
  while (y < H) {
    const h = 7 + ((k * 37) % 11);
    const on = k % 2 === 0;
    for (let yy = y; yy < Math.min(H, y + h); yy++)
      for (let x = 0; x < W; x++) image.data.set([20, on ? 250 : 20, 0, 255], (yy * W + x) * 4);
    y += h;
    k++;
  }
  return image;
}
/** `scene` with a pill over `rows` showing `sigma`-blurred pixels of its own (gain, offset): what a frosted glass draws. */
function withPill(scene, rows, sigma, gain, offset) {
  const out = { ...scene, data: scene.data.slice() };
  const plane = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) plane[i] = scene.data[i * 4 + 1];
  const blurred = gaussian(plane, W, H, sigma);
  for (let y = rows[0]; y < rows[1]; y++)
    for (let x = 0; x < W; x++)
      out.data[(y * W + x) * 4 + 1] = Math.round(gain * blurred[y * W + x] + offset);
  return out;
}
/** `scene` moved up by `by` px: the page after a scroll. */
function scrolled(scene, by) {
  const out = { ...scene, data: new Uint8Array(scene.data.length) };
  for (let y = 0; y < H - by; y++)
    out.data.set(scene.data.subarray((y + by) * W * 4, (y + by + 1) * W * 4), y * W * 4);
  return out;
}

test('findShift recovers how far the page scrolled', () => {
  const a = page();
  const b = scrolled(a, 137);
  const { shift, rms } = findShift(a, b, {
    top: 0,
    bottom: 440,
    left: 10,
    right: 190,
    minShift: 20,
    maxShift: 200,
  });
  assert.equal(shift, 137);
  assert.ok(rms < 0.01);
});

test('fitFrost recovers the sigma and the tint of a frosted region', () => {
  const sharp = page();
  const before = withPill(sharp, [300, 380], 8, 0.7, 40);
  // The page scrolled: the sharp bars above the pill show the pixels it blurred.
  const original = scrolled(sharp, 200);
  const fit = fitFrost(
    before,
    original,
    200,
    { x0: 20, y0: 310, x1: 180, y1: 370 },
    { sigmas: [4, 6, 8, 10, 12], channels: [1] },
  );
  assert.equal(fit.sigma, 8);
  assert.ok(Math.abs(fit.gains[1] - 0.7) < 0.02, `${fit.gains[1]}`);
  assert.ok(Math.abs(fit.offsets[1] - 40) < 3, `${fit.offsets[1]}`);
});

test('frostedReference reproduces the capture it was fitted on', () => {
  const sharp = page();
  const before = withPill(sharp, [300, 380], 8, 0.7, 40);
  const original = scrolled(sharp, 200);
  const region = { x0: 20, y0: 310, x1: 180, y1: 370 };
  const fit = fitFrost(before, original, 200, region, { sigmas: [8], channels: [1] });
  const reference = frostedReference(original, 200, region, {
    sigma: 8,
    gains: [undefined, fit.gains[1]],
    offsets: [undefined, fit.offsets[1]],
  });
  let worst = 0;
  for (let y = 0; y < reference.height; y++)
    for (let x = 0; x < reference.width; x++) {
      worst = Math.max(
        worst,
        Math.abs(
          reference.data[(y * reference.width + x) * 4 + 1] -
            before.data[((y + region.y0) * W + x + region.x0) * 4 + 1],
        ),
      );
    }
  assert.ok(worst <= 2, `worst ${worst}`);
});

test('edgeSigma reads a blurred step', () => {
  const step = new Float32Array(400).map((_, i) => (i < 200 ? 0 : 100));
  const blurred = gaussian(step, 400, 1, 8);
  const profile = Array.from(blurred.subarray(150, 250));
  const sigma = edgeSigma(profile);
  assert.ok(Math.abs(sigma - 8) < 0.6, `${sigma}`);
});

test('psnr of equal images is infinite and falls with the error', () => {
  const a = page();
  assert.equal(psnr(a, a), Infinity);
  const b = { ...a, data: a.data.slice() };
  b.data[1] += 10;
  assert.ok(psnr(a, b) > 40);
});
