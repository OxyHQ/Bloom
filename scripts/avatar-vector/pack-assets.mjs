/**
 * Content-addressed packing of the avatar vector assets.
 *
 * The 71 character assets share most of their geometry (the same head, the same eye
 * rig appear in many of them) and many animation tracks. Stored whole they weigh
 * 58 MB; stored once per distinct payload they weigh about half. Each asset file keeps
 * its small metadata and refers to its bulk payloads by hash:
 *
 *   part.geo          -> blobs/<hash>.json  { points, faces, delta0, delta1 }
 *   tracks[i][clip]   -> blobs/<hash>.json  the track of part i in that clip, or null (no payload)
 *
 * Format 2 (`format: 2`) stores each clip's track on its own, so a character drawn at rest loads
 * its `idle` tracks and not its `reaction` and `work` ones, nor the geometry of its `workOnly`
 * parts (the computer, hands and screens), until a gesture first plays. Format 1 kept the three
 * clips of a part in one payload. `readVectorAsset` reads all three formats, to repack.
 *
 * Format 3 stores each payload's numeric arrays (points, faces, blink deltas, every channel's
 * samples) as integers in one base64 `data` string, losslessly. The extracted numbers are decimals
 * of at most a few places, so each array keeps its `decimals` and every number is an integer N
 * with `N / 10 ** decimals` the same double JSON.parse gave. An array is split into columns (x, y
 * and z of a point; each element of a channel's sample), and each column keeps its smallest N,
 * `min`, and how many little-endian bytes (0 to 4) hold `N - min`:
 *
 *   points, faces, delta0, delta1   { rows, decimals, columns: [[min, bytes] x 3] }
 *   channel.samples                 { samples, decimals, columns: [[min, bytes] x width] }
 *
 * Everything else (a channel's short `value`) stays plain JSON beside them, in order, and the
 * column bytes follow each other in that order.
 *
 * Format 4 keeps the integers and the column order but stores each column as the steps between
 * its numbers (the first from 0), zigzagged and written as LEB128 varints, and compresses those
 * `size` bytes with `compressBytes`, a byte-level LZ77 that `vector-pack.ts` undoes with a copy
 * loop. A track's frames repeat, so most of it becomes back-references: 10.5 MB became 4.1 MB.
 *
 *   points, faces, delta0, delta1   { rows, decimals }
 *   channel.samples                 { samples, width, decimals }
 *   the blob                        { ...fields, size, data }
 *
 * Packing fails on a number that is not exact. `decodeBlob` reads format 3 too, to repack.
 *
 * `unpackVectorAsset` is the exact inverse of the packing and `decodeBlob` reads what `encodeBlob`
 * writes; `src/agent-avatar/vector-pack.ts` mirrors both. Run by `build-avatar-vector-assets.mjs`; also
 * runnable alone (`node pack-assets.mjs`), where it is idempotent. It also writes
 * `src/agent-avatar/catalog/<kind>-<id>.ts`, one lazy module per asset, so an app can import
 * (and therefore ship) only the assets it uses.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const GEOMETRY = ['points', 'faces', 'delta0', 'delta1'];
const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const wrap = (value) => JSON.stringify({ encoding: 'json', data: JSON.stringify(value) });

export const PACK_FORMAT = 4;
export const isPacked = (data) => Array.isArray(data.tracks);
const ROW = 3;
/** The numbers in one sample of each channel: one column each. */
const CHANNEL_WIDTHS = {
  translation: 3,
  rotation: 4,
  scale: 3,
  camera: 4,
  coverage: 4,
  matrix: 16,
  parameters: 4,
  reference: 4,
};
/** Decimal places in the shortest text of `n` (`1e-7` has 7). */
function decimalsOf(n) {
  const [mantissa, exponent = '0'] = String(n).split('e');
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}

/** Zigzag: a signed integer as an unsigned one, small either way (0, -1, 1, -2 -> 0, 1, 2, 3). */
const zigzag = (n) => (n >= 0 ? 2 * n : -2 * n - 1);
const unzigzag = (z) => (z % 2 ? -(z + 1) / 2 : z / 2);
/** Appends `n` (a safe unsigned integer) as LEB128: seven bits a byte, low first. */
function writeVarint(bytes, n) {
  while (n >= 128) {
    bytes.push((n % 128) + 128);
    n = Math.floor(n / 128);
  }
  bytes.push(n);
}

