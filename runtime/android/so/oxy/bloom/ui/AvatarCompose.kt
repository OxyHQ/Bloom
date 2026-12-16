// The character composer, a port of the DOM engine's `vector-compose.ts` (`runtime/web/src/agent-avatar-engine`): a
// character built from its parts is its shape's asset with the eyes, eyewear and accessory of their donor assets fitted onto
// it and retargeted to the shape's clips, or the template that is exactly it. Same steps, same numbers, same order, so a
// character's frames match the DOM's. Pure Kotlin.
package so.oxy.bloom.ui

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

internal typealias VMatrix = DoubleArray

internal object VMath {
  fun identity(): VMatrix = doubleArrayOf(1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0)

  fun multiply(a: VMatrix, b: VMatrix): VMatrix = VMatrix(16) { i ->
    val row = i % 4
    val col = i / 4
    a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1] + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3]
  }

  fun inverse(a: VMatrix): VMatrix {
    val m = Array(4) { r -> DoubleArray(8) { c -> if (c < 4) a[c * 4 + r] else if (c - 4 == r) 1.0 else 0.0 } }
    for (c in 0 until 4) {
      var pivot = c
      for (r in c + 1 until 4) if (abs(m[r][c]) > abs(m[pivot][c])) pivot = r
      val swap = m[c]; m[c] = m[pivot]; m[pivot] = swap
      val d = m[c][c]
      if (abs(d) < 1e-10) return identity()
      for (k in 0 until 8) m[c][k] /= d
      for (r in 0 until 4) if (r != c) {
        val f = m[r][c]
        for (k in 0 until 8) m[r][k] -= m[c][k] * f
      }
    }
    return VMatrix(16) { i -> m[i % 4][4 + i / 4] }
  }

  fun point(m: VMatrix, p: DoubleArray) = DoubleArray(3) { k -> m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k] }
  fun vector(m: VMatrix, p: DoubleArray) = DoubleArray(3) { k -> m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] }

  /** `values`: a channel at [frame], linear between samples (no normalising), or [fallback]. */
  fun values(c: VChannel?, width: Int, frame: Double, fallback: DoubleArray): DoubleArray {
    if (c == null) return fallback
    c.value?.let { return it }
    val a = c.samples!!
    val last = a.size / width - 1
    val i = min(floor(frame).toInt(), last)
    val j = min(i + 1, last)
    val f = frame - i
    return DoubleArray(width) { k -> a[i * width + k] * (1 - f) + a[j * width + k] * f }
  }

  /** The hypotenuse of every value (`Math.hypot(...values)`). */
  fun length(values: DoubleArray): Double {
    var sum = 0.0
    for (v in values) sum += v * v
    return sqrt(sum)
  }

  fun world(t: VTrack, frame: Double): VMatrix {
    if (t.matrix != null) return values(t.matrix, 16, frame, identity())
    val p = values(t.translation, 3, frame, doubleArrayOf(0.0, 0.0, 0.0))
    val q = values(t.rotation, 4, frame, doubleArrayOf(0.0, 0.0, 0.0, 1.0))
    val s = values(t.scale, 3, frame, doubleArrayOf(1.0, 1.0, 1.0))
    val length = length(q).let { if (it == 0.0 || it.isNaN()) 1.0 else it }
    val x = q[0] / length
    val y = q[1] / length
    val z = q[2] / length
    val w = q[3] / length
    val x2 = x + x
    val y2 = y + y
    val z2 = z + z
    val xx = x * x2
    val xy = x * y2
    val xz = x * z2
    val yy = y * y2
    val yz = y * z2
    val zz = z * z2
    val wx = w * x2
    val wy = w * y2
    val wz = w * z2
    return doubleArrayOf(
      (1 - yy - zz) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0.0,
      (xy - wz) * s[1], (1 - xx - zz) * s[1], (yz + wx) * s[1], 0.0,
      (xz + wy) * s[2], (yz - wx) * s[2], (1 - xx - yy) * s[2], 0.0,
      p[0], p[1], p[2], 1.0,
    )
  }

  fun shift(p: DoubleArray, s: Double = 1.0): VMatrix =
    doubleArrayOf(s, 0.0, 0.0, 0.0, 0.0, s, 0.0, 0.0, 0.0, 0.0, s, 0.0, p[0], p[1], p[2], 1.0)
}

private class VBounds(val min: DoubleArray, val max: DoubleArray) {
  val center = DoubleArray(3) { k -> (min[k] + max[k]) / 2 }
  val size = DoubleArray(3) { k -> max[k] - min[k] }
}

private class FitMesh(val points: Array<DoubleArray>, val faces: Array<IntArray>)

private class Baked(val i: Int, val part: VPart, val rest: VMatrix, var matrix: VMatrix, var points: Array<DoubleArray>)

private val RestTrack = VTrack(
  translation = VChannel(doubleArrayOf(0.0, 0.0, 0.0), null),
  rotation = VChannel(doubleArrayOf(0.0, 0.0, 0.0, 1.0), null),
  scale = VChannel(doubleArrayOf(1.0, 1.0, 1.0), null),
)

private val Headwear = setOf("felipe_beret", "beret", "beanie", "hat", "crown")

/** JavaScript's `Math.min(...values)` (Infinity for none). */
private fun minOf(values: Iterable<Double>): Double { var m = Double.POSITIVE_INFINITY; for (v in values) m = jsMin(m, v); return m }
private fun maxOf(values: Iterable<Double>): Double { var m = Double.NEGATIVE_INFINITY; for (v in values) m = jsMax(m, v); return m }
private fun jsMin(a: Double, b: Double) = if (a.isNaN() || b.isNaN()) Double.NaN else min(a, b)
private fun jsMax(a: Double, b: Double) = if (a.isNaN() || b.isNaN()) Double.NaN else max(a, b)

/** One composition of a character: the measures it takes of its donors, kept for the length of it (`restPartBounds`). */
private class Composer(val catalog: AvatarCatalog) {
  private val measured = java.util.IdentityHashMap<VPart, java.util.IdentityHashMap<VTrack, Pair<DoubleArray, DoubleArray>>>()

