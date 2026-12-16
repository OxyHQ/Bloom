// BAV1, the agent presets' frames as `runtime/web/scripts/avatars/bake.ts` bakes them from Bloom's own renderer
// (`renderVectorFrame` of the runtime's avatar engine, `runtime/web/src/agent-avatar-engine`): each frame of an idle, reaction or work clip
// on a 30 fps grid is the outlines and clips of its paths and nothing else, so a character is animated by drawing
// frame N. The files are the app's assets (`bloom/avatars/<preset>.still.bav`, `<preset>.loops.bav`). A live character
// (`AvatarLive.kt`) keeps its frames in the same shape, so both are drawn by the same code.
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

/** A clip on its grid: how long it lasts, how many grid frames it has, and the frame each shows. */
internal abstract class BavClip(val duration: Float, val count: Int) {
  /** Grid frame [slot]'s frame; null while a live character's is being made. */
  abstract fun frame(slot: Int): BavFrame?

  /**
   * The next slot (up to [count], the end of the clip) that shows another frame: a character that holds a pose for three seconds is
   * woken once for it, not thirty times a second.
   */
  abstract fun change(slot: Int): Int
}

/** A baked clip: its stored frames, and for each grid slot the stored frame it shows. */
internal class BakedClip(duration: Float, count: Int, val frames: Array<BavFrame>, val grid: IntArray) : BavClip(duration, count) {
  private val changes = IntArray(count).also { change ->
    for (g in count - 1 downTo 0) {
      change[g] = if (g + 1 >= count) count else if (grid[g + 1] != grid[g]) g + 1 else change[g + 1]
    }
  }

  override fun frame(slot: Int): BavFrame = frames[grid[slot]]

  override fun change(slot: Int): Int = changes[slot]
}

/** Where a file's shapes are: its bytes, and where each shape starts (a live character's grow as its frames are made). */
internal open class ShapeStore(protected var bytes: ByteArray, protected var offsets: IntArray) {
  /** A reader at shape [index] (1 based). */
  fun reader(index: Int): BavFile.Reader = synchronized(this) { BavFile.Reader(bytes, offsets[index - 1]) }
}

/** A frame is `[slot, outline, clip, opacity]` for each path, bottom first; an outline or clip of 0 is none. */
internal const val BavEntryInts = 4

/**
 * A stored frame, and the paths it is drawn with once they have been made: the outline and clip of each entry and the
 * character's silhouette. They are made the first time any avatar draws the frame and kept, so the same `Path` objects are
 * drawn every loop by every avatar of the preset (the GPU keeps what it makes of one).
 */
internal class BavFrame(val entries: IntArray) {
  /** The file whose slots and shapes the entries name (set when the file is read). */
  lateinit var file: BavFile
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

/** A character's frames as a host draws them: a baked file, or a live character's (`AvatarLive.kt`), whose frames are made as they are played. */
internal class BavFile(
  private val store: ShapeStore,
  /** The body colour the character is drawn in when the app names none (`#rrggbb` as an int). */
  val body: Int,
  slots: Array<BavSlot>,
) {
  /** The paths' paints (a live character's grow as its frames are made: a frame's are here before it is). */
  @Volatile var slots: Array<BavSlot> = slots
    internal set

  /** The idle, reaction and work clips (index 0, 1, 2) and a sad mood's head shake (3); null where there is none. */
  val clips = arrayOfNulls<BavClip>(4)
  /** The still of each accessory (its index in [AvatarAccessories]), as a frame, of a still file. */
  val stills = HashMap<Int, BavFrame>()

  /**
   * Makes every path of every frame of the file now: the outlines, the clips and the silhouettes. Done once, off the main thread, when the
   * file is read, so that drawing a frame never decodes one.
   */
  fun warm() {
    for (clip in clips) (clip as? BakedClip)?.frames?.forEach { it.outlines(this); it.clips(this); it.silhouette(this) }
    for (frame in stills.values) { frame.outlines(this); frame.clips(this); frame.silhouette(this) }
  }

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
    val reader = store.reader(index)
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

    private fun header(bytes: ByteArray): Pair<BavFile, Int> {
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
      return BavFile(ShapeStore(bytes, offsets), body, slots) to r.at
    }

    /** The clips of a `*.loops.bav` file. */
    fun parseLoops(bytes: ByteArray): BavFile {
      val (file, sections) = header(bytes)
      val r = Reader(bytes, sections)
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
        frames.forEach { it.file = file }
        file.clips[id] = BakedClip(duration, count, frames.toTypedArray(), grid)
      }
      return file
    }

    /** The stills of a `*.still.bav` file, by the accessory's index. */
    fun parseStill(bytes: ByteArray): BavFile {
      val (file, sections) = header(bytes)
      val r = Reader(bytes, sections)
      repeat(r.varint()) {
        val accessory = r.varint()
        file.stills[accessory] = r.frame().also { it.file = file }
      }
      return file
    }
  }
}

/** The accessories in the order the generator indexes them (Bloom's `AVATAR_ACCESSORIES` without the retired `orb`). */
internal val AvatarAccessories = listOf("none", "headphones", "bow", "beanie", "hat", "beret", "three_lobe", "crown", "felipe_beret")

/** The files of the characters, read and decoded once, off the main thread, and kept. */
internal object AgentAvatarFiles {
  private val stills = java.util.concurrent.ConcurrentHashMap<String, BavFile>()
  private val loops = java.util.concurrent.ConcurrentHashMap<String, BavFile>()
  private val missing = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

  private fun read(context: Context, name: String): ByteArray? =
    try {
      context.assets.open("bloom/avatars/$name").use { it.readBytes() }
    } catch (_: java.io.IOException) {
      null
    }

  /** The preset's still if it has been read (null before, and for a preset the app does not pack). */
  fun peekStill(preset: String): BavFile? = stills[preset]

  /** Whether the app does not pack [preset]. */
  fun isMissing(preset: String): Boolean = preset in missing

  /** Reads the preset's still (the portrait and each accessory's) and makes its paths: call it off the main thread. */
  fun loadStill(context: Context, preset: String): BavFile? {
    stills[preset]?.let { return it }
    synchronized(stills) {
      stills[preset]?.let { return it }
      val file = read(context, "$preset.still.bav")?.let(BavFile::parseStill)
      if (file == null) missing.add(preset) else {
        file.warm()
        stills[preset] = file
      }
      return file
    }
  }

  fun peekLoops(preset: String): BavFile? = loops[preset]

  /** Reads the preset's clips (about 1 MiB) and makes every path of them: call it off the main thread. */
  fun loadLoops(context: Context, preset: String): BavFile? {
    loops[preset]?.let { return it }
    synchronized(loops) {
      loops[preset]?.let { return it }
      val file = read(context, "$preset.loops.bav")?.let(BavFile::parseLoops)
      if (file != null) {
        file.warm()
        loops[preset] = file
      }
      return file
    }
  }
}
