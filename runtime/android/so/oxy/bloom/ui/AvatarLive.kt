// A character the presets' baked files do not hold (one built from its parts, or any character in a mood), drawn by the
// engine on Kotlin as the DOM draws it (`agent-avatar-engine/live.ts`, `agent-avatar-live.ts`): composed from the catalogue
// (`AvatarCatalog.kt`, `AvatarCompose.kt`), each frame on the 30 fps grid of its clip projected (`AvatarFrame.kt`) the first
// time it is wanted and kept, as a baked file's frames are kept (`LivePack`: the paths' paints, the shapes, `[slot, outline,
// clip, opacity]` lists), so `AgentAvatar` draws a live character with the code that draws a preset (`BavFile`, `BavFrame`).
// A still (a portrait, a picker's chip) is the idle's first frame only, made once per look and mood. A sad character is the
// mood laid over every clip, settled; `decline` is the head shake it starts with, over the idle.
//
// All of it runs on one thread of its own (`AvatarEngine`): the depth pass keeps its buffers there, and a screen of characters
// queues behind it rather than taking every core.
package so.oxy.bloom.ui

import android.content.Context
import java.util.concurrent.atomic.AtomicReferenceArray
import kotlinx.coroutines.asCoroutineDispatcher

/** `drawsLive`: a character the engine draws (built from parts, without a preset, or in a mood) rather than a preset's baked file. */
internal fun drawsLive(preset: String?, shape: String?, eyes: String?, eyewear: String?, eyeSpacing: Double?, mood: AvatarMood?): Boolean =
  mood == AvatarMood.sad || preset.isNullOrEmpty() || !shape.isNullOrEmpty() || !eyes.isNullOrEmpty() || !eyewear.isNullOrEmpty() || eyeSpacing != null

/** The live grid: frames a second. */
private const val GridFps = 30

/** A clip's index in a file's clips: the three authored ones, then the head shake of a sad mood. */
internal const val ClipDecline = 3

private val GlintStyles = setOf("sparkle_capsules", "highlight_capsules", "double_highlights")

/** A live character's frames as a baked file holds them (`FramePack`): its paints and its shapes grow as frames are made. */
internal class LivePack : ShapeStore(ByteArray(4096), IntArray(64)) {
  private val slotList = ArrayList<BavSlot>()
  private val slotIndex = HashMap<String, Int>()
  private val shapeIndex = HashMap<String, Int>()
  private var length = 0
  private var shapes = 0

  /** The paints made so far. */
  fun slots(): Array<BavSlot> = synchronized(this) { slotList.toTypedArray() }

  val shapeCount: Int get() = synchronized(this) { shapes }

  private fun slot(path: VectorDrawPath, part: VPart, raw: String, eyes: String): Int {
    val paint = if (part.role == "body" || part.role == "hand" || part.bodyPaint) 1 else if (part.role == "eye") 2 else 0
    val glint = paint == 2 && eyes in GlintStyles
    val key = listOf(paint, raw, path.fillOpacity, if (paint == 2) (if (glint) 1 else 0) else path.stroke, path.strokeWidth, path.role == "panel").joinToString("\u0000")
    return slotIndex.getOrPut(key) {
      // A panel is outlined in its own colour; any other stroke is fixed, an eye's follows the body.
      val stroke = if (paint == 2) null else if (path.role == "panel") "fill" else path.stroke
      slotList.add(
        BavSlot(
          paint = paint,
          fill = raw.substring(1).toInt(16),
          fillOpacity = path.fillOpacity.toFloat(),
          glint = glint,
          strokeKind = if (stroke == null) 0 else if (stroke == "fill") 1 else 2,
          stroke = if (stroke != null && stroke != "fill") stroke.substring(1).toInt(16) else 0,
          strokeWidth = (path.strokeWidth ?: 1.5).toFloat(),
        ),
      )
      slotList.size - 1
    }
  }

  private val out = java.io.ByteArrayOutputStream()