/** The shortest match `compressBytes` refers back to; shorter runs stay literal. */
export const MIN_MATCH = 4;
const MATCH_TRIES = 256;

/**
 * Byte-level LZ77 (no entropy coding, so `vector-pack.ts` undoes it with a copy loop): a stream of
 * `literals` (varint), that many bytes, then, unless the input ended, a match `length - MIN_MATCH`
 * and `distance` (varints) copying `length` bytes from `distance` back, possibly overlapping.
 * Deterministic: hash chains of four-byte keys, longest match of the last `MATCH_TRIES`, one step
 * of lazy matching.
 */
export function compressBytes(input) {
  const out = [];
  const head = new Map();
  const previous = new Int32Array(input.length).fill(-1);
  const key = (p) => input[p] + input[p + 1] * 256 + input[p + 2] * 65536 + input[p + 3] * 16777216;
  const insert = (p) => {
    if (p + MIN_MATCH > input.length) return;
    const k = key(p);
    previous[p] = head.get(k) ?? -1;
    head.set(k, p);
  };
  const longest = (p) => {
    let best = 0;
    let distance = 0;
    if (p + MIN_MATCH > input.length) return { best, distance };
    let candidate = head.get(key(p)) ?? -1;
    for (let tries = MATCH_TRIES; candidate >= 0 && tries > 0; tries--) {
      let length = 0;
      while (p + length < input.length && input[candidate + length] === input[p + length]) length++;
      if (length > best) {
        best = length;
        distance = p - candidate;
      }
      candidate = previous[candidate];
    }
    return { best, distance };
  };
  let literalStart = 0;
  let p = 0;
  while (p < input.length) {
    const here = longest(p);
    if (here.best >= MIN_MATCH && longest(p + 1).best <= here.best) {
      writeVarint(out, p - literalStart);
      for (let i = literalStart; i < p; i++) out.push(input[i]);
      writeVarint(out, here.best - MIN_MATCH);
      writeVarint(out, here.distance);
      for (let i = 0; i < here.best; i++) insert(p + i);
      p += here.best;
      literalStart = p;
    } else {
      insert(p);
      p++;
    }
  }
  if (literalStart < input.length) {
    writeVarint(out, input.length - literalStart);
    for (let i = literalStart; i < input.length; i++) out.push(input[i]);
  }
  return Buffer.from(out);
}

/** The bytes `compressBytes` was given; `size` is their count. */
export function decompressBytes(input, size) {
  const out = Buffer.alloc(size);
  let i = 0;
  let o = 0;
  const read = () => {
    let n = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = input[i++];
      n += (byte % 128) * scale;
      if (byte < 128) return n;
    }
  };
  while (i < input.length) {
    for (let n = read(); n > 0; n--) out[o++] = input[i++];
    if (i >= input.length) break;
    const length = read() + MIN_MATCH;
    let from = o - read();
    for (let n = length; n > 0; n--) out[o++] = out[from++];
  }
  if (o !== size) throw new Error('Vector payload: wrong size');
  return out;
}

/** Encodes one payload (a part's geometry or one clip's track) in format 4. */
export function encodeBlob(value) {
  const bytes = [];
  const encode = (numbers, width, where) => {
    if (numbers.length % width)
      throw new Error(`${where}: ${numbers.length} is not rows of ${width}`);
    let decimals = 0;
    for (const n of numbers) {
      if (!Number.isFinite(n)) throw new Error(`${where}: ${n} is not a finite number`);
      if (Object.is(n, -0)) throw new Error(`${where}: -0 would come back as 0`);
      decimals = Math.max(decimals, decimalsOf(n));
    }
    const scale = 10 ** decimals;
    const integers = numbers.map((n) => {
      const integer = Math.round(n * scale);
      if (!Number.isSafeInteger(integer) || !Object.is(integer / scale, n))
        throw new Error(`${where}: ${n} is not exact at ${decimals} decimals`);
      return integer;
    });
    for (let c = 0; c < width; c++) {
      let previous = 0;
      for (let i = c; i < integers.length; i += width) {
        const z = zigzag(integers[i] - previous);
        if (!Number.isSafeInteger(z)) throw new Error(`${where}: a step of ${z} is not safe`);
        writeVarint(bytes, z);
        previous = integers[i];
      }
    }
    return { decimals };
  };
  const blob = {};
  for (const [key, field] of Object.entries(value)) {
    if (key === 'size' || key === 'data') throw new Error(`${key}: a payload field the blob uses`);
    if (Array.isArray(field)) {
      for (const row of field)
        if (row.length !== ROW) throw new Error(`${key}: a row of ${row.length}, not ${ROW}`);
      blob[key] = { rows: field.length, ...encode(field.flat(), ROW, key) };
    } else if (Array.isArray(field?.samples)) {
      const width = CHANNEL_WIDTHS[key];
      if (!width) throw new Error(`${key}: a channel of unknown width`);
      if (Object.keys(field).length !== 1) throw new Error(`${key}: samples beside other fields`);
      blob[key] = { samples: field.samples.length, width, ...encode(field.samples, width, key) };
    } else blob[key] = field;
  }
  return {
    ...blob,
    size: bytes.length,
    data: compressBytes(Buffer.from(bytes)).toString('base64'),
  };
}

