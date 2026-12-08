// Frost measurement on two screenshots of the same screen a scroll apart, for the device scripts that compare a glass's frost with React
// Native's (`composer-blur-device.mjs`). A pill over a thread shows the thread under it blurred; scroll the thread up out of the pill and the
// same pixels are sharp above it. So the frosted region of the first capture is a function of the sharp pixels of the second: per colour
// channel `frosted = gain * gaussian(sigma, sharp) + offset`, where `gain` and `offset` are the tint over the blur. `fitFrost` finds the
// `sigma` (px) that leaves the least error and the tint it implies; `psnr` compares a capture's region with a reference.
//
// Pure functions over `{ width, height, data }` RGBA images (`scripts/visual-parity/png.mjs`), so they run in `node --test` with no device.

/** The vertical shift (px) that carries `a`'s content onto `b`'s: `a(x, y) = b(x, y - shift)`; the least mean squared luminance error. */
export function findShift(
  a,
  b,
  { minShift = 50, maxShift = 1000, top = 420, bottom = 1900, left = 60, right = 800 } = {},
) {
  const lum = (im, x, y) => {
    const k = (y * im.width + x) * 4;
    return 0.299 * im.data[k] + 0.587 * im.data[k + 1] + 0.114 * im.data[k + 2];
  };
  let best = { shift: 0, error: Infinity };
  for (let shift = minShift; shift <= maxShift; shift++) {
    let sum = 0;
    let n = 0;
    for (let y = Math.max(top + 30, shift + top + 1); y < bottom; y += 3) {
      for (let x = left; x < right; x += 5) {
        const d = lum(a, x, y) - lum(b, x, y - shift);
        sum += d * d;
        n++;
      }
    }
    if (n > 2000 && sum / n < best.error) best = { shift, error: sum / n };
  }
  return { shift: best.shift, rms: Math.sqrt(best.error) };
}

/** A separable gaussian blur of one channel (`sigma` in px; edges clamp). */
export function gaussian(channel, width, height, sigma) {
  if (sigma < 0.05) return channel;
  const radius = Math.ceil(sigma * 3.5);
  const kernel = new Float32Array(2 * radius + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++)
    sum += kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
  const across = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let i = -radius; i <= radius; i++)
        v += kernel[i + radius] * channel[y * width + Math.min(width - 1, Math.max(0, x + i))];
      across[y * width + x] = v;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let i = -radius; i <= radius; i++)
        v += kernel[i + radius] * across[Math.min(height - 1, Math.max(0, y + i)) * width + x];
      out[y * width + x] = v;
    }
  }
  return out;
}

/**
 * Fits `frosted(region of a) = gain * gaussian(sigma, sharp) + offset`, `sharp` being `b` shifted by `shift`. `region` is `{ x0, y0, x1, y1 }`
 * in `a`; the sharp source is read `pad` px around it. Tries every `sigmas` and every vertical `offsets` (a source that sits a few px off
 * shows as an offset other than 0); `channels` are the colour channels it fits (a content whose colour is one channel needs just that one).
 * @returns {{ sigma: number, error: number, offset: number, gains: number[], offsets: number[], curve: [number, number][] }}
 */