  fun bounds(data: VData, indices: List<Int>): VBounds {
    val min = doubleArrayOf(Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY)
    val max = doubleArrayOf(Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY)
    for (i in indices) {
      val track = data.clips[VAction.Idle].parts[i] ?: continue
      val part = data.parts[i]
      val tracks = measured.getOrPut(part) { java.util.IdentityHashMap() }
      val m = tracks.getOrPut(track) {
        val lo = doubleArrayOf(Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY)
        val hi = doubleArrayOf(Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY)
        val w = VMath.world(track, 0.0)
        for (p in part.points) {
          val v = VMath.point(w, p)
          for (k in 0 until 3) {
            lo[k] = jsMin(lo[k], v[k])
            hi[k] = jsMax(hi[k], v[k])
          }
        }
        lo to hi
      }
      for (k in 0 until 3) {
        min[k] = jsMin(min[k], m.first[k])
        max[k] = jsMax(max[k], m.second[k])
      }
    }
    if (!min[0].isFinite()) return VBounds(doubleArrayOf(-1.0, -1.0, 0.0), doubleArrayOf(1.0, 1.0, 1.0))
    return VBounds(min, max)
  }

  fun indices(d: VData, role: String) = d.parts.indices.filter { d.parts[it].role == role }

  /** The highest body surface under a point of the screen plane. */
  fun frontSurface(data: VData, bodyIndices: List<Int>): (Double, Double) -> Double {
    val triangles = ArrayList<Array<DoubleArray>>()
    val cells = HashMap<Long, ArrayList<Int>>()
    val cell = 0.12
    fun key(x: Int, y: Int) = (x.toLong() shl 32) xor (y.toLong() and 0xffffffffL)
    for (index in bodyIndices) {
      val track = data.clips[VAction.Idle].parts[index] ?: continue
      val m = VMath.world(track, 0.0)
      val points = data.parts[index].points.map { VMath.point(m, it) }
      for (face in data.parts[index].faces) {
        val t = Array(face.size) { points[face[it]] }
        val id = triangles.size
        triangles.add(t)
        val x0 = floor(minOf(t.map { it[0] }) / cell).toInt()
        val x1 = floor(maxOf(t.map { it[0] }) / cell).toInt()
        val y0 = floor(minOf(t.map { it[1] }) / cell).toInt()
        val y1 = floor(maxOf(t.map { it[1] }) / cell).toInt()
        for (x in x0..x1) for (y in y0..y1) cells.getOrPut(key(x, y)) { ArrayList() }.add(id)
      }
    }
    val cache = HashMap<Pair<Long, Long>, Double>()
    return { x, y ->
      // The DOM keys its cache by the point to five decimals.
      val k = Math.round(x * 1e5) to Math.round(y * 1e5)
      cache[k] ?: run {
        var z = Double.NEGATIVE_INFINITY
        for (i in cells[key(floor(x / cell).toInt(), floor(y / cell).toInt())] ?: emptyList<Int>()) {
          val (a, b, c) = triangles[i]
          val den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
          if (abs(den) < 1e-10) continue
          val u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
          val v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) z = jsMax(z, u * a[2] + v * b[2] + (1 - u - v) * c[2])
        }
        cache[k] = z
        z
      }
    }
  }

  fun meshes(data: VData, selected: List<Int>) = selected.map { i ->
    val w = VMath.world(data.clips[VAction.Idle].parts[i] ?: RestTrack, 0.0)
    FitMesh(Array(data.parts[i].points.size) { j -> VMath.point(w, data.parts[i].points[j]) }, data.parts[i].faces)
  }

  fun vertical(meshes: List<FitMesh>, x: Double, z: Double, top: Boolean, flat: Boolean = false): Double {
    var result = if (top) Double.NEGATIVE_INFINITY else Double.POSITIVE_INFINITY
    for (mesh in meshes) for (face in mesh.faces) {
      val a = mesh.points[face[0]]
      val b = mesh.points[face[1]]
      val c = mesh.points[face[2]]
      if (flat) {
        for ((p, q) in arrayOf(a to b, b to c, c to a)) {
          val dx = q[0] - p[0]
          if (abs(dx) < 1e-9) continue
          val t = (x - p[0]) / dx
          if (t < 0 || t > 1) continue
          val y = p[1] + (q[1] - p[1]) * t
          result = if (top) jsMax(result, y) else jsMin(result, y)
        }
        continue
      }
      val det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
      if (abs(det) < 1e-10) continue
      val u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det
      val v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det
      if (jsMin(jsMin(u, v), 1 - u - v) < -1e-7) continue
      val y = u * a[1] + v * b[1] + (1 - u - v) * c[1]
      result = if (top) jsMax(result, y) else jsMin(result, y)
    }
    return result
  }

  fun meshContact(body: List<FitMesh>, attached: List<FitMesh>, flat: Boolean = false): Double {
    val points = attached.flatMap { it.points.asList() }
    val minX = minOf(points.map { it[0] })
    val maxX = maxOf(points.map { it[0] })
    val minZ = minOf(points.map { it[2] })
    val maxZ = maxOf(points.map { it[2] })
    var shift = Double.NEGATIVE_INFINITY
    fun sample(x: Double, z: Double) {
      val top = vertical(body, x, z, true, flat)
      val bottom = vertical(attached, x, z, false, flat)
      if (top.isFinite() && bottom.isFinite()) shift = jsMax(shift, top - bottom)
    }
    for (x in 0..12) for (z in 0..12) sample(minX + ((maxX - minX) * x) / 12, minZ + ((maxZ - minZ) * z) / 12)
    for (mesh in body) {
      var i = 0
      while (i < mesh.points.size) {
        val p = mesh.points[i]
        sample(p[0], if (flat) (minZ + maxZ) / 2 else p[2])
        i += max(1, mesh.points.size / 128)
      }
    }
    return if (shift.isFinite()) shift else 0.0
  }

  fun containsXY(body: List<FitMesh>, x: Double, y: Double): Boolean {
    for (mesh in body) for (f in mesh.faces) {
      val a = mesh.points[f[0]]
      val b = mesh.points[f[1]]
      val c = mesh.points[f[2]]
      val den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
      if (abs(den) < 1e-10) continue
      val u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
      val v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
      if (jsMin(jsMin(u, v), 1 - u - v) >= -1e-6) return true
    }
    return false
  }

  /** Every [step]th point (`points.filter((_, i) => i % step === 0)`). */
  fun every(points: List<DoubleArray>, of: Int): List<DoubleArray> {
    val step = max(1, points.size / of)
    return points.filterIndexed { i, _ -> i % step == 0 }
  }

  /** Offsets of `x * width * factor` for x and y in `-range..range`, nearest first. */
  fun sortedCandidates(range: Int, width: Double, factor: Double): List<DoubleArray> {
    val candidates = ArrayList<DoubleArray>()
    for (x in -range..range) for (y in -range..range) candidates.add(doubleArrayOf(x * width * factor, y * width * factor, 0.0))
    return candidates.sortedBy { hypot(it[0], it[1]) }
  }

  /** One translation for the complete face. */
  fun fitFaceTranslation(body: List<FitMesh>, points: List<DoubleArray>, width: Double): DoubleArray {
    val sample = every(points, 128)
    fun inside(dx: Double, dy: Double) = sample.all { p -> containsXY(body, p[0] + dx, p[1] + dy) }
    if (inside(0.0, 0.0)) return doubleArrayOf(0.0, 0.0, 0.0)
    return sortedCandidates(16, width, 0.015).firstOrNull { inside(it[0], it[1]) } ?: doubleArrayOf(0.0, 0.0, 0.0)
  }

  /** Fits complete assemblies once, preserving their proportions throughout the gaze range. */
  fun fitGazePlacement(reference: VFace, body: List<FitMesh>, points: List<DoubleArray>, width: Double): Pair<DoubleArray, Double> {
    if (reference.restBasis == null) return doubleArrayOf(0.0, 0.0, 0.0) to 1.0
    val sample = every(points, 160)
    val looks = ArrayList<VectorLook>()
    for (yaw in doubleArrayOf(-0.6, 0.0, 0.6)) for (pitch in doubleArrayOf(-0.45, 0.0, 0.45)) looks.add(VectorLook(yaw, pitch, 1.0))
    val projections = looks.map { prepareReferenceFaceProjection(reference, it) }
    fun fits(offset: DoubleArray, scale: Double, vertices: List<DoubleArray> = sample) = projections.all { project ->
      vertices.all { p ->
        val q = project(
          doubleArrayOf(
            reference.center[0] + (p[0] - reference.center[0]) * scale + offset[0],
            reference.center[1] + (p[1] - reference.center[1]) * scale + offset[1],
            p[2] * scale,
          ),
        )
        containsXY(body, q[0], q[1])
      }
    }
    val zero = doubleArrayOf(0.0, 0.0, 0.0)
    if (fits(zero, 1.0) && fits(zero, 1.0, points)) return zero to 1.0
    val candidates = sortedCandidates(8, width, 0.025)
    for (step in 0..14) {
      val scale = 1 - step * 0.05
      val offset = candidates.firstOrNull { fits(it, scale) && fits(it, scale, points) }
      if (offset != null) return offset to scale
    }
    return zero to 1.0
  }

  fun eyePair(data: VData, selected: List<Int>): Pair<VBounds, VBounds> {
    val all = bounds(data, selected)
    val left = selected.filter { bounds(data, listOf(it)).center[0] < all.center[0] }
    val right = selected.filter { it !in left }
    fun anchor(parts: List<Int>) = parts.map { bounds(data, listOf(it)) }
      .reduce { largest, candidate -> if (candidate.size[0] * candidate.size[1] > largest.size[0] * largest.size[1]) candidate else largest }
    return if (left.isNotEmpty() && right.isNotEmpty()) anchor(left) to anchor(right) else all to all
  }

  /** Clip-shaped bodies use a larger paired eye target. */
  fun sizedShapeFace(base: VData, shape: String): VData {
    if (shape != "clippo") return base
    val selected = indices(base, "eye")
    if (selected.isEmpty()) return base
    val pair = eyePair(base, selected)
    val middle = (pair.first.center[0] + pair.second.center[0]) / 2
    val factor = 1.2
    return base.withParts(
      base.parts.mapIndexedTo(ArrayList()) { i, part ->
        if (i !in selected) return@mapIndexedTo part
        val rest = VMath.world(base.clips[VAction.Idle].parts[i] ?: RestTrack, 0.0)
        val back = VMath.inverse(rest)
        val center = (if (bounds(base, listOf(i)).center[0] < middle) pair.first else pair.second).center
        fun scalePoint(p: DoubleArray): DoubleArray {
          val q = VMath.point(rest, p)
          q[0] = center[0] + (q[0] - center[0]) * factor
          q[1] = center[1] + (q[1] - center[1]) * factor
          return VMath.point(back, q)
        }
        fun scaleDelta(p: DoubleArray): DoubleArray {
          val q = VMath.vector(rest, p)
          q[0] = q[0] * factor
          q[1] = q[1] * factor
          return VMath.vector(back, q)
        }
        part.copy(
          points = Array(part.points.size) { scalePoint(part.points[it]) },
          delta0 = part.delta0?.let { d -> Array(d.size) { scaleDelta(d[it]) } },
          delta1 = part.delta1?.let { d -> Array(d.size) { scaleDelta(d[it]) } },
        )
      },
    )
  }

  /** Keeps the face in the upper central region of these broad, concave silhouettes. */
  fun centeredShapeFace(base: VData, shape: String): VData {
    if (shape !in setOf("star", "cloud", "bot_star", "bot_cloud")) return base
    val eyeIds = indices(base, "eye")
    if (eyeIds.isEmpty()) return base
    val body = bounds(base, indices(base, "body"))
    val eyes = bounds(base, eyeIds)
    val offset = doubleArrayOf(body.center[0] - eyes.center[0], body.center[1] + body.size[1] * 0.07 - eyes.center[1], 0.0)
    val localOffset = VMath.vector(VMath.inverse(VMath.world(base.clips[VAction.Idle].parts[eyeIds[0]] ?: RestTrack, 0.0)), offset)
    val reference = base.referenceFace
    val face = reference?.let {
      VFace(
        doubleArrayOf(it.center[0] + localOffset[0], it.center[1] + localOffset[1]),
        it.radius, it.gazeScale, it.restBasis, it.restQuaternion, it.sphereRadius,
        it.eyePlanes?.map { plane -> VPlane(DoubleArray(plane.center.size) { k -> plane.center[k] + localOffset[k] }, plane.normal) },
      )
    }
    return base.withParts(
      base.parts.mapIndexedTo(ArrayList()) { i, part ->
        if (i !in eyeIds) return@mapIndexedTo part
        val rest = VMath.world(base.clips[VAction.Idle].parts[i] ?: RestTrack, 0.0)
        val delta = VMath.vector(VMath.inverse(rest), offset)
        part.copy(points = Array(part.points.size) { j -> DoubleArray(part.points[j].size) { k -> part.points[j][k] + delta[k] } })
      },
      face,
    )
  }

  /** Brings the virtual facial carrier closer without changing eye width, tilt or neutral XY. */
  fun seatReferenceCarrier(data: VData): VData {
    val face = data.referenceFace
    val radius = face?.sphereRadius
    if (face == null || radius == null || radius == 0.0 || face.eyePlanes.isNullOrEmpty()) return data
    val eyes = indices(data, "eye")
    if (eyes.isEmpty()) return data
    var pull = radius * 0.18
    for (yaw in doubleArrayOf(-0.6, 0.0, 0.6)) for (pitch in doubleArrayOf(-0.45, 0.0, 0.45)) {
      val coefficient = cos(yaw) * cos(pitch)
      val project = prepareReferenceFaceProjection(face, VectorLook(yaw, pitch, 1.0))
      for (i in eyes) for (point in data.parts[i].points) {
        val projected = project(point)
        pull = jsMin(pull, (projected[2] - 0.012) / coefficient)
      }
    }
    if (pull <= 0.001) return data
    val seated = VFace(
      face.center, face.radius, face.gazeScale, face.restBasis, face.restQuaternion, radius - pull,
      face.eyePlanes.map { plane -> VPlane(DoubleArray(plane.center.size) { k -> if (k == 2) plane.center[k] - pull else plane.center[k] }, plane.normal) },
    )
    return data.withParts(
      data.parts.mapTo(ArrayList()) { part ->
        if (part.role == "eye" || part.role == "eyewear") part.copy(points = Array(part.points.size) { j -> val p = part.points[j]; doubleArrayOf(p[0], p[1], p[2] - pull) })
        else part
      },
      seated,
    )
  }

  /** Reduces excess front relief while preserving each assembly and its authored tracks. */
  fun seatLegacyAssemblies(data: VData, accessory: String): VData {
    if (data.referenceFace != null) return data
    var result = data
    val bodyIds = indices(data, "body")
    val maximumPull = bounds(data, bodyIds).size[0] * 0.08
    for (role in listOf("eye", "eyewear", "accessory")) {
      if (role == "accessory" && accessory != "bow") continue
      val selected = indices(result, role)
      if (selected.isEmpty()) continue
      val contact = frontSurface(result, if (role == "eyewear") bodyIds + indices(result, "eye") else bodyIds)
      class Assembly(val i: Int, val matrix: VMatrix, val part: VPart)
      class Sample(val p: DoubleArray, val skin: Double, val gap: Double)
      val assemblies = selected.map { i -> Assembly(i, VMath.world(result.clips[VAction.Idle].parts[i] ?: RestTrack, 0.0), result.parts[i]) }
      val samples = assemblies.flatMap { a ->
        a.part.points.map { local ->
          val p = VMath.point(a.matrix, local)
          val skin = contact(p[0], p[1])
          Sample(p, skin, p[2] - skin)
        }
      }
      val finite = samples.filter { it.skin.isFinite() }
      if (finite.isEmpty()) continue
      val gaps = finite.map { it.gap }.sorted()
      val compress = gaps[floor((gaps.size - 1) * 0.9).toInt()] > 0.14
      val factor = if (compress) (if (role == "accessory") 0.72 else 0.65) else 1.0
      val anchor = minOf(samples.map { it.p[2] })
      var correction = Double.NEGATIVE_INFINITY
      for (s in finite) correction = jsMax(correction, s.skin + jsMin(0.012, s.gap) - (anchor + (s.p[2] - anchor) * factor))
      correction = jsMax(0.0, correction)
      val minimum = minOf(finite.map { anchor + (it.p[2] - anchor) * factor + correction - it.skin })
      val pull = if (minimum > 0.025) jsMin(maximumPull, minimum - 0.012) else 0.0
      val offset = anchor * (1 - factor) + correction - pull
      if (factor == 1.0 && offset == 0.0) continue
      val current = result
      result = current.withParts(
        current.parts.mapIndexedTo(ArrayList()) { i, part ->
          val assembly = assemblies.firstOrNull { it.i == i } ?: return@mapIndexedTo part
          val back = VMath.inverse(assembly.matrix)
          fun deform(p: DoubleArray): DoubleArray {
            val q = VMath.point(assembly.matrix, p)
            q[2] = q[2] * factor + offset
            return VMath.point(back, q)
          }
          fun delta(p: DoubleArray): DoubleArray {
            val q = VMath.vector(assembly.matrix, p)
            q[2] = q[2] * factor
            return VMath.vector(back, q)
          }
          part.copy(
            points = Array(part.points.size) { deform(part.points[it]) },
            delta0 = part.delta0?.let { d -> Array(d.size) { delta(d[it]) } },
            delta1 = part.delta1?.let { d -> Array(d.size) { delta(d[it]) } },
          )
        },
      )
    }
    return result
  }

  /** The eye carrier owns the head's rotation; a body's roll can be independent of the face. */
  fun head(data: VData, action: Int, frame: Double): VMatrix {
    val b = indices(data, "body").firstOrNull() ?: 0
    val e = indices(data, "eye").firstOrNull() ?: b
    val bt = data.clips[action].parts.getOrNull(b) ?: RestTrack
    val et = data.clips[action].parts.getOrNull(e) ?: bt
    return VMath.world(if (data.referenceFace != null) bt else bt.copy(rotation = et.rotation, matrix = null), frame)
  }

  /** `composeVectorGeometry`: the character's parts fitted and retargeted, before paint. */
  fun compose(character: ResolvedCharacter, clips: IntArray): VData {
    catalog.template(character, clips)?.let { return seatLegacyAssemblies(sizedShapeFace(it, character.shape), character.accessory) }
    val base = centeredShapeFace(catalog.shape(character.shape, clips), character.shape)
    val preserveEyes = base.referenceFace != null && character.eyes == "bot"
    val kept = base.parts.indices.filter { i ->
      val p = base.parts[i]
      !(p.role == "eyewear" || p.role == "accessory" || (p.role == "eye" && !preserveEyes))
    }
    var result = VData(
      base.referenceFace,
      kept.mapTo(ArrayList()) { base.parts[it] },
      Array(3) { a -> VClip(base.clips[a].duration, base.clips[a].fps, kept.mapTo(ArrayList()) { base.clips[a].parts.getOrNull(it) }) },
    )
    val bodyIndices = indices(base, "body")
    val body = bounds(base, bodyIndices)
    val eyeIndices = indices(base, "eye")
    val face = if (eyeIndices.isNotEmpty()) bounds(base, eyeIndices) else body
    val bodyIndex = bodyIndices.firstOrNull() ?: 0
    val eyeIndex = eyeIndices.firstOrNull() ?: bodyIndex
    val targetRestInverse = VMath.inverse(head(base, VAction.Idle, 0.0))
    val carriers = HashMap<Int, HashMap<Int, VMatrix>>()
    fun carrierAt(action: Int, frame: Int): VMatrix =
      carriers.getOrPut(action) { HashMap() }.getOrPut(frame) { VMath.multiply(head(base, action, frame.toDouble()), targetRestInverse) }
    val carrierChannels = HashMap<Int, VChannel>()
    fun carrierChannel(action: Int): VChannel = carrierChannels.getOrPut(action) {
      val clip = base.clips[action]
      val neutral = VMath.identity()
      val frames = ceil(clip.duration * clip.fps).toInt()
      val samples = DoubleArray((frames + 1) * 16)
      for (frame in 0..frames) VMath.multiply(carrierAt(action, frame), neutral).copyInto(samples, frame * 16)
      VChannel(null, samples)
    }
    class Selection(val role: String, val id: String, val load: () -> VData)
    val selections = ArrayList<Selection>()
    if (character.eyes != "none" && !preserveEyes) selections.add(Selection("eye", character.eyes) { catalog.eyes(character.eyes, clips) })
    if (character.eyewear != "none") selections.add(Selection("eyewear", character.eyewear) { catalog.eyewear(character.eyewear, clips) })
    if (character.accessory != "none") selections.add(Selection("accessory", character.accessory) { catalog.accessory(character.accessory, clips) })
    val spacing = character.eyeSpacing
    if (preserveEyes && spacing != null && spacing != 1.0) {
      val selected = indices(result, "eye")
      val pair = eyePair(result, selected)
      val middle = (pair.first.center[0] + pair.second.center[0]) / 2
      for (i in selected) {
        val m = VMath.world(result.clips[VAction.Idle].parts[i] ?: RestTrack, 0.0)
        val center = bounds(result, listOf(i)).center[0]
        val side = if (center < middle) pair.first else pair.second
        val dx = (side.center[0] - middle) * (spacing - 1)
        val delta = VMath.vector(VMath.inverse(m), doubleArrayOf(dx, 0.0, 0.0))
        val part = result.parts[i]
        result.parts[i] = part.copy(points = Array(part.points.size) { j -> DoubleArray(part.points[j].size) { k -> part.points[j][k] + delta[k] } })
      }
    }
    val donors = selections.map { Triple(it.role, it.id, it.load()) }
    for ((role, id, donor) in donors) {
      val selected = indices(donor, role)
      if (selected.isEmpty()) throw IllegalStateException("Vector donor has no $role: $id")
      val donorBody = bounds(donor, indices(donor, "body"))
      val group = bounds(donor, selected)
      val donorFace = bounds(donor, indices(donor, "eye"))
      val facial = role == "eye" || role == "eyewear"
      val circle = catalog.shape("circle", clips)
      val finalEyes = indices(result, "eye")
      val fittedFace = if (role == "eyewear" && finalEyes.isNotEmpty()) bounds(result, finalEyes) else face
      val targetPair = eyePair(if (role == "eyewear") result else base, if (role == "eyewear") finalEyes else eyeIndices)
      val sourcePair = eyePair(donor, indices(donor, "eye"))
      fun meanHeight(pair: Pair<VBounds, VBounds>) = (pair.first.size[1] + pair.second.size[1]) / 2
      var scale = when (role) {
        "eye" -> jsMin(
          meanHeight(targetPair) / jsMax(0.01, meanHeight(eyePair(circle, indices(circle, "eye")))),
          (body.size[0] * 0.8) / jsMax(0.01, group.size[0]),
        )
        "eyewear" -> jsMin(meanHeight(targetPair) / jsMax(0.01, meanHeight(sourcePair)), (body.size[0] * 0.96) / jsMax(0.01, group.size[0]))
        else -> jsMin(body.size[0] / donorBody.size[0], body.size[1] / donorBody.size[1])
      }
      val paired = sourcePair.first !== sourcePair.second
      if (role == "eye" && id != "cyclops" && paired) {
        val left = selected.filter { bounds(donor, listOf(it)).center[0] < donorFace.center[0] }
        val right = selected.filter { it !in left }
        val facingWidth = bounds(donor, left).max[0] - sourcePair.first.center[0] + sourcePair.second.center[0] - bounds(donor, right).min[0]
        val separation = targetPair.second.center[0] - targetPair.first.center[0]
        if (facingWidth > 0 && separation > 0) scale = jsMin(scale, (separation * 0.88) / facingWidth)
      }
      val from = (if (role == "eye") group.center else if (facial) donorFace.center else donorBody.center).copyOf()
      val to = (if (facial) fittedFace.center else body.center).copyOf()
      if (id == "cyclops" && character.shape == "rounded_head_two_ears") to[1] = body.center[1] - 0.14 * body.size[1]
      val headwear = role == "accessory" && id in Headwear
      var sizing = VMath.shift(doubleArrayOf(0.0, 0.0, 0.0), if (headwear) body.size[0] / donorBody.size[0] else scale)
      if (role == "accessory") {
        when (id) {
          "headphones" -> {
            from[1] = donorBody.center[1]
            to[1] = body.center[1]
            sizing = doubleArrayOf(
              body.size[0] / donorBody.size[0], 0.0, 0.0, 0.0,
              0.0, body.size[1] / donorBody.size[1], 0.0, 0.0,
              0.0, 0.0, jsMax(0.5, body.size[2] / jsMax(0.1, donorBody.size[2])), 0.0,
              0.0, 0.0, 0.0, 1.0,
            )
          }
          "bow" -> {
            from[1] = donorBody.min[1]
            to[1] = body.min[1]
          }
          else -> {
            from[1] = donorBody.max[1]
            to[1] = body.max[1]
          }
        }
      }
      val fit = VMath.multiply(VMath.shift(to), VMath.multiply(sizing, VMath.shift(DoubleArray(from.size) { -from[it] })))
      val baked = selected.map { i ->
        val part = donor.parts[i]
        val rest = VMath.world(donor.clips[VAction.Idle].parts[i] ?: RestTrack, 0.0)
        val matrix = VMath.multiply(fit, rest)
        Baked(i, part, rest, matrix, Array(part.points.size) { VMath.point(matrix, part.points[it]) })
      }
      if (role == "eye" && id != "cyclops" && paired) {
        for (v in baked) {
          val side = if (bounds(donor, listOf(v.i)).center[0] < donorFace.center[0]) 0 else 1
          val sourceCenter = VMath.point(fit, (if (side == 0) sourcePair.first else sourcePair.second).center)
          val target = (if (side == 0) targetPair.first else targetPair.second).center
          val delta = doubleArrayOf(target[0] - sourceCenter[0], target[1] - sourceCenter[1], 0.0)
          v.points = Array(v.points.size) { j -> DoubleArray(v.points[j].size) { k -> v.points[j][k] + delta[k] } }
          v.matrix = VMath.multiply(VMath.shift(delta), v.matrix)
        }
      }
      if (role == "eyewear") {
        val sourceCenter = DoubleArray(3) { k -> (sourcePair.first.center[k] + sourcePair.second.center[k]) / 2 }
        val targetCenter = DoubleArray(3) { k -> (targetPair.first.center[k] + targetPair.second.center[k]) / 2 }
        val sourceGap = hypot(sourcePair.second.center[0] - sourcePair.first.center[0], sourcePair.second.center[1] - sourcePair.first.center[1])
        val targetGap = hypot(targetPair.second.center[0] - targetPair.first.center[0], targetPair.second.center[1] - targetPair.first.center[1])
        val uniform = jsMax(scale, targetGap / jsMax(0.001, sourceGap))
        val angle = atan2(targetPair.second.center[1] - targetPair.first.center[1], targetPair.second.center[0] - targetPair.first.center[0]) -
          atan2(sourcePair.second.center[1] - sourcePair.first.center[1], sourcePair.second.center[0] - sourcePair.first.center[0])
        if (id == "monocle") {
          val side = group.center[0] < donorFace.center[0]
          (if (side) sourcePair.first else sourcePair.second).center.copyInto(sourceCenter)
          (if (side) targetPair.first else targetPair.second).center.copyInto(targetCenter)
        }
        val rotation = doubleArrayOf(cos(angle), sin(angle), 0.0, 0.0, -sin(angle), cos(angle), 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0)
        val rigid = VMath.multiply(
          VMath.shift(targetCenter),
          VMath.multiply(rotation, VMath.multiply(VMath.shift(doubleArrayOf(0.0, 0.0, 0.0), uniform), VMath.shift(DoubleArray(3) { -sourceCenter[it] }))),
        )
        for (v in baked) {
          v.matrix = VMath.multiply(rigid, v.rest)
          v.points = Array(v.part.points.size) { VMath.point(v.matrix, v.part.points[it]) }
        }
      }
      if (role == "eye" && id != "cyclops" && spacing != null) {
        for (v in baked) {
          val center = bounds(donor, listOf(v.i)).center[0]
          val side = if (center < group.center[0]) targetPair.first else targetPair.second
          val middle = (targetPair.first.center[0] + targetPair.second.center[0]) / 2
          val dx = (side.center[0] - middle) * (spacing - 1)
          v.points = Array(v.points.size) { j -> val p = v.points[j]; doubleArrayOf(p[0] + dx, p[1], p[2]) }
        }
      }
      val reference = base.referenceFace
      if (headwear) {
        val targetMesh = meshes(base, bodyIndices)
        val sourceMesh = meshes(circle, indices(circle, "body"))
        val targetContact = meshContact(targetMesh, baked.map { FitMesh(it.points, it.part.faces) }, reference != null)
        val authoredContact = meshContact(sourceMesh, meshes(donor, selected), reference != null)
        val appliedScale = body.size[0] / donorBody.size[0]
        val dy = targetContact - jsMax(0.0, authoredContact) * appliedScale - body.size[1] * 0.004
        for (v in baked) v.points = Array(v.points.size) { j -> val p = v.points[j]; doubleArrayOf(p[0], p[1] + dy, p[2]) }
      }
      if (role == "accessory" && (id == "orb" || id == "three_lobe" || id == "bow")) {
        val top = id != "bow"
        val targetPoints = baked.flatMap { it.points.asList() }
        val targetX = (minOf(targetPoints.map { it[0] }) + maxOf(targetPoints.map { it[0] })) / 2
        val sourceBody = meshes(circle, indices(circle, "body"))
        val targetBody = meshes(base, bodyIndices)
        val sourceSurface = vertical(sourceBody, group.center[0], 0.0, top, true)
        val targetSurface = vertical(targetBody, targetX, 0.0, top, true)
        val sourceEdge = if (top) group.min[1] else group.max[1]
        val targetEdge = if (top) minOf(targetPoints.map { it[1] }) else maxOf(targetPoints.map { it[1] })
        if (sourceSurface.isFinite() && targetSurface.isFinite()) {
          val dy = targetSurface - targetEdge - (sourceSurface - sourceEdge) * scale
          for (v in baked) v.points = Array(v.points.size) { j -> val p = v.points[j]; doubleArrayOf(p[0], p[1] + dy, p[2]) }
        }
      }
      if (role == "accessory" && id == "bow") {
        val front = frontSurface(base, bodyIndices)
        var lift = 0.0
        for (v in baked) for (p in v.points) {
          val surface = front(p[0], p[1])
          if (surface.isFinite()) lift = jsMax(lift, surface - p[2] + 0.012)
        }
        if (lift > 0) for (v in baked) v.points = Array(v.points.size) { j -> val p = v.points[j]; doubleArrayOf(p[0], p[1], p[2] + lift) }
      }
      if (role == "eye" && reference != null) {
        val all = baked.flatMap { it.points.asList() }
        val translation = fitFaceTranslation(meshes(base, bodyIndices), all, body.size[0])
        val zMin = minOf(all.map { it[2] })
        val zMax = maxOf(all.map { it[2] })
        baked.forEachIndexed { layer, v ->
          val center = if (id == "cyclops") face.center else DoubleArray(2) { axis -> (minOf(v.points.map { it[axis] }) + maxOf(v.points.map { it[axis] })) / 2 }
          v.points = Array(v.points.size) { j ->
            val p = v.points[j]
            val x = p[0] + translation[0]
            val y = p[1] + translation[1]
            val depth = if (id == "cyclops") reference.sphereRadius ?: referenceFaceDepth(reference, center[0], center[1])
            else referenceFaceDepth(reference, x, y, center[0], center[1])
            doubleArrayOf(x, y, depth + layer * 0.012 + ((p[2] - zMin) / jsMax(0.001, zMax - zMin)) * 0.004)
          }
        }
        val (offset, fitted) = fitGazePlacement(reference, meshes(base, bodyIndices), baked.flatMap { it.points.asList() }, body.size[0])
        if (offset[0] != 0.0 || offset[1] != 0.0 || fitted != 1.0) {
          for (v in baked) {
            v.points = Array(v.points.size) { j ->
              val p = v.points[j]
              doubleArrayOf(
                reference.center[0] + (p[0] - reference.center[0]) * fitted + offset[0],
                reference.center[1] + (p[1] - reference.center[1]) * fitted + offset[1],
                p[2] * fitted,
              )
            }
            if (fitted != 1.0) v.matrix = VMath.multiply(VMath.shift(doubleArrayOf(0.0, 0.0, 0.0), fitted), v.matrix)
          }
        }
      } else if (facial) {
        val front = frontSurface(base, bodyIndices)
        var offset = 0.0
        for (v in baked) {
          if (role == "eyewear" && Regex("arm", RegexOption.IGNORE_CASE).containsMatchIn(v.part.label)) continue
          val zMax = maxOf(v.points.map { it[2] })
          val zMin = minOf(v.points.map { it[2] })
          for (p in v.points) {
            if (role == "eyewear" && p[2] < zMin + (zMax - zMin) * 0.6) continue
            val z = front(p[0], p[1])
            if (z.isFinite()) offset = jsMax(offset, z - p[2] + 0.012)
          }
        }
        for (v in baked) v.points = Array(v.points.size) { j -> val p = v.points[j]; doubleArrayOf(p[0], p[1], p[2] + offset) }
      }
      var headPivot: DoubleArray? = null
      if (reference != null && headwear) {
        val headPoints = baked.flatMap { it.points.asList() }
        val targetMesh = meshes(base, bodyIndices)
        var contact = Double.NEGATIVE_INFINITY
        for (p in headPoints) {
          if (p[2] < 0.012) continue
          val top = vertical(targetMesh, p[0], 0.0, true, true)
          if (!top.isFinite()) continue
          val distance = top - p[1]
          if (distance > contact) {
            contact = distance
            headPivot = p.copyOf()
          }
        }
        headPivot?.let { pivot ->
          val dy = contact - body.size[1] * 0.004
          for (v in baked) v.points = Array(v.points.size) { j -> val p = v.points[j]; doubleArrayOf(p[0], p[1] + dy, p[2]) }
          pivot[1] = pivot[1] + dy
        }
      }
      val retargetEye = role == "eye" && reference == null
      val donorRestHead = if (retargetEye) head(donor, VAction.Idle, 0.0) else null
      val relativeHeads = HashMap<Int, HashMap<Int, VMatrix>>()
      for (v in baked) {
        val restInverse = if (retargetEye) VMath.inverse(v.rest) else null
        val partFit = if (retargetEye) VMath.multiply(v.matrix, restInverse!!) else null
        val partFitInverse = if (retargetEye) VMath.inverse(partFit!!) else null
        val matrix = v.matrix
        result.parts.add(
          v.part.copy(
            id = "$role:$id:${v.part.id}",
            points = v.points,
            face = facial && reference != null,
            head = role == "accessory" && reference != null,
            headPivot = headPivot,
            delta0 = v.part.delta0?.let { d -> Array(d.size) { VMath.vector(matrix, d[it]) } },
            delta1 = v.part.delta1?.let { d -> Array(d.size) { VMath.vector(matrix, d[it]) } },
          ),
        )
        for (action in VAction.All) {
          val clip = base.clips[action]
          val source = donor.clips[action]
          val track = source.parts.getOrNull(v.i) ?: donor.clips[VAction.Idle].parts.getOrNull(v.i) ?: RestTrack
          val frames = ceil(clip.duration * clip.fps).toInt()
          val matrices = if (retargetEye) DoubleArray((frames + 1) * 16) else null
          val parameters = DoubleArray((frames + 1) * 4)
          for (frame in 0..frames) {
            val seconds = frame / clip.fps
            val sourceFrame = (if (action == VAction.Idle) seconds % source.duration else jsMin(seconds, source.duration)) * source.fps
            if (retargetEye) {
              val carrier = carrierAt(action, frame)
              val relativeHead = relativeHeads.getOrPut(action) { HashMap() }
                .getOrPut(frame) { VMath.multiply(donorRestHead!!, VMath.inverse(head(donor, action, sourceFrame))) }
              val relative = VMath.multiply(relativeHead, VMath.multiply(VMath.world(track, sourceFrame), restInverse!!))
              val motion = VMath.multiply(VMath.multiply(partFit!!, relative), partFitInverse!!)
              VMath.multiply(carrier, motion).copyInto(matrices!!, frame * 16)
            }
            VMath.values(track.parameters, 4, sourceFrame, doubleArrayOf(0.0, 0.0, 0.0, 0.0)).copyInto(parameters, frame * 4)
          }
          val carrierTrack = clip.parts.getOrNull(if (facial) eyeIndex else bodyIndex) ?: RestTrack
          result.clips[action].parts.add(
            VTrack(
              translation = RestTrack.translation,
              rotation = RestTrack.rotation,
              scale = RestTrack.scale,
              matrix = if (retargetEye) VChannel(null, matrices) else carrierChannel(action),
              parameters = VChannel(null, parameters),
              camera = carrierTrack.camera,
              coverage = carrierTrack.coverage,
            ),
          )
        }
      }
      if (role == "eye") result = sizedShapeFace(result, character.shape)
    }
    return seatReferenceCarrier(seatLegacyAssemblies(result, character.accessory))
  }
}