/**
 * The payload a blob holds; `vector-pack.ts` decodes format 4 the same way at runtime. Format 3
 * (each column `[min, bytes]`, the bytes uncompressed) is read too, to repack.
 */
export function decodeBlob({ data, size, ...fields }) {
  const format3 = size === undefined;
  const bytes = format3
    ? Buffer.from(data, 'base64')
    : decompressBytes(Buffer.from(data, 'base64'), size);
  let at = 0;
  const readVarint = () => {
    let n = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = bytes[at++];
      n += (byte % 128) * scale;
      if (byte < 128) return n;
    }
  };
  const decode = (count, { decimals, columns, width = ROW }) => {
    const values = new Array(count);
    if (format3)
      columns.forEach(([min, size], c) => {
        for (let i = c; i < count; i += columns.length, at += size)
          values[i] = (min + (size ? bytes.readUIntLE(at, size) : 0)) / 10 ** decimals;
      });
    else
      for (let c = 0; c < width; c++) {
        let integer = 0;
        for (let i = c; i < count; i += width) {
          integer += unzigzag(readVarint());
          values[i] = integer / 10 ** decimals;
        }
      }
    return values;
  };
  const payload = {};
  for (const [key, field] of Object.entries(fields)) {
    if (typeof field?.rows === 'number') {
      const values = decode(field.rows * ROW, field);
      payload[key] = Array.from({ length: field.rows }, (_, r) =>
        values.slice(r * ROW, r * ROW + ROW),
      );
    } else if (typeof field?.samples === 'number')
      payload[key] = { samples: decode(field.samples, field) };
    else payload[key] = field;
  }
  if (at !== bytes.length) throw new Error('Vector payload: bytes left over');
  return payload;
}

/** The text of a payload's blob file; fails unless it decodes to exactly `value`. */
export function blobText(value) {
  const text = JSON.stringify(encodeBlob(value));
  assert.deepStrictEqual(decodeBlob(JSON.parse(text)), value, 'Vector payload: packing is lossy');
  return text;
}

/** @returns {{ packed: object, blobs: Map<string, string> }} the asset and its blobs' text */
export function packVectorAsset(data) {
  const blobs = new Map();
  const put = (value) => {
    const text = blobText(value);
    const hash = hashOf(text);
    blobs.set(hash, text);
    return hash;
  };
  const clipNames = Object.keys(data.clips);
  const parts = data.parts.map((part, index) => {
    const geometry = {};
    const rest = {};
    for (const [key, value] of Object.entries(part)) {
      if (GEOMETRY.includes(key)) geometry[key] = value;
      else rest[key] = value;
    }
    const tracks = {};
    for (const name of clipNames) {
      const track = data.clips[name].parts[index] ?? null;
      tracks[name] = track === null ? null : put(track);
    }
    return { part: { ...rest, geo: put(geometry) }, tracks };
  });
  const clips = {};
  for (const name of clipNames) {
    const { parts: _parts, ...head } = data.clips[name];
    clips[name] = head;
  }
  const { parts: _parts, clips: _clips, ...top } = data;
  return {
    packed: {
      ...top,
      format: PACK_FORMAT,
      parts: parts.map((p) => p.part),
      clips,
      tracks: parts.map((p) => p.tracks),
    },
    blobs,
  };
}

