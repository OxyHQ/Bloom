// The avatar catalogue for Kotlin (`catalog.bac`, format BAC1, written by `runtime/web/scripts/avatars/catalog.ts` from
// `runtime/assets/avatar-vectors`, the files the DOM's catalogue is made of): every shape, eyes, eyewear, accessory and
// template, as the engine's `VectorData`, and the tables a character is resolved by. A port of the DOM engine's
// `vector-types.ts`, `vector-pack.ts` (the payloads' decoder), `vector-loader.ts` and `character.ts`
// (`runtime/web/src/agent-avatar-engine`): the same numbers in the same order. Pure Kotlin (no Android API), so it runs in a
// JVM test as it runs in an app.
package so.oxy.bloom.ui

/** A channel of a track: one constant value, or samples on the clip's frames in rows of the channel's width. */
internal class VChannel(val value: DoubleArray?, val samples: DoubleArray?)

/** A part's motion in a clip (`VectorTrack`). */
internal class VTrack(
  val translation: VChannel? = null,
  val rotation: VChannel? = null,
  val scale: VChannel? = null,
  val camera: VChannel? = null,
  val coverage: VChannel? = null,
  val matrix: VChannel? = null,
  val parameters: VChannel? = null,
) {
  fun copy(
    rotation: VChannel? = this.rotation,
    matrix: VChannel? = this.matrix,
  ) = VTrack(translation, rotation, scale, camera, coverage, matrix, parameters)
}

/** A part of a character (`VectorPart`): its mesh, its paint and what it is. */
internal class VPart(
  val id: String,
  val label: String,
  val role: String?,
  val color: String?,
  val opacity: Double?,
  val stroke: String?,
  val strokeWidth: Double?,
  /** Fitted to a reference face. */
  val face: Boolean,
  /** Rigid headwear of a reference face. */
  val head: Boolean,
  val headPivot: DoubleArray?,
  val bodyPaint: Boolean,
  val points: Array<DoubleArray>,
  val faces: Array<IntArray>,
  val delta0: Array<DoubleArray>?,
  val delta1: Array<DoubleArray>?,
) {
  fun copy(
    id: String = this.id,
    color: String? = this.color,
    opacity: Double? = this.opacity,
    stroke: String? = this.stroke,
    strokeWidth: Double? = this.strokeWidth,
    face: Boolean = this.face,
    head: Boolean = this.head,
    headPivot: DoubleArray? = this.headPivot,
    points: Array<DoubleArray> = this.points,
    delta0: Array<DoubleArray>? = this.delta0,
    delta1: Array<DoubleArray>? = this.delta1,
  ) = VPart(id, label, role, color, opacity, stroke, strokeWidth, face, head, headPivot, bodyPaint, points, faces, delta0, delta1)
}

internal class VClip(val duration: Double, val fps: Double, val parts: MutableList<VTrack?>)

internal class VPlane(val center: DoubleArray, val normal: DoubleArray)

/** A bot body's face, projected on its own head (`referenceFace`). */
internal class VFace(
  val center: DoubleArray,
  val radius: Double,
  val gazeScale: Double,
  val restBasis: DoubleArray?,
  val restQuaternion: DoubleArray?,
  val sphereRadius: Double?,
  val eyePlanes: List<VPlane>?,
)

/** The clips of an asset, by [VAction]. */
internal class VData(val referenceFace: VFace?, val parts: MutableList<VPart>, val clips: Array<VClip>) {
  fun withParts(parts: MutableList<VPart>, referenceFace: VFace? = this.referenceFace) = VData(referenceFace, parts, clips)
}

/** The authored clips: idle, reaction and work, by index. */
internal object VAction {
  const val Idle = 0
  const val Reaction = 1
  const val Work = 2
  val All = intArrayOf(Idle, Reaction, Work)
}

/** A character with nothing left to infer (`ResolvedAvatarCharacter`): the paint as `#rrggbb`. */
internal class ResolvedCharacter(
  val preset: String?,
  val shape: String,
  val eyes: String,
  val eyewear: String,
  val accessory: String,
  val paint: String,
  val eyeSpacing: Double?,
  val authored: Boolean,
) {
  /** What fitting, donors and clips depend on (`vectorGeometryKey`): paint aside. */
  val geometryKey: String get() = listOf(shape, eyes, eyewear, accessory, eyeSpacing?.toString() ?: "null", authored).joinToString("|")
}

/** A character as an app writes it (`AvatarCharacter`): any part left out comes from [preset]. */
internal class AvatarLook(
  val preset: String? = null,
  val shape: String? = null,
  val eyes: String? = null,
  val eyewear: String? = null,
  val accessory: String? = null,
  val eyeSpacing: Double? = null,
) {
  /** One name per look: the caches' key (the paint is the face's, never the engine's). */
  val key: String get() = listOf(preset, shape, eyes, eyewear, accessory, eyeSpacing).joinToString("|") { it?.toString() ?: "" }
}