  private fun varint(n: Int) {
    var v = n
    while (v and 0x7f.inv() != 0) {
      out.write((v and 0x7f) or 0x80)
      v = v ushr 7
    }
    out.write(v)
  }

  /** A shape (subpaths of x, y pairs) stored once, as the baker codes it; 0 for none. */
  private fun shape(subpaths: List<DoubleArray>?): Int {
    if (subpaths.isNullOrEmpty()) return 0
    out.reset()
    varint(subpaths.size)
    for (sub in subpaths) {
      varint(sub.size / 2)
      var px = 0
      var py = 0
      var i = 0
      while (i < sub.size) {
        val qx = Math.round(sub[i] * BavFile.Q).toInt()
        val qy = Math.round(sub[i + 1] * BavFile.Q).toInt()
        varint(((qx - px) shl 1) xor ((qx - px) shr 31))
        varint(((qy - py) shl 1) xor ((qy - py) shr 31))
        px = qx
        py = qy
        i += 2
      }
    }
    val encoded = out.toByteArray()
    val key = String(encoded, Charsets.ISO_8859_1)
    shapeIndex[key]?.let { return it + 1 }
    if (length + encoded.size > bytes.size) bytes = bytes.copyOf(maxOf(bytes.size * 2, length + encoded.size))
    if (shapes == offsets.size) offsets = offsets.copyOf(offsets.size * 2)
    encoded.copyInto(bytes, length)
    offsets[shapes] = length
    length += encoded.size
    shapeIndex[key] = shapes
    shapes++
    return shapes
  }

  /** A frame's paths as entries: slot, outline, clip (0 for none) and opacity. */
  fun frame(drawn: List<VectorDrawPath>, geometry: VData, eyes: String): IntArray = synchronized(this) {
    val entries = IntArray(drawn.size * BavEntryInts)
    drawn.forEachIndexed { n, path ->
      val part = geometry.parts[path.index]
      entries[n * BavEntryInts] = slot(path, part, part.color ?: "#171717", eyes)
      entries[n * BavEntryInts + 1] = shape(path.outline)
      entries[n * BavEntryInts + 2] = if (path.clip == null) 0 else shape(path.clip)
      entries[n * BavEntryInts + 3] = Math.round(maxOf(0.0, minOf(1.0, path.opacity)) * 255).toInt()
    }
    entries
  }

  /** A shape's points as the baker quantized them, in sixteenths of a unit: one array of x, y pairs per subpath. */
  fun points(index: Int): List<IntArray> {
    val r = reader(index)
    return List(r.varint()) {
      val count = r.varint()
      var x = 0
      var y = 0
      IntArray(count * 2).also { pts ->
        for (i in 0 until count) {
          x += r.zigzag()
          y += r.zigzag()
          pts[i * 2] = x
          pts[i * 2 + 1] = y
        }
      }
    }
  }
}

/** The engine, over a catalogue: a look's still, and its loops. */
internal class LiveEngine(val catalog: AvatarCatalog) {
  val composer = VectorComposer(catalog)

  /** The character drawn: the look's parts, in a named paint when it has no preset (`resolved` of `live.ts`). */
  fun resolve(look: AvatarLook): ResolvedCharacter = catalog.resolve(look, if (look.preset == null) "blue" else null)

  /** A frame's options in [sad] mood: `since` the mood began, or settled. */
  fun options(asset: VData, action: Int, time: Double, sad: Boolean, since: Double = Double.POSITIVE_INFINITY) =
    if (sad) sadFrame(asset, action, time, since) else VectorFrameOptions(action, time)

  /** The character at rest (`liveStill`): the first frame of its idle, its mood settled. */
  fun still(look: AvatarLook, sad: Boolean, visibility: VectorVisibility): Pair<LivePack, IntArray> {
    val character = resolve(look)
    val clips = intArrayOf(VAction.Idle)
    val geometry = composer.geometry(character, clips)
    val asset = composer.character(character, clips)
    val pack = LivePack()
    val drawn = renderVectorFrame(asset, options(asset, VAction.Idle, 0.0, sad), visibility)
    return pack to pack.frame(drawn, geometry, character.eyes)
  }