/** @param {(hash: string) => object} readBlob */
export function unpackVectorAsset(packed, readBlob) {
  const { parts, clips, tracks, format: _format, ...top } = packed;
  // Format 1: one payload per part holding every clip's track.
  const legacy = typeof tracks[0] === 'string';
  const trackSets = tracks.map((entry) =>
    legacy
      ? readBlob(entry)
      : Object.fromEntries(
          Object.entries(entry).map(([name, hash]) => [
            name,
            hash === null ? null : readBlob(hash),
          ]),
        ),
  );
  return {
    ...top,
    parts: parts.map(({ geo, ...part }) => ({ ...part, ...readBlob(geo) })),
    clips: Object.fromEntries(
      Object.entries(clips).map(([name, head]) => [
        name,
        { ...head, parts: trackSets.map((set) => set[name] ?? null) },
      ]),
    ),
  };
}

export const blobHashes = (packed) => [
  ...new Set([
    ...packed.parts.map((p) => p.geo),
    ...packed.tracks.flatMap((entry) =>
      typeof entry === 'string' ? [entry] : Object.values(entry).filter((hash) => hash !== null),
    ),
  ]),
];

/** Reads an asset file from `directory` in its full form, packed (format 1 to 4) or not. */
export function readVectorAsset(directory, file) {
  const data = JSON.parse(JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8')).data);
  if (!isPacked(data)) return data;
  return unpackVectorAsset(data, (hash) => {
    const blob = JSON.parse(fs.readFileSync(path.join(directory, 'blobs', `${hash}.json`), 'utf8'));
    return data.format >= 3 ? decodeBlob(blob) : JSON.parse(blob.data);
  });
}

const idKey = (id) => JSON.stringify(id);

/** Packs every asset the manifest lists and rewrites the lazy `catalog/` modules. */
export function packVectorAssets(root) {
  const directory = path.join(root, 'src/agent-avatar/vector-assets');
  const catalog = path.join(root, 'src/agent-avatar/catalog');
  const manifestPath = path.join(directory, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const full = manifest.files.map((record) => ({
    record,
    data: readVectorAsset(directory, record.file),
  }));
  fs.rmSync(path.join(directory, 'blobs'), { recursive: true, force: true });
  fs.mkdirSync(catalog, { recursive: true });
  for (const file of fs.readdirSync(catalog))
    if (/^(shape|eyes|eyewear|accessory|template)-.+\.ts$/.test(file))
      fs.rmSync(path.join(catalog, file));
  fs.mkdirSync(path.join(directory, 'blobs'), { recursive: true });
  const allBlobs = {};
  for (const { record, data } of full) {
    const { packed, blobs } = packVectorAsset(data);
    for (const [hash, text] of blobs) {
      if (allBlobs[hash]) continue;
      fs.writeFileSync(path.join(directory, 'blobs', `${hash}.json`), text);
      allBlobs[hash] = { bytes: Buffer.byteLength(text), gzipBytes: gzipSync(text).length };
    }
    const text = wrap(packed);
    fs.writeFileSync(path.join(directory, record.file), text);
    record.bytes = Buffer.byteLength(text);
    record.gzipBytes = gzipSync(text).length;
    record.blobs = blobHashes(packed);
    record.parts = packed.parts.length;
    const module = record.file.replace(/\.json$/, '');
    fs.writeFileSync(
      path.join(catalog, `${module}.ts`),
      [
        '// Generated by scripts/avatar-vector/pack-assets.mjs. Do not edit by hand.',
        `import { packedVectorAsset } from '../vector-pack';`,
        '',
        `/** ${record.kind} ${idKey(record.id)}: lazy, ${record.blobs.length} shared payloads. */`,
        'export default packedVectorAsset(',
        `  () => import('../vector-assets/${record.file}'),`,
        '  {',
        ...record.blobs.map(
          (hash) =>
            `    ${JSON.stringify(hash)}: () => import('../vector-assets/blobs/${hash}.json'),`,
        ),
        '  },',
        ');',
        '',
      ].join('\n'),
    );
  }
  // Emit what Biome would write, so regenerating changes nothing but the data.
  spawnSync(path.join(root, 'node_modules/.bin/biome'), ['format', '--write', catalog], {
    cwd: root,
    stdio: 'inherit',
  });
  manifest.blobs = allBlobs;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { assets: full.length, blobs: Object.keys(allBlobs).length };
}

if (
  process.argv[1] &&
  import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href
) {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  console.log('Packed', packVectorAssets(root));
}