/** `paintVectorCharacter`: the body's parts take the paint, an eye's ink and outline are made to read on it. */
internal fun paintVectorCharacter(data: VData, character: ResolvedCharacter): VData {
  val color = character.paint
  val readableEyeInk = resolveVectorEyeInk(data.parts.filter { it.role == "eye" }.map { it.color }, color)
  val sunglasses = character.eyewear in setOf("classic_sunglasses", "round_sunglasses", "separate_trapezoid_lenses")
  return data.withParts(
    data.parts.mapTo(ArrayList()) { p ->
      if (p.role == "body" || p.role == "hand" || p.bodyPaint) return@mapTo p.copy(color = color)
      if (p.role != "eye") return@mapTo p
      if (sunglasses) return@mapTo p.copy(opacity = 0.0, stroke = null, strokeWidth = null)
      val stroke = vectorEyeBaseOutline(character.eyes, p.color, color)
      if (readableEyeInk != null || stroke != null) p.copy(color = readableEyeInk ?: p.color, stroke = stroke ?: p.stroke, strokeWidth = if (stroke != null) 2.0 else p.strokeWidth)
      else p
    },
  )
}

private const val LightInk = "#f6f7f2"
private val GlintBaseStyles = setOf("sparkle_capsules", "highlight_capsules", "double_highlights")