export function fitFrost(
  a,
  b,
  shift,
  region,
  { sigmas = range(0, 24, 0.5), offsets = [0], pad = 70, channels = [0, 1, 2] } = {},
) {
  const { x0, y0, x1, y1 } = region;
  const sx0 = x0 - pad;
  const sy0 = y0 - shift - pad - Math.max(...offsets.map(Math.abs));
  const sw = x1 - x0 + 2 * pad;
  const sh = y1 - y0 + 2 * pad + 2 * Math.max(...offsets.map(Math.abs));
  const sharp = [0, 1, 2].map((c) => {
    if (!channels.includes(c)) return null;
    const plane = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++)
        plane[y * sw + x] = b.data[((sy0 + y) * b.width + sx0 + x) * 4 + c];
    return plane;
  });
  const margin = Math.max(...offsets.map(Math.abs));
  let best = null;
  const curve = [];
  for (const sigma of sigmas) {
    const blurred = sharp.map((plane) => (plane ? gaussian(plane, sw, sh, sigma) : null));
    let bestHere = null;
    for (const offset of offsets) {
      let error = 0;
      let count = 0;
      const gains = [];
      const offs = [];
      for (const c of channels) {
        let sg = 0,
          sb = 0,
          sgg = 0,
          sgb = 0,
          m = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const g = blurred[c][(y - y0 + pad + margin + offset) * sw + (x - x0 + pad)];
            const f = a.data[(y * a.width + x) * 4 + c];
            sg += g;
            sb += f;
            sgg += g * g;
            sgb += g * f;
            m++;
          }
        }
        const denominator = m * sgg - sg * sg;
        const gain = denominator > 1e-6 ? (m * sgb - sg * sb) / denominator : 1;
        const off = (sb - gain * sg) / m;
        let e = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const d =
              gain * blurred[c][(y - y0 + pad + margin + offset) * sw + (x - x0 + pad)] +
              off -
              a.data[(y * a.width + x) * 4 + c];
            e += d * d;
          }
        }
        error += e;
        count += m;
        gains[c] = gain;
        offs[c] = off;
      }
      const rms = Math.sqrt(error / count);
      if (!bestHere || rms < bestHere.error)
        bestHere = { sigma, error: rms, offset, gains, offsets: offs };
    }
    curve.push([sigma, bestHere.error]);
    if (!best || bestHere.error < best.error) best = bestHere;
  }
  return { ...best, curve };
}

/**
 * The width of a blurred edge as a gaussian's sigma: `profile` is the values across one edge (a step the blur spread, from one plateau to
 * the other, `step` px apart). The distance between the 25% and 75% points is 1.349 sigma and between the 10% and 90% points 2.563; this
 * returns their mean. NaN when the profile does not cross those levels.
 */
export function edgeSigma(profile, step = 1) {
  const lo = profile[0];
  const hi = profile[profile.length - 1];
  const span = hi - lo;
  const at = (fraction) => {
    const level = lo + fraction * span;
    for (let i = 1; i < profile.length; i++) {
      const p = profile[i - 1];
      const q = profile[i];
      if ((p - level) * (q - level) <= 0 && p !== q) return (i - 1 + (level - p) / (q - p)) * step;
    }
    return NaN;
  };
  const inner = Math.abs(at(0.75) - at(0.25)) / 1.349;
  const outer = Math.abs(at(0.9) - at(0.1)) / 2.563;
  return (inner + outer) / 2;
}

/** The frosted look the fit describes, drawn over `b`'s sharp pixels: the reference a capture of the pill is compared with. */
export function frostedReference(b, shift, region, { sigma, gains, offsets }, pad = 70) {
  const { x0, y0, x1, y1 } = region;
  const sx0 = x0 - pad;
  const sy0 = y0 - shift - pad;
  const sw = x1 - x0 + 2 * pad;
  const sh = y1 - y0 + 2 * pad;
  const width = x1 - x0;
  const height = y1 - y0;
  const out = { width, height, data: new Uint8Array(width * height * 4) };
  for (let c = 0; c < 3; c++) {
    if (gains[c] === undefined) continue;
    const plane = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++)
        plane[y * sw + x] = b.data[((sy0 + y) * b.width + sx0 + x) * 4 + c];
    const blurred = gaussian(plane, sw, sh, sigma);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        out.data[(y * width + x) * 4 + c] = Math.max(
          0,
          Math.min(255, Math.round(gains[c] * blurred[(y + pad) * sw + x + pad] + offsets[c])),
        );
      }
    }
  }
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  return out;
}

/** Peak signal-to-noise ratio (dB) of two same-size images' colour channels; `Infinity` when equal. */
export function psnr(a, b) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a.data[i + c] - b.data[i + c];
      sum += d * d;
      n++;
    }
  }
  const mse = sum / n;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

/** The region of `image` (a `{ x0, y0, x1, y1 }`) as its own image. */
export function cropRegion(image, { x0, y0, x1, y1 }) {
  const width = x1 - x0;
  const height = y1 - y0;
  const out = { width, height, data: new Uint8Array(width * height * 4) };
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * image.width + x0) * 4;
    out.data.set(image.data.subarray(from, from + width * 4), y * width * 4);
  }
  return out;
}

function range(from, to, step) {
  const out = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