  /** The character's clips, composed once (`liveLoops`); [LiveLoops.make] projects a frame. */
  fun loops(look: AvatarLook, sad: Boolean): LiveLoops {
    val character = resolve(look)
    val geometry = composer.geometry(character, VAction.All)
    val asset = composer.character(character, VAction.All)
    return LiveLoops(this, character, geometry, asset, sad)
  }
}

/** A live character's clips: their lengths, and each grid frame's entries once it has been made. */
internal class LiveLoops(
  private val engine: LiveEngine,
  private val character: ResolvedCharacter,
  private val geometry: VData,
  private val asset: VData,
  private val sad: Boolean,
) {
  val pack = LivePack()
  val body: String = character.paint
  /** Each clip's length and its count of grid frames (idle, reaction, work, and the decline of a sad mood). */
  val durations = DoubleArray(4)
  val counts = IntArray(4)

  init {
    for (c in VAction.All) {
      durations[c] = asset.clips[c].duration
      counts[c] = maxOf(1, Math.round(durations[c] * GridFps).toInt())
    }
    if (sad) {
      durations[ClipDecline] = VectorDeclineSeconds
      counts[ClipDecline] = Math.round(VectorDeclineSeconds * GridFps).toInt()
    }
  }

  /** The entries of grid frame [grid] of [clip], projected now (the engine's thread). */
  fun make(clip: Int, grid: Int, visibility: VectorVisibility): IntArray {
    val time = grid * durations[clip] / counts[clip]
    val options = if (clip == ClipDecline) engine.options(asset, VAction.Idle, time, true, time) else engine.options(asset, clip, time, sad)
    return pack.frame(renderVectorFrame(asset, options, visibility), geometry, character.eyes)
  }
}

/** The thread the engine runs on, and what it keeps there. */
internal object AvatarEngine {
  private val executor = java.util.concurrent.Executors.newSingleThreadExecutor { task ->
    Thread(task, "bloom-avatar-engine").apply {
      isDaemon = true
      priority = Thread.NORM_PRIORITY - 1
    }
  }
  val dispatcher = executor.asCoroutineDispatcher()

  /** The depth pass's buffers: only the engine's thread draws with them. */
  val visibility by lazy { VectorVisibility() }

  fun post(task: () -> Unit) = executor.execute(task)
}

/** A clip of a live character: a grid frame shows once the engine has made it (until then the avatar holds the last one it showed). */
internal class LiveClip(duration: Float, count: Int, private val owner: LiveCharacter, private val index: Int) : BavClip(duration, count) {
  val frames = AtomicReferenceArray<BavFrame>(count)

  override fun frame(slot: Int): BavFrame? = frames.get(slot) ?: run {
    owner.want(index, slot)
    null
  }

  override fun change(slot: Int): Int = slot + 1
}

/** A live character's clips as a file `Face` draws, made a frame at a time on the engine's thread as they are wanted. */
internal class LiveCharacter(val loops: LiveLoops) {
  val file = BavFile(loops.pack, loops.body.substring(1).toInt(16), emptyArray())
  private var target = -1
  private var cursor = 0
  private var running = false

  init {
    for (c in 0 until 4) if (loops.counts[c] > 0) file.clips[c] = LiveClip(loops.durations[c].toFloat(), loops.counts[c], this, c)
  }

  /**
   * A grid frame is wanted: the engine makes it next, then the rest of its clip in order, one frame a task. The playhead leads: a frame
   * wanted ahead of the one being made is made next, and those it passed on the next round.
   */
  fun want(clip: Int, slot: Int) {
    synchronized(this) {
      target = clip
      cursor = slot
      if (running) return
      running = true
    }
    AvatarEngine.post(::step)
  }

