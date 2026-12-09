// Generated into the DOM build by `bloom build web`. Do not edit.
//
// `bun woff2.js <font.ttf|otf> <out.woff2>`: the font as WOFF2 (https://www.w3.org/TR/WOFF2/), its tables as they are
// (the null transform: `glyf` and `loca` with transform version 3, every other table 0) in one Brotli stream at
// quality 11 in font mode. A TrueType collection, or a file that is not a font, is refused (exit 2): the build copies it.
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';

// The tags WOFF2 knows by number (its table 3, "Known Table Tags").
const KNOWN = [
  'cmap',
  'head',
  'hhea',
  'hmtx',
  'maxp',
  'name',
  'OS/2',
  'post',
  'cvt ',
  'fpgm',
  'glyf',
  'loca',
  'prep',
  'CFF ',
  'VORG',
  'EBDT',
  'EBLC',
  'gasp',
  'hdmx',
  'kern',
  'LTSH',
  'PCLT',
  'VDMX',
  'vhea',
  'vmtx',
  'BASE',
  'GDEF',
  'GPOS',
  'GSUB',
  'EBSC',
  'JSTF',
  'MATH',
  'CBDT',
  'CBLC',
  'COLR',
  'CPAL',
  'SVG ',
  'sbix',
  'acnt',
  'avar',
  'bdat',
  'bloc',
  'bsln',
  'cvar',
  'fdsc',
  'feat',
  'fmtx',
  'fvar',
  'gvar',
  'hsty',
  'just',
  'lcar',
  'mort',
  'morx',
  'opbd',
  'prop',
  'trak',
  'Zapf',
  'Silf',
  'Glat',
  'Gloc',
  'Feat',
  'Sill',
];

/** `n` as UIntBase128: big-endian groups of 7 bits, each but the last with its high bit set. */
function base128(n) {
  const out = [];
  do {
    out.unshift(n & 0x7f);
    n = Math.floor(n / 128);
  } while (n > 0);
  for (let i = 0; i < out.length - 1; i++) out[i] |= 0x80;
  return out;
}

function encode(font) {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const flavor = view.getUint32(0);
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) return null;
  const count = view.getUint16(4);
  const tables = [];
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(font[at], font[at + 1], font[at + 2], font[at + 3]);
    const offset = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    if (offset + length > font.length) return null;
    tables.push({ tag, data: font.subarray(offset, offset + length) });
  }
  // By tag, as a font's directory is, with `loca` right after `glyf` (a decoder rebuilds them as a pair).
  tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  const loca = tables.findIndex((t) => t.tag === 'loca');
  const glyf = tables.findIndex((t) => t.tag === 'glyf');
  if (loca >= 0 && glyf >= 0) {
    const [table] = tables.splice(loca, 1);
    tables.splice(tables.findIndex((t) => t.tag === 'glyf') + 1, 0, table);
  }
  const directory = [];
  for (const { tag, data } of tables) {
    const known = KNOWN.indexOf(tag);
    const version = tag === 'glyf' || tag === 'loca' ? 3 : 0;
    directory.push(((known >= 0 ? known : 63) | (version << 6)) & 0xff);
    if (known < 0) for (let i = 0; i < 4; i++) directory.push(tag.charCodeAt(i));
    directory.push(...base128(data.length));
  }
  const stream = Buffer.concat(tables.map((t) => t.data));
  const compressed = brotliCompressSync(stream, {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: stream.length,
    },
  });
  const sfntSize = 12 + 16 * count + tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), 0);
  const unpadded = 48 + directory.length + compressed.length;
  const length = (unpadded + 3) & ~3;
  const out = Buffer.alloc(length);
  out.writeUInt32BE(0x774f4632, 0); // 'wOF2'
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(length, 8);
  out.writeUInt16BE(count, 12);
  out.writeUInt16BE(0, 14);
  out.writeUInt32BE(sfntSize, 16);
  out.writeUInt32BE(compressed.length, 20);
  out.writeUInt16BE(1, 24); // the font's major and minor version: 1.0
  out.writeUInt16BE(0, 26);
  // No metadata, no private block (28..47 stay 0).
  Buffer.from(directory).copy(out, 48);
  compressed.copy(out, 48 + directory.length);
  return out;
}

const [from, to] = process.argv.slice(2);
const woff2 = encode(readFileSync(from));
if (!woff2) process.exit(2);
writeFileSync(to, woff2);
