import fs from 'node:fs';
import path from 'node:path';
import { decodeBlob, type VectorBlob } from '../vector-pack';

/**
 * Every payload Bloom ships (pack format 4, scripts/avatar-vector/pack-assets.mjs) decodes, through
 * the runtime decoder, to exactly the integers its bytes hold: the LZ77 stream is undone and each
 * number is the previous one in its column plus a zigzag LEB128 step, divided by `10 ** decimals`,
 * read here a second way. `scripts/test-avatar-vector-pack.mjs` repacks the shipped data byte for
 * byte, and `vector-pack-frames.test.ts` compares it with the JSON pack it came from.
 */
const directory = path.join(__dirname, '../vector-assets');
const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8')) as {
  blobs: Record<string, unknown>;
};
type Field = { rows?: number; samples?: number; width?: number; decimals: number };

/** The packer's LZ77, undone with Buffers, independently of vector-pack.ts. */
function inflate(input: Buffer, size: number): Buffer {
  const out = Buffer.alloc(size);
  let i = 0;
  let o = 0;
  const varint = () => {
    let n = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = input[i++]!;
      n += (byte % 128) * scale;
      if (byte < 128) return n;
    }
  };
  while (i < input.length) {
    const literals = varint();
    input.copy(out, o, i, i + literals);
    i += literals;
    o += literals;
    if (i >= input.length) break;
    const length = varint() + 4;
    const distance = varint();
    for (let k = 0; k < length; k++, o++) out[o] = out[o - distance]!;
  }
  expect(o).toBe(size);
  return out;
}

it('decodes every shipped payload to the integers its bytes hold', () => {
  let numbers = 0;
  for (const hash of Object.keys(manifest.blobs)) {
    const blob = JSON.parse(
      fs.readFileSync(path.join(directory, 'blobs', `${hash}.json`), 'utf8'),
    ) as VectorBlob;
    const bytes = inflate(Buffer.from(blob.data, 'base64'), blob.size);
    const payload = decodeBlob(blob);
    let at = 0;
    const step = () => {
      let z = 0;
      for (let scale = 1; ; scale *= 128) {
        const byte = bytes[at++]!;
        z += (byte % 128) * scale;
        if (byte < 128) return z % 2 ? -(z + 1) / 2 : z / 2;
      }
    };
    for (const [key, raw] of Object.entries(blob)) {
      if (key === 'data' || key === 'size') continue;
      const field = raw as Field;
      if (field.rows === undefined && field.samples === undefined) {
        expect(payload[key]).toEqual(raw);
        continue;
      }
      const decoded =
        field.rows === undefined
          ? (payload[key] as { samples: number[] }).samples
          : (payload[key] as number[][]).flat();
      expect(decoded).toHaveLength((field.rows ?? 0) * 3 + (field.samples ?? 0));
      const width = field.rows === undefined ? field.width! : 3;
      for (let c = 0; c < width; c++) {
        let integer = 0;
        for (let i = c; i < decoded.length; i += width) {
          integer += step();
          if (decoded[i] !== integer / 10 ** field.decimals)
            throw new Error(
              `${hash}/${key}[${i}]: ${decoded[i]} is not ${integer} / 1e${field.decimals}`,
            );
          numbers++;
        }
      }
    }
    expect(at).toBe(bytes.length);
  }
  expect(numbers).toBeGreaterThan(4_000_000);
});

it('refuses a payload whose bytes do not add up', () => {
  // One literal byte (a zero step), then a match reaching before the start.
  expect(() =>
    decodeBlob({ points: { rows: 1, decimals: 0 }, size: 3, data: btoa('\x01\x00\x00\x05') }),
  ).toThrow('corrupt');
  expect(() =>
    decodeBlob({ points: { rows: 1, decimals: 0 }, size: 4, data: btoa('\x03\x00\x00\x00') }),
  ).toThrow('wrong size');
});
