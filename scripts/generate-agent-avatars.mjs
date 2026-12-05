// The agent presets' frames, baked for the native and web DOM renderers (`AgentAvatar` on Kotlin and in the
// DOM): the frames Bloom's own renderer draws (`renderVectorFrame`, the engine behind React Native's
// `AgentAvatar`), taken on the 30 fps grid of each clip (idle, reaction, work) and packed as the outlines and
// clips only, so a host animates a character by drawing frame N and runs none of the engine.
//   bun scripts/generate-agent-avatars.mjs [--check]
//
// Two files per preset (format BAV1, see docs/avatars-2026-12.md):
//   <preset>.still.bav  the portrait at rest, for the preset as authored and for each other accessory
//   <preset>.loops.bav  the idle, reaction and work clips
// written to the Kotlin runtime's `avatars/` (an Android app packs them as assets) and, base64, to the DOM
// runtime's `agent-avatars/` (deflated, one module per file, so a page loads the characters it draws).
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { composeVectorCharacter, loadVectorGeometry } from '../src/agent-avatar/vector-compose.ts';
import { renderVectorFrame } from '../src/agent-avatar/vector-frame.ts';
import { vectorAssetLoader } from '../src/agent-avatar/vector-assets.ts';
import { avatarBodyHex, resolveAvatarCharacter } from '../src/agent-avatar/character.ts';
import { CHARACTER_PRESET_DEFAULTS } from '../src/agent-avatar/character-preset-defaults.ts';
import { AVATAR_ACCESSORIES } from '../src/agent-avatar/catalog-ids.ts';
import { CHARACTER_COLORS } from '../src/agent-avatar/character-colors.ts';
import { APP_COLOR_PRESETS } from '../src/theme/color-presets.ts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const KOTLIN_DIR = here('../packages/bloom-language-compiler/crates/native/runtime/avatars/');
const DOM_DIR = here('../packages/bloom-language/src/dom/agent-avatars/');
const PRESETS_KT = here(
  '../packages/bloom-language-compiler/crates/native/runtime/android/so/oxy/bloom/ui/AgentAvatarPresets.generated.kt',
);
const ACCOUNT_COLORS_TS = here(
  '../packages/bloom-language/src/dom/agent-avatar-account-colors.generated.ts',
);
const check = process.argv.includes('--check');

/** Coordinates are stored in 1/Q of a unit of the 320 canvas (0.0625: a tenth of a pixel at 400 px). */
export const Q = 16;
export const GRID_FPS = 30;
const CLIPS = ['idle', 'reaction', 'work'];
/** Retired ids never render. */
const ACCESSORIES = AVATAR_ACCESSORIES.filter((id) => id !== 'orb');
const UNCLIPPED = /^M-2 -2H322V322H-2Z/;
const GLINT_STYLES = new Set(['sparkle_capsules', 'highlight_capsules', 'double_highlights']);

/** `M x y L x y … Z` subpaths as arrays of points. */
function subpaths(d) {
  const subs = [];
  let cur = null;
  let x = 0;
  let y = 0;
  for (const m of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const nums = m[2].trim() ? m[2].trim().split(/[ ,]+/).map(Number) : [];
    if (m[1] === 'M') {
      cur = [];
      subs.push(cur);
      for (let i = 0; i < nums.length; i += 2) cur.push([(x = nums[i]), (y = nums[i + 1])]);
    } else if (m[1] === 'L') {
      for (let i = 0; i < nums.length; i += 2) cur.push([(x = nums[i]), (y = nums[i + 1])]);
    } else if (m[1] === 'H') cur.push([(x = nums[0]), y]);
    else if (m[1] === 'V') cur.push([x, (y = nums[0])]);
  }
  return subs;
}

class Out {
  bytes = [];
  varint(n) {
    let v = n >>> 0;
    while (v >= 0x80) {
      this.bytes.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    this.bytes.push(v);
  }
  zigzag(n) {
    this.varint((n << 1) ^ (n >> 31));
  }
  u8(n) {
    this.bytes.push(n & 0xff);
  }
  rgb(hex) {
    const n = Number.parseInt(hex.slice(1), 16);
    this.u8(n >> 16);
    this.u8(n >> 8);
    this.u8(n);
  }
  f32(n) {
    const b = Buffer.alloc(4);
    b.writeFloatLE(n);
    this.bytes.push(...b);
  }
  raw(buf) {
    for (const b of buf) this.bytes.push(b);
  }
  buffer() {
    return Buffer.from(this.bytes);
  }
}

/** One outline (or clip) as a shape: its subpaths, each a delta-coded run of quantized points. */
function encodeShape(subs) {
  const out = new Out();
  out.varint(subs.length);
  for (const sub of subs) {
    out.varint(sub.length);
    let px = 0;
    let py = 0;
    for (const [x, y] of sub) {
      const qx = Math.round(x * Q);
      const qy = Math.round(y * Q);
      out.zigzag(qx - px);
      out.zigzag(qy - py);
      px = qx;
      py = qy;
    }
  }
  return out.buffer();
}

/** What a file is made of while it is built: the paths' constant paint, the shapes, and the frames. */
class Pack {
  slots = [];
  slotIndex = new Map();
  shapes = [];
  shapeIndex = new Map();