private fun hexChannel(v: Int): Double {
  val c = v / 255.0
  return if (c <= 0.03928) c / 12.92 else Math.pow((c + 0.055) / 1.055, 2.4)
}

private fun hexLuminance(hex: String): Double? {
  val t = hex.trim()
  if (!Regex("#[0-9a-fA-F]{6}").matches(t)) return null
  val n = t.substring(1).toInt(16)
  return 0.2126 * hexChannel(n shr 16 and 0xff) + 0.7152 * hexChannel(n shr 8 and 0xff) + 0.0722 * hexChannel(n and 0xff)
}

/** WCAG contrast of two `#rrggbb` colours (`contrastRatio`; 1 when either does not parse). */
internal fun hexContrast(a: String, b: String): Double {
  val la = hexLuminance(a) ?: return 1.0
  val lb = hexLuminance(b) ?: return 1.0
  return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
}

/** `resolveVectorEyeInk`: one ink for every eye, light on a dark body. */
internal fun resolveVectorEyeInk(colors: List<String?>, bodyColor: String): String? {
  val inks = colors.mapTo(LinkedHashSet()) { it ?: "#171717" }
  val ink = inks.firstOrNull()
  if (inks.size != 1 || ink == null) return null
  return if (hexContrast(ink, bodyColor) < 3 && hexContrast(LightInk, bodyColor) > hexContrast(ink, bodyColor)) LightInk else null
}

