// BAV1, the agent presets' frames as `scripts/generate-agent-avatars.mjs` bakes them from Bloom's own renderer
// (`renderVectorFrame`, the engine behind React Native's `AgentAvatar`): each frame of an idle, reaction or work clip
// on a 30 fps grid is the outlines and clips of its paths and nothing else, so a character is animated by drawing
// frame N. The files are the app's assets (`bloom/avatars/<preset>.still.bav`, `<preset>.loops.bav`).
package so.oxy.bloom.ui

import android.content.Context
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType

/** A path's paint, as it is written once for the file: which colour decides its fill, and its constant parts. */
internal class BavSlot(
  /** 0 a fixed fill, 1 the body's colour, 2 an eye's ink (which follows the body's contrast). */
  val paint: Int,
  val fill: Int,
  val fillOpacity: Float,
  /** An eye whose style has a dark base and light glints: it takes an outline when the body is dark. */
  val glint: Boolean,
  /** 0 none, 1 the path's own fill, 2 a fixed colour (`stroke`). */
  val strokeKind: Int,
  val stroke: Int,
  val strokeWidth: Float,
)

/** A clip's frames on its grid: each grid slot names the stored frame it shows. */
internal class BavClip(val duration: Float, val count: Int, val frames: Array<BavFrame>, val grid: IntArray)

/** A frame is `[slot, outline, clip, opacity]` for each path, bottom first; an outline or clip of 0 is none. */
internal const val BavEntryInts = 4

/**
 * A stored frame, and the paths it is drawn with once they have been made: the outline and clip of each entry and the
 * character's silhouette. They are made the first time any avatar draws the frame and kept, so the same `Path` objects are
 * drawn every loop by every avatar of the preset (the GPU keeps what it makes of one).
 */
internal class BavFrame(val entries: IntArray) {
  val size: Int get() = entries.size / BavEntryInts
  private var outlines: Array<Path>? = null
  private var clips: Array<Path?>? = null
  private var silhouette: Path? = null

  fun outlines(file: BavFile): Array<Path> = outlines ?: synchronized(this) {
    outlines ?: Array(size) { i -> file.outline(entries[i * BavEntryInts + 1]) }.also { outlines = it }
  }

  /** What hides each entry, drawn as a clip (null for none). */
  fun clips(file: BavFile): Array<Path?> = clips ?: synchronized(this) {
    clips ?: Array(size) { i -> entries[i * BavEntryInts + 2].let { c -> if (c == 0) null else file.clip(c) } }.also { clips = it }
  }

  /** Every path's outline as one shape: the character's silhouette, which a halo and a selection mark are drawn from. */
  fun silhouette(file: BavFile): Path = silhouette ?: synchronized(this) {
    silhouette ?: Path().also { union -> for (o in outlines(file)) union.addPath(o) }.also { silhouette = it }
  }
}