  slot(path, part, raw, eyes) {
    const paint =
      part.role === 'body' || part.role === 'hand' || part.bodyPaint
        ? 1
        : part.role === 'eye'
          ? 2
          : 0;
    const key = JSON.stringify([
      paint,
      raw,
      path.fillOpacity,
      paint === 2 ? (GLINT_STYLES.has(eyes) ? 1 : 0) : (path.stroke ?? null),
      path.strokeWidth ?? null,
      path.role === 'panel',
    ]);
    let index = this.slotIndex.get(key);
    if (index === undefined) {
      index = this.slots.length;
      this.slotIndex.set(key, index);
      this.slots.push({
        paint,
        fill: raw,
        fillOpacity: path.fillOpacity,
        glint: paint === 2 && GLINT_STYLES.has(eyes),
        // A panel is outlined in its own colour; any other stroke is fixed, an eye's follows the body.
        stroke: paint === 2 ? undefined : path.role === 'panel' ? 'fill' : path.stroke,
        strokeWidth: path.strokeWidth ?? 1.5,
      });
    }
    return index;
  }

  shape(d) {
    const subs = subpaths(d.replace(UNCLIPPED, ''));
    if (!subs.length) return 0;
    const bytes = encodeShape(subs);
    const key = bytes.toString('hex');
    let index = this.shapeIndex.get(key);
    if (index === undefined) {
      index = this.shapes.length;
      this.shapeIndex.set(key, index);
      this.shapes.push(bytes);
    }
    return index + 1;
  }

  /** A frame's paths as entries: path slot, outline, clip (0 for none) and opacity. */
  frame(drawn, geometry, eyes) {
    return drawn.paths.map((path) => {
      const part = geometry.parts[Number(path.id)];
      return {
        slot: this.slot(path, part, part.color ?? '#171717', eyes),
        d: this.shape(path.d),
        clip: path.clip === undefined ? 0 : this.shape(path.clip),
        opacity: Math.round(Math.max(0, Math.min(1, path.opacity)) * 255),
      };
    });
  }