/** The catalogue, read from its bytes once: the tables, each asset's head, and where each payload is. */
internal class AvatarCatalog(private val bytes: ByteArray) {
  val shapes: List<String>
  val eyes: List<String>
  val eyewear: List<String>
  val accessories: List<String>
  /** The named body colours, `#rrggbb`. */
  val colors: Map<String, String>
  /** Each preset's parts (shape, eyes, eyewear, accessory) and paint: a named colour or (`bodyColor`) a hex. */
  val presets: Map<String, Preset>

  class Preset(val shape: String, val eyes: String, val eyewear: String, val accessory: String, val bodyColor: Boolean, val paint: String)

  private class Template(val id: String, val authored: Boolean, val shape: String, val eyes: String, val eyewear: String, val accessory: String)
  private val templates: List<Template>

  private class PartHead(
    val id: Int,
    val label: String,
    val role: String?,
    val workOnly: Boolean,
    val bodyPaint: Boolean,
    val face: Boolean,
    val color: String,
    val opacity: Double,
    val geo: Int,
  )

  private class AssetHead(
    val face: VFace?,
    val parts: List<PartHead>,
    val durations: DoubleArray,
    val fps: DoubleArray,
    /** For each part, the idle, reaction and work payloads (-1: none). */
    val tracks: List<IntArray>,
  )

  private val assets = HashMap<String, AssetHead>()
  /** Where each payload's head starts. */
  private val payloads: IntArray

  init {
    val r = Reader(bytes, 0)
    require(r.u8() == 'B'.code && r.u8() == 'A'.code && r.u8() == 'C'.code && r.u8() == '1'.code) { "not a BAC1 catalogue" }
    fun ids() = List(r.varint()) { r.str() }
    shapes = ids()
    eyes = ids()
    eyewear = ids()
    accessories = ids()
    colors = LinkedHashMap<String, String>().also { m -> repeat(r.varint()) { m[r.str()] = r.rgb() } }
    presets = LinkedHashMap<String, Preset>().also { m ->
      repeat(r.varint()) {
        val name = r.str()
        val shape = r.str()
        val eyes = r.str()
        val eyewear = r.str()
        val accessory = r.str()
        val hex = r.u8() == 1
        m[name] = Preset(shape, eyes, eyewear, accessory, hex, r.str())
      }
    }
    templates = List(r.varint()) { Template(r.str(), r.u8() == 1, r.str(), r.str(), r.str(), r.str()) }
    repeat(r.varint()) {
      val kind = Kinds[r.u8()]
      val id = r.str()
      val face = if (r.u8() == 1) {
        val center = doubleArrayOf(r.f64(), r.f64())
        val radius = r.f64()
        val gazeScale = r.f64()
        val flags = r.u8()
        val basis = if (flags and 1 != 0) DoubleArray(9) { r.f64() } else null
        val quaternion = if (flags and 2 != 0) DoubleArray(4) { r.f64() } else null
        val sphere = if (flags and 4 != 0) r.f64() else null
        val planes = List(r.varint()) { VPlane(DoubleArray(3) { r.f64() }, DoubleArray(3) { r.f64() }) }
        VFace(center, radius, gazeScale, basis, quaternion, sphere, planes.ifEmpty { null })
      } else null
      val parts = List(r.varint()) {
        val partId = r.varint()
        val label = r.str()
        val role = r.str().ifEmpty { null }
        val flags = r.u8()
        PartHead(partId, label, role, flags and 1 != 0, flags and 2 != 0, flags and 4 != 0, r.rgb(), r.f64(), r.varint())
      }
      val durations = DoubleArray(3)
      val fps = DoubleArray(3)
      for (c in 0 until 3) {
        durations[c] = r.f64()
        fps[c] = r.f64()
      }
      val tracks = List(parts.size) { IntArray(3) { r.varint() - 1 } }
      assets["$kind:$id"] = AssetHead(face, parts, durations, fps, tracks)
    }
    payloads = IntArray(r.varint())
    for (i in payloads.indices) {
      payloads[i] = r.at
      repeat(r.varint()) {
        r.str()
        when (r.u8()) {
          0 -> { r.varint(); r.u8() }
          1 -> { r.varint(); r.varint(); r.u8() }
          else -> { val n = r.varint(); r.at += 8 * n }
        }
      }
      r.varint()
      val length = r.varint()
      r.at += length
    }
  }