internal class BavFile private constructor(
  private val bytes: ByteArray,
  /** The body colour the preset is drawn in when the app names none (`#rrggbb` as an int). */
  val body: Int,
  val slots: Array<BavSlot>,
  /** Where each shape's bytes start. */
  private val offsets: IntArray,
  /** Where the file's frames start: past the shapes. */
  private val sections: Int,
) {
  /** The idle, reaction and work clips of a loops file (index 0, 1, 2); null where the file has none. */
  val clips = arrayOfNulls<BavClip>(3)
  /** The still of each accessory (its index in [AvatarAccessories]), as a frame, of a still file. */
  val stills = HashMap<Int, BavFrame>()

  /** Shape `index` (1 based) into [path], preceded by the frame-sized rectangle a clip subtracts from. */
  fun shape(index: Int, path: Path, clipRect: Boolean) {
    path.rewind()
    path.fillType = PathFillType.NonZero
    if (clipRect) {
      path.moveTo(-2f, -2f)
      path.lineTo(322f, -2f)
      path.lineTo(322f, 322f)
      path.lineTo(-2f, 322f)
      path.close()
    }
    if (index <= 0) return
    val reader = Reader(bytes, offsets[index - 1])
    val subpaths = reader.varint()
    repeat(subpaths) {
      val count = reader.varint()
      var x = 0
      var y = 0
      for (i in 0 until count) {
        x += reader.zigzag()
        y += reader.zigzag()
        if (i == 0) path.moveTo(x / Q, y / Q) else path.lineTo(x / Q, y / Q)
      }
      path.close()
    }
  }

  private val outlinePaths = HashMap<Int, Path>()
  private val clipPaths = HashMap<Int, Path>()

  /** Outline shape [d] (1 based; 0 is an empty path) as a path that is made once and shared. */
  fun outline(d: Int): Path = synchronized(outlinePaths) { outlinePaths.getOrPut(d) { Path().also { shape(d, it, false) } } }

  /**
   * Clip shape [c] as a path made once: the frame-sized rectangle with what hides the path wound the other way, which a
   * clip takes away. (Cutting the outline with it, `Path.op`, was measured and cost the GPU three times what the clip does
   * in a scroll of still avatars.)
   */
  fun clip(c: Int): Path = synchronized(clipPaths) { clipPaths.getOrPut(c) { Path().also { shape(c, it, true) } } }

  class Reader(private val bytes: ByteArray, var at: Int) {
    fun u8(): Int = bytes[at++].toInt() and 0xff
    fun varint(): Int {
      var result = 0
      var shift = 0
      while (true) {
        val b = bytes[at++].toInt() and 0xff
        result = result or ((b and 0x7f) shl shift)
        if (b < 0x80) return result
        shift += 7
      }
    }
    fun zigzag(): Int {
      val n = varint()
      return (n ushr 1) xor -(n and 1)
    }
    fun rgb(): Int = (u8() shl 16) or (u8() shl 8) or u8()
    fun f32(): Float {
      val bits = u8() or (u8() shl 8) or (u8() shl 16) or (u8() shl 24)
      return java.lang.Float.intBitsToFloat(bits)
    }
    /** `[slot, outline, clip, opacity]` for each path of a frame. */
    fun frame(): BavFrame = BavFrame(entries())

    private fun entries(): IntArray {
      val n = varint()
      val out = IntArray(n * BavEntryInts)
      for (i in 0 until n) {
        out[i * BavEntryInts] = varint()
        out[i * BavEntryInts + 1] = varint()
        out[i * BavEntryInts + 2] = varint()
        out[i * BavEntryInts + 3] = u8()
      }
      return out
    }
  }

  companion object {
    /** Points are stored in sixteenths of a unit of the 320 canvas. */
    const val Q = 16f

    private fun header(bytes: ByteArray): BavFile {
      require(bytes.size > 4 && bytes[0] == 'B'.code.toByte() && bytes[3] == '1'.code.toByte()) { "not a BAV1 file" }
      val r = Reader(bytes, 4)
      val body = r.rgb()
      val slots = Array(r.varint()) {
        val flags = r.u8()
        val fill = r.rgb()
        val fillOpacity = r.u8() / 255f
        val kind = if (flags and 8 != 0) 1 else if (flags and 16 != 0) 2 else 0
        val stroke = if (kind == 2) r.rgb() else 0
        val width = if (kind != 0) r.u8() / 10f else 0f
        BavSlot(flags and 3, fill, fillOpacity, flags and 4 != 0, kind, stroke, width)
      }
      val shapes = r.varint()
      val offsets = IntArray(shapes)
      for (i in 0 until shapes) {
        val length = r.varint()
        offsets[i] = r.at
        r.at += length
      }
      return BavFile(bytes, body, slots, offsets, r.at)
    }

    /** The clips of a `*.loops.bav` file. */
    fun parseLoops(bytes: ByteArray): BavFile {
      val file = header(bytes)
      val r = Reader(bytes, file.sections)
      repeat(r.varint()) {
        val id = r.u8()
        val duration = r.f32()
        val count = r.varint()
        val stored = r.varint()
        val frames = ArrayList<BavFrame>(stored)
        val grid = IntArray(count)
        var g = 0
        repeat(stored) {
          val repeats = r.varint()
          frames.add(r.frame())
          repeat(repeats) { if (g < count) grid[g++] = frames.size - 1 }
        }
        file.clips[id] = BavClip(duration, count, frames.toTypedArray(), grid)
      }
      return file
    }

    /** The stills of a `*.still.bav` file, by the accessory's index. */
    fun parseStill(bytes: ByteArray): BavFile {
      val file = header(bytes)
      val r = Reader(bytes, file.sections)
      repeat(r.varint()) {
        val accessory = r.varint()
        file.stills[accessory] = r.frame()
      }
      return file
    }
  }
}

/** The accessories in the order the generator indexes them (Bloom's `AVATAR_ACCESSORIES` without the retired `orb`). */
internal val AvatarAccessories = listOf("none", "headphones", "bow", "beanie", "hat", "beret", "three_lobe", "crown", "felipe_beret")

/** The files of the characters, read once from the app's assets. */
internal object AgentAvatarFiles {
  private val stills = HashMap<String, BavFile?>()
  private val loops = HashMap<String, BavFile?>()

  private fun read(context: Context, name: String): ByteArray? =
    try {
      context.assets.open("bloom/avatars/$name").use { it.readBytes() }
    } catch (_: java.io.IOException) {
      null
    }

  /** The preset's still (the portrait, and each accessory's); null for a preset the app does not pack. */
  fun still(context: Context, preset: String): BavFile? = synchronized(stills) {
    stills.getOrPut(preset) { read(context, "$preset.still.bav")?.let(BavFile::parseStill) }
  }

  /** The preset's clips; read the first time it animates (about 1 MiB), so call it off the main thread. */
  fun loops(context: Context, preset: String): BavFile? = synchronized(loops) {
    loops.getOrPut(preset) { read(context, "$preset.loops.bav")?.let(BavFile::parseLoops) }
  }

  fun peekLoops(preset: String): BavFile? = synchronized(loops) { loops[preset] }
}