  header(out, body) {
    out.raw(Buffer.from('BAV1'));
    // The body paint the preset is drawn in when the app names none.
    out.rgb(body);
    out.varint(this.slots.length);
    for (const s of this.slots) {
      out.u8(s.paint | (s.glint ? 4 : 0) | (s.stroke === 'fill' ? 8 : s.stroke ? 16 : 0));
      out.rgb(s.fill);
      out.u8(Math.round(s.fillOpacity * 255));
      if (s.stroke && s.stroke !== 'fill') out.rgb(s.stroke);
      if (s.stroke) out.u8(Math.round(s.strokeWidth * 10));
    }
    out.varint(this.shapes.length);
    for (const s of this.shapes) {
      out.varint(s.length);
      out.raw(s);
    }
  }
}

function writeFrame(out, entries) {
  out.varint(entries.length);
  for (const e of entries) {
    out.varint(e.slot);
    out.varint(e.d);
    out.varint(e.clip);
    out.u8(e.opacity);
  }
}

const presets = Object.keys(CHARACTER_PRESET_DEFAULTS).filter((p) => p !== 'legacy');
const files = new Map();

for (const preset of presets) {
  const character = resolveAvatarCharacter({ preset });
  const geometry = await loadVectorGeometry(character, vectorAssetLoader);
  const asset = await composeVectorCharacter(character, vectorAssetLoader);

  // ---- loops
  const loops = new Pack();
  const clips = [];
  for (const name of CLIPS) {
    const clip = asset.clips[name];
    const count = Math.max(1, Math.round(clip.duration * GRID_FPS));
    const frames = [];
    let last;
    for (let i = 0; i < count; i++) {
      const drawn = renderVectorFrame(asset, { action: name, time: (i * clip.duration) / count });
      const entries = loops.frame(drawn, geometry, character.eyes);
      // A frame equal to the one before it is a repeat: stored once, held (`repeat` = how long).
      const key = JSON.stringify(entries);
      if (last && last.key === key) last.repeat++;
      else frames.push((last = { key, entries, repeat: 1 }));
    }
    clips.push({ name, duration: clip.duration, count, frames });
  }
  const loopOut = new Out();
  loops.header(loopOut, avatarBodyHex(character));
  loopOut.varint(clips.length);
  for (const clip of clips) {
    loopOut.u8(CLIPS.indexOf(clip.name));
    loopOut.f32(clip.duration);
    loopOut.varint(clip.count);
    loopOut.varint(clip.frames.length);
    for (const frame of clip.frames) {
      loopOut.varint(frame.repeat);
      writeFrame(loopOut, frame.entries);
    }
  }
  files.set(`${preset}.loops.bav`, loopOut.buffer());

  // ---- stills: the preset as authored, then each other accessory on its body
  const stills = new Pack();
  const variants = [];
  for (const accessory of ACCESSORIES) {
    let variant;
    try {
      variant = resolveAvatarCharacter({ preset, accessory });
    } catch {
      continue;
    }
    const geo = await loadVectorGeometry(variant, vectorAssetLoader, ['idle']);
    const composed = await composeVectorCharacter(variant, vectorAssetLoader, ['idle']);
    const drawn = renderVectorFrame(composed, { action: 'idle', time: 0 });
    variants.push({ accessory, entries: stills.frame(drawn, geo, variant.eyes) });
  }
  const stillOut = new Out();
  stills.header(stillOut, avatarBodyHex(character));
  stillOut.varint(variants.length);
  for (const v of variants) {
    stillOut.varint(ACCESSORIES.indexOf(v.accessory));
    writeFrame(stillOut, v.entries);
  }
  files.set(`${preset}.still.bav`, stillOut.buffer());
  console.log(
    preset,
    `loops ${(loopOut.bytes.length / 1024).toFixed(0)} KiB`,
    `still ${(stillOut.bytes.length / 1024).toFixed(0)} KiB`,
    clips.map((c) => `${c.name} ${c.frames.length}/${c.count}`).join(' '),
  );
}

// An account's colour (`User.color`: a Bloom colour preset's key) is a gemie's paint (`avatarCharacterInColor`): the preset's identity seed. `amber` is `yellow`.
const accountColors = Object.fromEntries(
  [
    ...Object.entries(APP_COLOR_PRESETS).map(([k, v]) => [k, v.hex.toLowerCase()]),
    ['amber', APP_COLOR_PRESETS.yellow.hex.toLowerCase()],
  ].sort(([a], [b]) => a.localeCompare(b)),
);
const accountColorsTs =
  '// Generated by scripts/generate-agent-avatars.mjs from src/theme/color-presets.ts (the identity seeds of the account colours). Do not edit.\n' +
  `export const ACCOUNT_COLORS: Readonly<Record<string, string>> = ${JSON.stringify(accountColors, null, 2)};\n`;

const presetsKt =
  '// Generated by scripts/generate-agent-avatars.mjs from src/agent-avatar (the presets and the named body colours). Do not edit.\n' +
  'package so.oxy.bloom.ui\n\n' +
  '/** The presets the app packs frames for, with the accessory each is authored with (it is the one that animates). */\n' +
  'internal object AgentAvatarPresets {\n' +
  `  val accessory: Map<String, String> = mapOf(${presets.map((p) => `"${p}" to "${CHARACTER_PRESET_DEFAULTS[p].accessory}"`).join(', ')})\n\n` +
  '  /** Named body colours (`color:`), `#rrggbb` as an int. */\n' +
  `  val colors: Map<String, Int> = mapOf(${Object.entries(CHARACTER_COLORS)
    .map(([k, v]) => `"${k}" to 0x${v.slice(1).toUpperCase()}`)
    .join(', ')})\n\n` +
  "  /** An account's colour (a Bloom colour preset's key, or `amber`): the preset's identity seed, `#rrggbb` as an int. */\n" +
  `  val accountColors: Map<String, Int> = mapOf(${Object.entries(accountColors)
    .map(([k, v]) => `"${k}" to 0x${v.slice(1).toUpperCase()}`)
    .join(', ')})\n` +
  '}\n';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const domModule = (name, buf) =>
  `// Generated by scripts/generate-agent-avatars.mjs (format BAV1, raw deflate, base64). Do not edit.\nexport default '${deflateRawSync(buf, { level: 9 }).toString('base64')}';\n`;

if (check) {
  for (const [name, buf] of files) {
    const onDisk = await readFile(KOTLIN_DIR + name).catch(() => undefined);
    if (!onDisk || sha(onDisk) !== sha(buf)) throw new Error(`Regenerate ${name}`);
    const domName = `${name.replace(/\.bav$/, '').replace('.', '-')}.generated.ts`;
    const dom = await readFile(DOM_DIR + domName, 'utf8').catch(() => undefined);
    if (dom !== domModule(name, buf)) throw new Error(`Regenerate ${domName}`);
  }
  if ((await readFile(PRESETS_KT, 'utf8').catch(() => '')) !== presetsKt)
    throw new Error('Regenerate AgentAvatarPresets.generated.kt');
  if ((await readFile(ACCOUNT_COLORS_TS, 'utf8').catch(() => '')) !== accountColorsTs)
    throw new Error('Regenerate agent-avatar-account-colors.generated.ts');
} else {
  await mkdir(KOTLIN_DIR, { recursive: true });
  await mkdir(DOM_DIR, { recursive: true });
  for (const dir of [KOTLIN_DIR, DOM_DIR])
    for (const old of await readdir(dir)) await rm(dir + old);
  for (const [name, buf] of files) {
    await writeFile(KOTLIN_DIR + name, buf);
    await writeFile(
      DOM_DIR + `${name.replace(/\.bav$/, '').replace('.', '-')}.generated.ts`,
      domModule(name, buf),
    );
  }
}
if (!check) {
  await writeFile(PRESETS_KT, presetsKt);
  await writeFile(ACCOUNT_COLORS_TS, accountColorsTs);
}
console.log(`${presets.length} characters, ${files.size} files`);