  private fun step() {
    val index: Int
    val clip: LiveClip
    var slot: Int
    synchronized(this) {
      index = target
      clip = file.clips[index] as LiveClip
      slot = cursor
      // The next frame of the clip not made yet, from where it is wanted (an idle wraps round).
      var n = 0
      while (n < clip.count && clip.frames.get(slot) != null) {
        slot = (slot + 1) % clip.count
        n++
      }
      if (n == clip.count) {
        running = false
        return
      }
      cursor = (slot + 1) % clip.count
    }
    try {
      val entries = loops.make(index, slot, AvatarEngine.visibility)
      val before = clip.frames.get((slot - 1 + clip.count) % clip.count)
      // A frame equal to the one before it is that frame: the avatar redraws nothing for it.
      val frame = if (before != null && before.entries.contentEquals(entries)) before else BavFrame(entries).also {
        it.file = file
        file.slots = loops.pack.slots()
        it.outlines(file)
        it.clips(file)
        it.silhouette(file)
      }
      clip.frames.set(slot, frame)
    } catch (e: RuntimeException) {
      synchronized(this) { running = false }
      android.util.Log.w("Bloom", "AgentAvatar: a frame could not be drawn", e)
      return
    }
    AvatarEngine.post(::step)
  }
}

/** The live characters: the catalogue, read once, and each look's still and loops, made once and kept. */
internal object LiveAvatars {
  @Volatile private var engine: LiveEngine? = null
  @Volatile private var absent = false
  private val stills = object : LinkedHashMap<String, BavFile>(64, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, BavFile>?) = size > 96
  }
  private val loops = object : LinkedHashMap<String, LiveCharacter>(8, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, LiveCharacter>?) = size > 6
  }
  private val failed = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

  fun key(look: AvatarLook, mood: AvatarMood?) = look.key + "/" + (if (mood == AvatarMood.sad) "sad" else "neutral")

  /** The engine over the app's catalogue (`bloom/avatar-parts/catalog.bac`), read once; null when the app does not pack it. */
  private fun engine(context: Context): LiveEngine? {
    engine?.let { return it }
    if (absent) return null
    return synchronized(this) {
      engine ?: try {
        val bytes = context.assets.open("bloom/avatar-parts/catalog.bac").use { it.readBytes() }
        LiveEngine(AvatarCatalog(bytes)).also { engine = it }
      } catch (_: java.io.IOException) {
        absent = true
        null
      }
    }
  }

  /** Whether [key] cannot be drawn (a part the catalogue does not have, or no catalogue). */
  fun isMissing(key: String): Boolean = absent || key in failed

  fun peekStill(key: String): BavFile? = synchronized(stills) { stills[key] }

  /** The look's still (`liveStill`): call it on the engine's dispatcher. */
  fun loadStill(context: Context, look: AvatarLook, mood: AvatarMood?): BavFile? {
    val key = key(look, mood)
    peekStill(key)?.let { return it }
    if (key in failed) return null
    val engine = engine(context) ?: return null
    return try {
      val (pack, entries) = engine.still(look, mood == AvatarMood.sad, AvatarEngine.visibility)
      val body = engine.resolve(look).paint.substring(1).toInt(16)
      BavFile(pack, body, pack.slots()).also { file ->
        file.stills[0] = BavFrame(entries).also { it.file = file }
        file.warm()
        synchronized(stills) { stills[key] = file }
      }
    } catch (_: RuntimeException) {
      failed.add(key)
      null
    }
  }

  fun peekLoops(key: String): LiveCharacter? = synchronized(loops) { loops[key] }

  /** The look's clips, composed (`liveLoops`): call it on the engine's dispatcher; frames are made as they are wanted. */
  fun loadLoops(context: Context, look: AvatarLook, mood: AvatarMood?): LiveCharacter? {
    val key = key(look, mood)
    peekLoops(key)?.let { return it }
    if (key in failed) return null
    val engine = engine(context) ?: return null
    return try {
      LiveCharacter(engine.loops(look, mood == AvatarMood.sad)).also { synchronized(loops) { loops[key] = it } }
    } catch (_: RuntimeException) {
      failed.add(key)
      null
    }
  }
}