/** `vectorEyeBaseOutline`: a light outline round the dark base of a glinting eye on a dark body. */
internal fun vectorEyeBaseOutline(style: String?, ink: String?, bodyColor: String): String? {
  if (style == null || style !in GlintBaseStyles || ink == null) return null
  return if (hexContrast(ink, bodyColor) < 3 && hexContrast(LightInk, bodyColor) >= 3 && hexContrast(ink, LightInk) >= 3) LightInk else null
}

/** The composed geometries, by character and clips (`loadVectorGeometry`, 24 at most). */
internal class VectorComposer(val catalog: AvatarCatalog) {
  private val cache = object : LinkedHashMap<String, VData>(32, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, VData>?) = size > 24
  }

  fun geometry(character: ResolvedCharacter, clips: IntArray): VData {
    val wanted = clips.distinct().sorted().toIntArray()
    val key = "${character.geometryKey}|${wanted.joinToString(",")}"
    synchronized(cache) { cache[key]?.let { return it } }
    val data = Composer(catalog).compose(character, wanted)
    synchronized(cache) { cache[key] = data }
    return data
  }

  /** The geometry in the character's paint (`composeVectorCharacter`). */
  fun character(character: ResolvedCharacter, clips: IntArray): VData = paintVectorCharacter(geometry(character, clips), character)
}
