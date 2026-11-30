import type { VectorAction, VectorData } from './vector-types';

/** Every clip an asset carries; what an asset import loads when it is not told otherwise. */
export const VECTOR_ACTIONS: readonly VectorAction[] = ['idle', 'reaction', 'work'];

/**
 * One lazily loaded vector asset: resolves to the data of a shape, eyes, eyewear, accessory or
 * template. Given `clips`, it loads only those clips' tracks, and the geometry of a `workOnly`
 * part only when `work` is among them; every other clip keeps its duration and draws nothing
 * (`null` tracks). Without `clips` it loads them all, as before.
 */
export type VectorAssetImport = (
  clips?: readonly VectorAction[],
) => Promise<{ default: VectorData }>;
/** An asset's JSON module as bundlers deliver it: its small metadata as one string. */
type Encoded = { default: { data: string } };
/**
 * A payload's JSON module (pack format 4): bundlers turn it into an object literal, so its header
 * fields arrive as values and its numbers as one compressed base64 `data` string of `size` bytes,
 * which `decodeBlob` reads. Nothing in it is parsed as JSON at runtime.
 */
export type VectorBlob = { data: string; size: number } & Record<string, unknown>;
type BlobModule = { default: VectorBlob };
type Payload = Record<string, unknown>;
type PackedAsset = {
  format?: number;
  parts: ({ geo: string; workOnly?: boolean } & Record<string, unknown>)[];
  clips: Record<string, Record<string, unknown>>;
  /** Format 2 on: each part's track hash per clip (`null`: no track in that clip). */
  tracks: Record<string, string | null>[];
} & Record<string, unknown>;
/**
 * A numeric array's header: `rows` of three numbers, or a channel's count of `samples` in rows of
 * `width`. Its numbers are integers divided by `10 ** decimals`, stored column after column (x, y,
 * z of a point; each element of a sample), each column as the steps from one number to the next.
 */
type Field = { rows?: number; samples?: number; width?: number; decimals: number };

const ROW = 3;
/** The shortest match the packer refers back to (`MIN_MATCH` in pack-assets.mjs). */
const MIN_MATCH = 4;

/**
 * Undoes the packer's LZ77 (scripts/avatar-vector/pack-assets.mjs, `compressBytes`): `literals`
 * (a varint) bytes as they are, then, unless the input ended, a match `length - MIN_MATCH` and
 * `distance` (varints) copying from that far back. It has no entropy coding, so this is a copy loop.
 */
function decompress(data: string, size: number): Uint8Array {
  const input = atob(data);
  const out = new Uint8Array(size);
  let i = 0;
  let o = 0;
  const read = () => {
    let byte = input.charCodeAt(i++);
    let n = byte & 127;
    for (let scale = 128; byte > 127; scale *= 128) {
      byte = input.charCodeAt(i++);
      n += (byte & 127) * scale;
    }
    return n;
  };
  while (i < input.length) {
    for (let n = read(); n > 0; n--) out[o++] = input.charCodeAt(i++);
    if (i >= input.length) break;
    const length = read() + MIN_MATCH;
    let from = o - read();
    if (from < 0 || o + length > size) throw new Error('Vector payload: corrupt');
    for (let n = length; n > 0; n--) out[o++] = out[from++]!;
  }
  if (o !== size) throw new Error('Vector payload: wrong size');
  return out;
}

/**
 * The payload a blob holds, exactly as the extractor wrote it: `number[][]` rows for points, faces
 * and deltas, `number[]` for a channel's samples (see scripts/avatar-vector/pack-assets.mjs, which
 * this mirrors). An integer divided by a power of ten is the double JSON.parse gives its decimal.
 *
 * Decoding is a copy loop to undo the compression (`atob` is native on Hermes and in browsers),
 * then one pass over the bytes: each number is the one before it in its column plus a zigzag
 * LEB128 step. On Hermes that costs about what format 3's fixed-width columns did (docs/agent-avatar.mdx).
 */
export function decodeBlob({ data, size, ...fields }: VectorBlob): Payload {
  const bytes = decompress(data, size);
  let at = 0;
  /** `count` numbers in rows of `width`, column after column, from byte `at`. */
  const decode = (count: number, width: number, decimals: number) => {
    const scale = 10 ** decimals;
    const values: number[] = new Array(count);
    for (let c = 0; c < width; c++) {
      let integer = 0;
      for (let i = c; i < count; i += width) {
        let byte = bytes[at++]!;
        let z = byte & 127;
        for (let shift = 128; byte > 127; shift *= 128) {
          byte = bytes[at++]!;
          z += (byte & 127) * shift;
        }
        integer += z % 2 ? -(z + 1) / 2 : z / 2;
        values[i] = integer / scale;
      }
    }
    return values;
  };
  const payload: Payload = {};
  for (const [key, raw] of Object.entries(fields)) {
    const field = raw as Field | null;
    if (typeof field?.rows === 'number') {
      const values = decode(field.rows * ROW, ROW, field.decimals);
      const rows: number[][] = new Array(field.rows);
      for (let r = 0, i = 0; r < field.rows; r++, i += ROW)
        rows[r] = [values[i]!, values[i + 1]!, values[i + 2]!];
      payload[key] = rows;
    } else if (typeof field?.samples === 'number')
      payload[key] = { samples: decode(field.samples, field.width!, field.decimals) };
    else payload[key] = raw;
  }
  if (at !== bytes.length) throw new Error('Vector payload: bytes left over');
  return payload;
}

/** A `workOnly` part's geometry when `work` is not loaded: it is drawn in no other clip. */
const NO_GEOMETRY = { points: [], faces: [] };

/**
 * Rebuilds an asset from its packed form (see scripts/avatar-vector/pack-assets.mjs). Each
 * distinct geometry and per-clip track payload is a module of its own, shared by every asset that
 * uses it, so importing one asset links only the payloads that asset refers to, and loading it at
 * rest fetches only its `idle` tracks and the geometry those draw.
 */
export function packedVectorAsset(
  asset: () => Promise<Encoded>,
  blobs: Record<string, () => Promise<BlobModule>>,
): VectorAssetImport {
  return async (clips = VECTOR_ACTIONS) => {
    const wanted = new Set(clips);
    const packed = JSON.parse((await asset()).default.data) as PackedAsset;
    const read = async (hash: string) => decodeBlob((await blobs[hash]!()).default);
    const [geometry, tracks] = await Promise.all([
      Promise.all(
        packed.parts.map((part) =>
          part.workOnly && !wanted.has('work') ? NO_GEOMETRY : read(part.geo),
        ),
      ),
      Promise.all(
        packed.tracks.map(async (entry) =>
          Object.fromEntries(
            await Promise.all(
              Object.entries(entry).map(async ([name, hash]) => [
                name,
                hash !== null && wanted.has(name as VectorAction) ? await read(hash) : null,
              ]),
            ),
          ),
        ),
      ),
    ]);
    const { parts, clips: heads, tracks: _tracks, format: _format, ...top } = packed;
    return {
      default: {
        ...top,
        parts: parts.map(({ geo: _geo, ...part }, index) => ({ ...part, ...geometry[index] })),
        clips: Object.fromEntries(
          Object.entries(heads).map(([name, head]) => [
            name,
            { ...head, parts: tracks.map((set) => set[name] ?? null) },
          ]),
        ),
      } as unknown as VectorData,
    };
  };
}