  /** A payload's fields, decoded (`decodeBlob`): rows of three, or a channel's samples or value. */
  private fun payload(index: Int): Map<String, Any> {
    val r = Reader(bytes, payloads[index])
    class Field(val key: String, val type: Int, val count: Int, val width: Int, val decimals: Int, val value: DoubleArray?)
    val fields = List(r.varint()) {
      val key = r.str()
      when (val type = r.u8()) {
        0 -> Field(key, type, r.varint(), 3, r.u8(), null)
        1 -> Field(key, type, r.varint(), r.varint(), r.u8(), null)
        else -> Field(key, type, 0, 0, 0, DoubleArray(r.varint()) { r.f64() })
      }
    }
    val size = r.varint()
    val length = r.varint()
    val data = decompress(bytes, r.at, length, size)
    var at = 0
    fun decode(count: Int, width: Int, decimals: Int): DoubleArray {
      val scale = Math.pow(10.0, decimals.toDouble())
      val values = DoubleArray(count)
      for (c in 0 until width) {
        var integer = 0L
        var i = c
        while (i < count) {
          var byte = data[at++].toInt() and 0xff
          var z = (byte and 127).toLong()
          var shift = 7
          while (byte > 127) {
            byte = data[at++].toInt() and 0xff
            z += (byte and 127).toLong() shl shift
            shift += 7
          }
          integer += if (z % 2L != 0L) -(z + 1) / 2 else z / 2
          values[i] = integer.toDouble() / scale
          i += width
        }
      }
      return values
    }
    val out = HashMap<String, Any>()
    for (f in fields) {
      out[f.key] = when (f.type) {
        0 -> {
          val values = decode(f.count * 3, 3, f.decimals)
          Array(f.count) { row -> doubleArrayOf(values[row * 3], values[row * 3 + 1], values[row * 3 + 2]) }
        }
        1 -> VChannel(null, decode(f.count, f.width, f.decimals))
        else -> VChannel(f.value, null)
      }
    }
    check(at == data.size) { "Vector payload: bytes left over" }
    return out
  }

  /** An asset with the tracks of [clips] only (`packedVectorAsset`): a `workOnly` part has no geometry unless `work` is asked. */
  fun asset(kind: String, id: String, clips: IntArray): VData {
    val head = assets["$kind:$id"] ?: throw IllegalArgumentException("Unknown vector avatar asset $kind:$id")
    val work = VAction.Work in clips
    @Suppress("UNCHECKED_CAST")
    val parts = head.parts.mapTo(ArrayList()) { p ->
      val geo = if (p.workOnly && !work) null else payload(p.geo)
      VPart(
        id = p.id.toString(),
        label = p.label,
        role = p.role,
        color = p.color,
        opacity = p.opacity,
        stroke = null,
        strokeWidth = null,
        face = p.face,
        head = false,
        headPivot = null,
        bodyPaint = p.bodyPaint,
        points = (geo?.get("points") as Array<DoubleArray>?) ?: emptyArray(),
        faces = (geo?.get("faces") as Array<DoubleArray>?)?.let { rows -> Array(rows.size) { i -> IntArray(3) { k -> rows[i][k].toInt() } } } ?: emptyArray(),
        delta0 = geo?.get("delta0") as Array<DoubleArray>?,
        delta1 = geo?.get("delta1") as Array<DoubleArray>?,
      )
    }
    val tracks = Array(3) { c ->
      head.tracks.mapTo(ArrayList<VTrack?>()) { t ->
        if (t[c] < 0 || c !in clips) null
        else payload(t[c]).let { f ->
          VTrack(
            translation = f["translation"] as VChannel?,
            rotation = f["rotation"] as VChannel?,
            scale = f["scale"] as VChannel?,
            camera = f["camera"] as VChannel?,
            coverage = f["coverage"] as VChannel?,
            matrix = f["matrix"] as VChannel?,
            parameters = f["parameters"] as VChannel?,
          )
        }
      }
    }
    return VData(head.face, parts, Array(3) { c -> VClip(head.durations[c], head.fps[c], tracks[c]) })
  }

