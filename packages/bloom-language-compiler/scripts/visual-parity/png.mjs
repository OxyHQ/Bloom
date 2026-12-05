// A small PNG codec and image comparison, so the parity harness needs no package: decode (8-bit grey, RGB, RGBA,
// palette; not interlaced: what Chrome, Playwright and `screencap` write), encode (RGBA), crop, and the comparison.
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** @returns {{ width: number, height: number, data: Uint8Array }} RGBA, 4 bytes a pixel. */
export function decode(buffer) {
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  let at = 8;
  let header;
  let palette;
  const idat = [];
  while (at < buffer.length) {
    const length = buffer.readUInt32BE(at);
    const type = buffer.toString('latin1', at + 4, at + 8);
    const body = buffer.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        depth: body[8],
        color: body[9],
        interlace: body[12],
      };
    } else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (!header || header.depth !== 8 || header.interlace !== 0)
    throw new Error('only 8-bit, not interlaced PNGs');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.color];
  if (!channels) throw new Error(`PNG colour type ${header.color}`);
  const stride = header.width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const rows = Buffer.alloc(stride * header.height);
  for (let y = 0; y < header.height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[y * stride + x - channels] : 0;
      const up = y > 0 ? rows[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? rows[(y - 1) * stride + x - channels] : 0;
      let value = line[x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      rows[y * stride + x] = value & 255;
    }
  }
  const data = new Uint8Array(header.width * header.height * 4);
  for (let i = 0; i < header.width * header.height; i++) {
    const o = i * 4;
    const s = i * channels;
    if (header.color === 6) data.set(rows.subarray(s, s + 4), o);
    else if (header.color === 2) data.set([rows[s], rows[s + 1], rows[s + 2], 255], o);
    else if (header.color === 0) data.set([rows[s], rows[s], rows[s], 255], o);
    else if (header.color === 4) data.set([rows[s], rows[s], rows[s], rows[s + 1]], o);
    else
      data.set([palette[rows[s] * 3], palette[rows[s] * 3 + 1], palette[rows[s] * 3 + 2], 255], o);
  }
  return { width: header.width, height: header.height, data };
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc(buffer) {
  let c = -1;
  for (const byte of buffer) c = CRC[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

export function encode({ width, height, data }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(
      raw,
      y * (width * 4 + 1) + 1,
    );
  }
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function crop(image, x, y, width, height) {
  const out = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * image.width + x) * 4;
    out.set(image.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { width, height, data: out };
}

/**
 * Compares two images over the area both have (the top left): the share of pixels where some channel differs by
 * more than `tolerance` (0 to 255), the mean absolute error (0 to 1), and the image of the difference.
 */
export function compare(a, b, tolerance = 24) {
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const diff = new Uint8Array(width * height * 4);
  let different = 0;
  let error = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * a.width + x) * 4;
      const j = (y * b.width + x) * 4;
      const o = (y * width + x) * 4;
      let worst = 0;
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(a.data[i + c] - b.data[j + c]);
        worst = Math.max(worst, d);
        error += d;
      }
      if (worst > tolerance) {
        different++;
        diff.set([255, 0, 64, 255], o);
      } else {
        // What agrees, faded, so what does not stands out over it.
        const grey = Math.round(a.data[i] * 0.3 + a.data[i + 1] * 0.59 + a.data[i + 2] * 0.11);
        diff.set(
          [255 - (255 - grey) * 0.25, 255 - (255 - grey) * 0.25, 255 - (255 - grey) * 0.25, 255],
          o,
        );
      }
    }
  }
  return {
    width,
    height,
    sizeMismatch: a.width !== b.width || a.height !== b.height,
    percent: (different / (width * height)) * 100,
    meanError: error / (width * height * 3 * 255),
    image: { width, height, data: diff },
  };
}

/** Side by side with a gutter: left, right, and the difference. */
export function sideBySide(images, gutter = 8) {
  const height = Math.max(...images.map((i) => i.height));
  const width = images.reduce((sum, i) => sum + i.width, 0) + gutter * (images.length - 1);
  const data = new Uint8Array(width * height * 4).fill(255);
  let x0 = 0;
  for (const image of images) {
    for (let y = 0; y < image.height; y++) {
      data.set(
        image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4),
        (y * width + x0) * 4,
      );
    }
    x0 += image.width + gutter;
  }
  return { width, height, data };
}

/** The image at another size (bilinear), so a capture made at one density is set beside another's. */
export function resize(image, width, height) {
  if (image.width === width && image.height === height) return image;
  const data = new Uint8Array(width * height * 4);
  const sx = image.width / width;
  const sy = image.height / height;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(image.height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(image.height - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(image.width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(image.width - 1, x0 + 1);
      const wx = fx - x0;
      for (let c = 0; c < 4; c++) {
        const top =
          image.data[(y0 * image.width + x0) * 4 + c] * (1 - wx) +
          image.data[(y0 * image.width + x1) * 4 + c] * wx;
        const bottom =
          image.data[(y1 * image.width + x0) * 4 + c] * (1 - wx) +
          image.data[(y1 * image.width + x1) * 4 + c] * wx;
        data[(y * width + x) * 4 + c] = Math.round(top * (1 - wy) + bottom * wy);
      }
    }
  }
  return { width, height, data };
}