  private val cache = object : LinkedHashMap<String, VData>(32, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, VData>?) = size > AssetCacheSize
  }

  /** An asset loaded once per set of clips and kept (`createVectorAssetLoader`, 24 at most): never change what it returns. */
  fun load(kind: String, id: String, clips: IntArray): VData {
    val key = "$kind:$id:${clips.distinct().sorted().joinToString(",")}"
    synchronized(cache) { cache[key]?.let { return it } }
    val data = asset(kind, id, clips)
    synchronized(cache) { cache[key] = data }
    return data
  }

  fun shape(id: String, clips: IntArray) = load("shape", id, clips)

  /** The bot face is the bot body's asset. */
  fun eyes(id: String, clips: IntArray) =
    if (id == "none") throw IllegalArgumentException("Unknown vector avatar asset") else if (id == "bot") load("shape", "bot_blob", clips) else load("eyes", id, clips)

  fun eyewear(id: String, clips: IntArray) =
    if (id == "none") throw IllegalArgumentException("Unknown vector avatar asset") else load("eyewear", id, clips)

  fun accessory(id: String, clips: IntArray) =
    if (id == "none") throw IllegalArgumentException("Unknown vector avatar asset") else load("accessory", id, clips)

  /** The authored whole character [character] is, if a template is exactly it. */
  fun template(character: ResolvedCharacter, clips: IntArray): VData? {
    if (character.eyeSpacing != null) return null
    val match = templates.firstOrNull {
      it.authored == character.authored && it.shape == character.shape && it.eyes == character.eyes &&
        it.eyewear == character.eyewear && it.accessory == character.accessory
    } ?: return null
    return if (assets.containsKey("template:${match.id}")) load("template", match.id, clips) else null
  }

  /** Fills in every part and the paint, validating each id (`resolveAvatarCharacter`). Throws on anything that cannot be drawn. */
  fun resolve(look: AvatarLook, color: String? = null): ResolvedCharacter {
    val preset = look.preset?.also { require(it in presets && it != "legacy") { "Unknown avatar preset: $it" } }
    val base = preset?.let { presets[it] }
    fun part(value: String?, own: String?, list: List<String>, what: String): String {
      val v = value ?: own ?: throw IllegalArgumentException("A character without a preset needs its $what.")
      require(v in list) { "Unknown avatar $what: $v" }
      return v
    }
    val shape = part(look.shape, base?.shape, shapes, "shape")
    val eyes = part(look.eyes, base?.eyes, this.eyes, "eyes")
    val eyewear = part(look.eyewear, base?.eyewear, this.eyewear, "eyewear")
    val requested = part(look.accessory, base?.accessory, accessories, "accessory")
    val accessory = if (requested == "orb") "none" else requested
    val paint = when {
      color != null -> colors[color] ?: throw IllegalArgumentException("Unknown avatar color: $color")
      base?.bodyColor == true -> avatarSkinHex(base.paint)
      base != null -> colors[base.paint] ?: throw IllegalArgumentException("Unknown avatar color")
      else -> throw IllegalArgumentException("A character without a preset needs a color or a bodyColor.")
    }
    val spacing = look.eyeSpacing
    require(spacing == null || (spacing.isFinite() && spacing >= 0.5 && spacing <= 1.5)) { "Invalid avatar eye spacing." }
    val authored = preset != null && preset != "clippo" && spacing == null && eyes != "none" &&
      shape == base!!.shape && eyes == base.eyes && eyewear == base.eyewear && accessory == base.accessory
    return ResolvedCharacter(preset, shape, eyes, eyewear, accessory, paint, spacing, authored)
  }

  /** The raw bytes' reader. */
  class Reader(private val bytes: ByteArray, var at: Int) {
    fun u8(): Int = bytes[at++].toInt() and 0xff
    fun varint(): Int {
      var result = 0
      var shift = 0
      while (true) {
        val b = u8()
        result = result or ((b and 0x7f) shl shift)
        if (b < 0x80) return result
        shift += 7
      }
    }
    fun f64(): Double {
      var bits = 0L
      for (i in 0 until 8) bits = bits or ((u8().toLong()) shl (8 * i))
      return java.lang.Double.longBitsToDouble(bits)
    }
    fun str(): String {
      val n = varint()
      return String(bytes, at, n, Charsets.UTF_8).also { at += n }
    }
    fun rgb(): String = "#%02x%02x%02x".format(u8(), u8(), u8())
  }

  companion object {
    private val Kinds = arrayOf("shape", "eyes", "eyewear", "accessory", "template")
    const val AssetCacheSize = 24
    /** The shortest match the packer refers back to. */
    private const val MinMatch = 4

    /** Undoes the packer's LZ77 (`decompress` of `vector-pack.ts`). */
    fun decompress(input: ByteArray, from: Int, length: Int, size: Int): ByteArray {
      val out = ByteArray(size)
      var i = from
      val end = from + length
      var o = 0
      fun read(): Int {
        var byte = input[i++].toInt() and 0xff
        var n = byte and 127
        var shift = 7
        while (byte > 127) {
          byte = input[i++].toInt() and 0xff
          n += (byte and 127) shl shift
          shift += 7
        }
        return n
      }
      while (i < end) {
        var n = read()
        while (n > 0) { out[o++] = input[i++]; n-- }
        if (i >= end) break
        val len = read() + MinMatch
        var back = o - read()
        check(back >= 0 && o + len <= size) { "Vector payload: corrupt" }
        repeat(len) { out[o++] = out[back++] }
      }
      check(o == size) { "Vector payload: wrong size" }
      return out
    }
  }
}

/** `normalizeAvatarSkinColor` as `#rrggbb`. */
internal fun avatarSkinHex(hex: String): String {
  val rgb = hex.substring(1).toInt(16)
  return "#%06x".format(avatarSkinColor(rgb))
}
