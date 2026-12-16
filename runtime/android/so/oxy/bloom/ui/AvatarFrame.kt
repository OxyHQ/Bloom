// A character's frame, a port of the DOM engine's `vector-frame.ts` (`renderVectorFrame`), `vector-face.ts`,
// `vector-contour.ts`, `vector-visibility.ts` and `vector-mood.ts` (`runtime/web/src/agent-avatar-engine`): each part's
// mesh posed by its clip at a time, projected to the 320 canvas, outlined, and cut where another part hides it (a depth pass
// whose hidden regions are traced as vector contours). The same numbers in the same order as the DOM, including its `Float32Array`
// depth buffers and the precision its path data is written at, so a frame matches the DOM's. Pure Kotlin.
package so.oxy.bloom.ui

import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** A reference face's head direction (`VectorLook`). */
internal class VectorLook(val yaw: Double, val pitch: Double, val mix: Double)

/** A procedural pose laid over the clips (`VectorMotionPose`). */
internal class VectorMotion(val yaw: Double, val pitch: Double, val roll: Double, val bob: Double, val scale: Double, val lid: Double)

/** A path of a frame: the part it is ([index]), its outline and the region another part hides of it, as subpaths of x, y pairs. */
internal class VectorDrawPath(
  val index: Int,
  val role: String?,
  val outline: List<DoubleArray>,
  val fill: String,
  val opacity: Double,
  val fillOpacity: Double,
  val stroke: String?,
  val strokeWidth: Double?,
) {
  /** What hides it (null: nothing); subpaths without the frame-sized rectangle a clip is cut from. */
  var clip: List<DoubleArray>? = null
}

private fun vRotate(p: DoubleArray, q: DoubleArray): DoubleArray {
  val x = q[0]
  val y = q[1]
  val z = q[2]
  val w = q[3]
  val px = p[0]
  val py = p[1]
  val pz = p[2]
  val tx = 2 * (y * pz - z * py)
  val ty = 2 * (z * px - x * pz)
  val tz = 2 * (x * py - y * px)
  return doubleArrayOf(px + w * tx + y * tz - z * ty, py + w * ty + z * tx - x * tz, pz + w * tz + x * ty - y * tx)
}

/** `rotateVectorInPlace`. */
private fun rotateInPlace(point: DoubleArray, q: DoubleArray) {
  val x = point[0]
  val y = point[1]
  val z = point[2]
  val qx = q[0]
  val qy = q[1]
  val qz = q[2]
  val qw = q[3]
  val tx = 2 * (qy * z - qz * y)
  val ty = 2 * (qz * x - qx * z)
  val tz = 2 * (qx * y - qy * x)
  point[0] = x + qw * tx + qy * tz - qz * ty
  point[1] = y + qw * ty + qz * tx - qx * tz
  point[2] = z + qw * tz + qx * ty - qy * tx
}

private fun vClamp(v: Double, lo: Double, hi: Double) = max(lo, min(hi, v))
private fun finiteOr(v: Double, or: Double) = if (v.isFinite()) v else or

/** A single tangent plane per attachment (`referenceFaceDepth`). */
internal fun referenceFaceDepth(face: VFace, x: Double, y: Double, anchorX: Double = x, anchorY: Double = y): Double {
  val planes = face.eyePlanes ?: return 0.24
  val plane = planes.reduce { best, p ->
    if (hypot(p.center[0] - anchorX, p.center[1] - anchorY) < hypot(best.center[0] - anchorX, best.center[1] - anchorY)) p else best
  }
  return plane.center[2] - ((x - plane.center[0]) * plane.normal[0] + (y - plane.center[1]) * plane.normal[1]) / max(0.05, plane.normal[2])
}

/** Absolute target gaze blends from the authored head orientation (`prepareReferenceFaceProjection`). */
internal fun prepareReferenceFaceProjection(face: VFace, look: VectorLook): (DoubleArray) -> DoubleArray {
  val basis = face.restBasis
  val rest = face.restQuaternion
  if (basis == null || rest == null || look.mix <= 0) return { it }
  val mix = vClamp(finiteOr(look.mix, 0.0), 0.0, 1.0)
  val yaw = vClamp(finiteOr(look.yaw, 0.0), -0.6, 0.6)
  val pitch = vClamp(finiteOr(look.pitch, 0.0), -0.45, 0.45)
  val sy = sin(yaw / 2)
  val cy = cos(yaw / 2)
  val sx = sin(pitch / 2)
  val cx = cos(pitch / 2)
  val target = doubleArrayOf(sx * cy, cx * sy, sx * sy, cx * cy)
  var dot = 0.0
  for (i in rest.indices) dot += rest[i] * target[i]
  val sign = if (dot < 0) -1 else 1
  val q = DoubleArray(rest.size) { i -> rest[i] * (1 - mix) + target[i] * mix * sign }
  val length = VMath.length(q).let { if (it == 0.0 || it.isNaN()) 1.0 else it }
  val normalized = DoubleArray(q.size) { q[it] / length }
  return { point ->
    val source = doubleArrayOf(point[0] - face.center[0], point[1] - face.center[1], point[2])
    val neutral = DoubleArray(3) { i -> basis[i * 3] * source[0] + basis[i * 3 + 1] * source[1] + basis[i * 3 + 2] * source[2] }
    val result = vRotate(neutral, normalized)
    doubleArrayOf(result[0] + face.center[0], result[1] + face.center[1], result[2])
  }
}

/** Headwear turns as one rigid object about the body (`prepareReferenceHeadProjection`). */
internal fun prepareReferenceHeadProjection(face: VFace, look: VectorLook, pivot: DoubleArray? = null): (DoubleArray) -> DoubleArray {
  val amount = vClamp(finiteOr(look.mix, 0.0), 0.0, 1.0)
  if (amount == 0.0) return { it }
  val yaw = vClamp(finiteOr(look.yaw, 0.0), -0.6, 0.6)
  val pitch = vClamp(finiteOr(look.pitch, 0.0), -0.45, 0.45)
  val sy = sin(yaw / 2)
  val cy = cos(yaw / 2)
  val sx = sin(pitch / 2)
  val cx = cos(pitch / 2)
  val q = doubleArrayOf(sx * cy * amount, cx * sy * amount, sx * sy * amount, 1 + (cx * cy - 1) * amount)
  val length = VMath.length(q)
  val normalized = DoubleArray(4) { q[it] / length }
  val px = pivot?.get(0) ?: face.center[0]
  val py = pivot?.get(1) ?: face.center[1]
  val pz = pivot?.get(2) ?: 0.0
  return { point ->
    val p = vRotate(doubleArrayOf(point[0] - px, point[1] - py, point[2] - pz), normalized)
    doubleArrayOf(p[0] + px, p[1] + py, p[2] + pz)
  }
}

/** JavaScript's `n.toFixed(digits)` read back as a number: the exact value rounded half away from zero. */
internal fun toFixed(n: Double, digits: Int): Double {
  val scale = when (digits) { 3 -> 1e3; 4 -> 1e4; else -> Math.pow(10.0, digits.toDouble()) }
  val scaled = abs(n) * scale
  val whole = floor(scaled)
  // Near a tie the product's rounding decides: the exact decimal does.
  if (abs(scaled - whole - 0.5) < 1e-6) return BigDecimal(n).setScale(digits, RoundingMode.HALF_UP).toDouble()
  val rounded = if (scaled - whole >= 0.5) whole + 1 else whole
  return (if (n < 0) -rounded else rounded) / scale
}

// ---- contour -------------------------------------------------------------------------------------------------

private class ContourEdge(val a: Int, val b: Int) {
  val incidents = ArrayList<Int>(2)
}

private val topology = java.util.Collections.synchronizedMap(java.util.WeakHashMap<Array<IntArray>, Pair<Int, List<ContourEdge>>>())

private fun edgesOf(points: Int, faces: Array<IntArray>): List<ContourEdge> {
  topology[faces]?.let { if (it.first == points) return it.second }
  val map = LinkedHashMap<Long, ContourEdge>()
  faces.forEachIndexed { index, face ->
    for (k in 0 until 3) {
      val from = face[k]
      val to = face[(k + 1) % 3]
      if (from == to) continue
      val a = min(from, to)
      val b = max(from, to)
      val key = a.toLong() * points + b
      map.getOrPut(key) { ContourEdge(a, b) }.incidents.add((index + 1) * (if (from == a) 1 else -1))
    }
  }
  val edges = map.values.toList()
  topology[faces] = points to edges
  return edges
}

/** The projected triangles' union as oriented boundary circuits (`projectedContour`), each written at four decimals. */
internal fun projectedContour(points: Array<DoubleArray>, faces: Array<IntArray>): List<DoubleArray> {
  val signs = IntArray(faces.size)
  faces.forEachIndexed { index, face ->
    val a = points[face[0]]
    val b = points[face[1]]
    val c = points[face[2]]
    val area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    signs[index] = if (area > 1e-10) 1 else if (area < -1e-10) -1 else 0
  }
  val outgoing = LinkedHashMap<Int, ArrayList<Int>>()
  for (edge in edgesOf(points.size, faces)) {
    var weight = 0
    for (face in edge.incidents) weight += (if (face > 0) 1 else -1) * signs[abs(face) - 1]
    if (weight == 0) continue
    val from = if (weight > 0) edge.a else edge.b
    val to = if (weight > 0) edge.b else edge.a
    val next = outgoing.getOrPut(from) { ArrayList() }
    repeat(abs(weight)) { next.add(to) }
  }
  val out = ArrayList<DoubleArray>()
  for ((start, next) in outgoing) {
    if (next.isEmpty()) continue
    val stack = ArrayList<Int>().also { it.add(start) }
    val circuit = ArrayList<Int>()
    while (stack.isNotEmpty()) {
      val neighbors = outgoing[stack[stack.size - 1]]
      if (!neighbors.isNullOrEmpty()) stack.add(neighbors.removeAt(neighbors.size - 1))
      else circuit.add(stack.removeAt(stack.size - 1))
    }
    if (circuit.size < 4 || circuit[0] != circuit[circuit.size - 1]) continue
    circuit.reverse()
    out.add(DoubleArray(circuit.size * 2) { j -> toFixed(points[circuit[j / 2]][j % 2], 4) })
  }
  return out
}

// ---- visibility ----------------------------------------------------------------------------------------------

internal class OcclusionPart(val i: Int, val points: Array<DoubleArray>, val faces: Array<IntArray>, val opaque: Boolean, val group: String?)

/**
 * The depth pass of `vector-visibility.ts` and its buffers, kept by the one thread that draws with it (the DOM's are module
 * globals): a 322 x 322 `Float32Array` for the top two depths, their owner, the field traced, and one per group of parts.
 */
internal class VectorVisibility {
  private val top = FloatArray(Count)
  private val second = FloatArray(Count)
  private val owner = IntArray(Count)
  private val scalar = FloatArray(Count)
  private val buffers = HashMap<Int, FloatArray>()
  private val subpixelTargets = HashMap<Int, FloatArray>()
  private val sampledParts = HashSet<Int>()

  private fun raster(part: OcclusionPart, depth: FloatArray): Boolean {
    var sampled = false
    for (face in part.faces) {
      val a = part.points[face[0]]
      val b = part.points[face[1]]
      val c = part.points[face[2]]
      val den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
      if (abs(den) < 1e-10) continue
      val x0 = max(0.0, ceil((min(min(a[0], b[0]), c[0]) - Origin) / Step)).toInt()
      val x1 = min((Size - 1).toDouble(), floor((max(max(a[0], b[0]), c[0]) - Origin) / Step)).toInt()
      val y0 = max(0.0, ceil((min(min(a[1], b[1]), c[1]) - Origin) / Step)).toInt()
      val y1 = min((Size - 1).toDouble(), floor((max(max(a[1], b[1]), c[1]) - Origin) / Step)).toInt()
      val ux = (b[1] - c[1]) / den
      val uy = (c[0] - b[0]) / den
      val vx = (c[1] - a[1]) / den
      val vy = (a[0] - c[0]) / den
      for (y in y0..y1) {
        val py = Origin + y * Step
        var u = ux * (Origin + x0 * Step - c[0]) + uy * (py - c[1])
        var v = vx * (Origin + x0 * Step - c[0]) + vy * (py - c[1])
        var x = x0
        while (x <= x1) {
          if (!(u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8)) {
            val z = u * a[2] + v * b[2] + (1 - u - v) * c[2]
            val k = y * Size + x
            if (z > depth[k]) {
              depth[k] = z.toFloat()
              sampled = true
            }
          }
          x++
          u += ux * Step
          v += vx * Step
        }
      }
    }
    return sampled
  }

  /** A subpixel triangle can miss every sample; extend its target plane only. */
  private fun rasterSubpixelTarget(part: OcclusionPart, depth: FloatArray) {
    for (face in part.faces) {
      val a = part.points[face[0]]
      val b = part.points[face[1]]
      val c = part.points[face[2]]
      val den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
      if (abs(den) < 1e-10) continue
      val x0 = max(0.0, floor(min(min(a[0], b[0]), c[0]) - Origin - 1)).toInt()
      val x1 = min((Size - 1).toDouble(), ceil(max(max(a[0], b[0]), c[0]) - Origin + 1)).toInt()
      val y0 = max(0.0, floor(min(min(a[1], b[1]), c[1]) - Origin - 1)).toInt()
      val y1 = min((Size - 1).toDouble(), ceil(max(max(a[1], b[1]), c[1]) - Origin + 1)).toInt()
      val hu = abs(den) / hypot(b[0] - c[0], b[1] - c[1])
      val hv = abs(den) / hypot(c[0] - a[0], c[1] - a[1])
      val hw = abs(den) / hypot(a[0] - b[0], a[1] - b[1])
      for (y in y0..y1) for (x in x0..x1) {
        val px = (x + Origin).toDouble()
        val py = (y + Origin).toDouble()
        val u = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den
        val v = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den
        val w = 1 - u - v
        if (u * hu < -1 || v * hv < -1 || w * hw < -1) continue
        val z = u * a[2] + v * b[2] + w * c[2]
        val k = y * Size + x
        if (z > depth[k]) depth[k] = z.toFloat()
      }
    }
  }

  /** The hidden region's outline: marching squares over [field] (`contours`), each point at three decimals. */
  private fun contours(field: FloatArray, x0: Int, x1: Int, y0: Int, y1: Int): List<DoubleArray> {
    val next = LinkedHashMap<Int, Int>()
    val vertices = HashMap<Int, DoubleArray>()
    val values = DoubleArray(4)
    val corners = Array(4) { IntArray(2) }
    val edgeIds = IntArray(4)
    for (y in y0 until y1) for (x in x0 until x1) {
      val k = y * Size + x
      val v0 = field[k].toDouble()
      val v1 = field[k + 1].toDouble()
      val v2 = field[k + Size + 1].toDouble()
      val v3 = field[k + Size].toDouble()
      val code = (if (v0 < 0) 1 else 0) or (if (v1 < 0) 2 else 0) or (if (v2 < 0) 4 else 0) or (if (v3 < 0) 8 else 0)
      if (code == 0 || code == 15) continue
      values[0] = v0; values[1] = v1; values[2] = v2; values[3] = v3
      val center = v0 + v1 + v2 + v3
      val segments: Array<IntArray> = when (code) {
        5 -> if (center < 0) arrayOf(intArrayOf(0, 1), intArrayOf(2, 3)) else arrayOf(intArrayOf(3, 0), intArrayOf(1, 2))
        10 -> if (center < 0) arrayOf(intArrayOf(3, 0), intArrayOf(1, 2)) else arrayOf(intArrayOf(0, 1), intArrayOf(2, 3))
        else -> Pairs[code]
      }
      corners[0][0] = x; corners[0][1] = y
      corners[1][0] = x + 1; corners[1][1] = y
      corners[2][0] = x + 1; corners[2][1] = y + 1
      corners[3][0] = x; corners[3][1] = y + 1
      edgeIds[0] = k * 2; edgeIds[1] = (k + 1) * 2 + 1; edgeIds[2] = (k + Size) * 2; edgeIds[3] = k * 2 + 1
      fun vertex(e: Int): DoubleArray {
        val id = edgeIds[e]
        vertices[id]?.let { return it }
        val a = e
        val b = (e + 1) % 4
        val ratio = values[a] / (values[a] - values[b])
        val p = doubleArrayOf(
          corners[a][0] + (corners[b][0] - corners[a][0]) * ratio,
          corners[a][1] + (corners[b][1] - corners[a][1]) * ratio,
        )
        vertices[id] = p
        return p
      }
      for (segment in segments) {
        val ea = segment[0]
        val eb = segment[1]
        val a = vertex(ea)
        val b = vertex(eb)
        var ia = edgeIds[ea]
        var ib = edgeIds[eb]
        val mx = (a[0] + b[0]) * 0.5
        val my = (a[1] + b[1]) * 0.5
        var hidden = 0
        var distance = Double.POSITIVE_INFINITY
        for (c in 0 until 4) if (values[c] < 0) {
          val dx = corners[c][0] - mx
          val dy = corners[c][1] - my
          val d = dx * dx + dy * dy
          if (d < distance) {
            distance = d
            hidden = c
          }
        }
        val cross = (b[0] - a[0]) * (corners[hidden][1] - a[1]) - (b[1] - a[1]) * (corners[hidden][0] - a[0])
        // Negative winding cuts the hidden region out of the enclosing rectangle.
        if (cross > 0) {
          val swap = ia
          ia = ib
          ib = swap
        }
        next[ia] = ib
      }
    }
    val out = ArrayList<DoubleArray>()
    for (start in next.keys.toList()) {
      if (!next.containsKey(start)) continue
      val loop = ArrayList<Int>()
      var current = start
      while (next.containsKey(current)) {
        loop.add(current)
        val target = next.remove(current)!!
        current = target
        if (current == start) break
      }
      if (current != start || loop.size < 3) continue
      out.add(DoubleArray(loop.size * 2) { j -> val p = vertices[loop[j / 2]]!!; toFixed(Origin + p[j % 2] * Step, 3) })
    }
    return out
  }

  private class Group(val i: Int, val opaque: Boolean) {
    val parts = ArrayList<OcclusionPart>()
    val bounds = intArrayOf(Size, 0, Size, 0)
  }

  /** Each part's hidden region (`projectedVisibilityPaths`): null where nothing hides it. */
  fun paths(parts: List<OcclusionPart>): Map<Int, List<DoubleArray>?> {
    val groupMap = LinkedHashMap<String, Group>()
    for (part in parts) {
      val key = if (part.opaque && part.group != null) "fill:${part.group}" else "part:${part.i}"
      val group = groupMap.getOrPut(key) { Group(groupMap.size, part.opaque) }
      group.parts.add(part)
      for (p in part.points) {
        group.bounds[0] = min(group.bounds[0], floor((p[0] - Origin) / Step).toInt() - 3)
        group.bounds[1] = max(group.bounds[1], ceil((p[0] - Origin) / Step).toInt() + 3)
        group.bounds[2] = min(group.bounds[2], floor((p[1] - Origin) / Step).toInt() - 3)
        group.bounds[3] = max(group.bounds[3], ceil((p[1] - Origin) / Step).toInt() + 3)
      }
    }
    val groups = groupMap.values.toList()
    top.fill(Float.NEGATIVE_INFINITY)
    second.fill(Float.NEGATIVE_INFINITY)
    owner.fill(-1)
    sampledParts.clear()
    for (group in groups) {
      val depth = buffers.getOrPut(group.i) { FloatArray(Count) }
      depth.fill(Float.NEGATIVE_INFINITY)
      for (part in group.parts) if (raster(part, depth)) sampledParts.add(group.i)
      if (!group.opaque) continue
      val x0 = max(0, group.bounds[0])
      val x1 = min(Size - 1, group.bounds[1])
      val y0 = max(0, group.bounds[2])
      val y1 = min(Size - 1, group.bounds[3])
      for (y in y0..y1) for (x in x0..x1) {
        val k = y * Size + x
        val z = depth[k]
        if (z > top[k]) {
          second[k] = top[k]
          top[k] = z
          owner[k] = group.i
        } else if (z > second[k]) second[k] = z
      }
    }
    val result = HashMap<Int, List<DoubleArray>?>()
    for (group in groups) {
      var depth = buffers[group.i]!!
      val field = scalar
      field.fill(1f)
      if (group.i !in sampledParts) {
        val fallback = subpixelTargets.getOrPut(group.i) { FloatArray(Count) }
        fallback.fill(Float.NEGATIVE_INFINITY)
        for (part in group.parts) rasterSubpixelTarget(part, fallback)
        depth = fallback
      }
      var hidden = 0
      var minX = Size
      var maxX = 0
      var minY = Size
      var maxY = 0
      val bx0 = max(1, group.bounds[0])
      val by0 = max(1, group.bounds[2])
      val bx1 = min(Size - 2, group.bounds[1])
      val by1 = min(Size - 2, group.bounds[3])
      for (y in by0..by1) for (x in bx0..bx1) {
        val k = y * Size + x
        var z = depth[k].toDouble()
        val other = (if (owner[k] == group.i) second[k] else top[k]).toDouble()
        if (!other.isFinite()) continue
        if (!z.isFinite()) {
          // Extend only the target's depth, never the occluder's silhouette.
          var distance = Int.MAX_VALUE
          for (dy in -2..2) for (dx in -2..2) {
            val nx = x + dx
            val ny = y + dy
            if (nx < 0 || ny < 0 || nx >= Size || ny >= Size) continue
            val neighbor = depth[ny * Size + nx].toDouble()
            if (!neighbor.isFinite()) continue
            val d = dx * dx + dy * dy
            if (d < distance) {
              distance = d
              z = neighbor
            } else if (d == distance) z = max(z, neighbor)
          }
          if (!z.isFinite()) continue
        }
        val difference = z - other + Epsilon
        field[k] = difference.toFloat()
        if (difference < 0) {
          hidden++
          minX = min(minX, x)
          maxX = max(maxX, x)
          minY = min(minY, y)
          maxY = max(maxY, y)
        }
      }
      val path = if (hidden > 0) contours(field, max(0, minX - 1), min(Size - 1, maxX + 1), max(0, minY - 1), min(Size - 1, maxY + 1)) else null
      for (part in group.parts) result[part.i] = path
    }
    return result
  }

  companion object {
    const val Size = 322
    const val Step = 1
    const val Origin = -1
    const val Count = Size * Size
    const val Epsilon = 1e-5
    private val Pairs: Array<Array<IntArray>> = arrayOf(
      arrayOf(), arrayOf(intArrayOf(3, 0)), arrayOf(intArrayOf(0, 1)), arrayOf(intArrayOf(3, 1)),
      arrayOf(intArrayOf(1, 2)), arrayOf(), arrayOf(intArrayOf(0, 2)), arrayOf(intArrayOf(3, 2)),
      arrayOf(intArrayOf(2, 3)), arrayOf(intArrayOf(2, 0)), arrayOf(), arrayOf(intArrayOf(2, 1)),
      arrayOf(intArrayOf(1, 3)), arrayOf(intArrayOf(1, 0)), arrayOf(intArrayOf(0, 3)), arrayOf(),
    )
  }
}

// ---- the frame -----------------------------------------------------------------------------------------------

private val DefaultCamera = VChannel(doubleArrayOf(1.0, 1.0, 0.0, 1.0), null)
private val DefaultCoverage = VChannel(doubleArrayOf(1.0, 0.0, 0.0, 0.0), null)

/** `sampleVectorChannel`: a channel at [frame], clamped to its samples, a quaternion kept on its hemisphere and normalised. */
internal fun sampleVectorChannel(channel: VChannel, width: Int, frame: Double, quaternion: Boolean = false): DoubleArray {
  channel.value?.let { return it }
  val values = channel.samples
  require(values != null && values.isNotEmpty() && values.size % width == 0) { "Invalid vector animation channel." }
  val last = values.size / width - 1
  val position = max(0.0, min(last.toDouble(), frame))
  val first = floor(position).toInt()
  val next = min(last, first + 1)
  val fraction = position - first
  var sign = 1
  if (quaternion) {
    var dot = 0.0
    for (k in 0 until width) dot += values[first * width + k] * values[next * width + k]
    if (dot < 0) sign = -1
  }
  val result = DoubleArray(width) { k -> values[first * width + k] * (1 - fraction) + values[next * width + k] * fraction * sign }
  if (!quaternion) return result
  val length = VMath.length(result)
  return if (length > 0) DoubleArray(width) { result[it] / length } else doubleArrayOf(0.0, 0.0, 0.0, 1.0)
}

/** What a frame is drawn with beyond its clip and time: a turn, a reference face's look and a procedural pose. */
internal class VectorFrameOptions(
  val action: Int,
  val time: Double,
  val yaw: Double = 0.0,
  val pitch: Double = 0.0,
  val look: VectorLook? = null,
  val motion: VectorMotion? = null,
)

private val WorkRoles = setOf("panel", "screen", "hand")

/** `renderVectorFrame`: the paths of [asset] at a time of a clip, bottom first. [visibility] is the drawing thread's own. */
internal fun renderVectorFrame(asset: VData, options: VectorFrameOptions, visibility: VectorVisibility): List<VectorDrawPath> {
  val clip = asset.clips[options.action]
  val time = finiteOr(options.time, 0.0)
  val yaw = finiteOr(options.yaw, 0.0)
  val pitch = finiteOr(options.pitch, 0.0)
  val look = options.look
  val motion = options.motion
  val elapsed = max(0.0, if (options.action == VAction.Idle && clip.duration > 0) time % clip.duration else min(time, clip.duration))
  val frame = elapsed * clip.fps
  val turn = doubleArrayOf(0.0, sin(yaw / 2), 0.0, cos(yaw / 2))
  val tilt = doubleArrayOf(sin(pitch / 2), 0.0, 0.0, cos(pitch / 2))
  val face = asset.referenceFace
  val projectFace = if (face != null && look != null) prepareReferenceFaceProjection(face, look) else null
  val projectHead = if (face != null && look != null) prepareReferenceHeadProjection(face, look) else null
  val faceTurn = face?.let { doubleArrayOf(0.0, sin((yaw * it.gazeScale) / 2), 0.0, cos((yaw * it.gazeScale) / 2)) }
  val faceTilt = face?.let { doubleArrayOf(sin((pitch * it.gazeScale) / 2), 0.0, 0.0, cos((pitch * it.gazeScale) / 2)) }
  val motionRotation = motion?.let { doubleArrayOf(0.0, 0.0, sin(it.roll / 2), cos(it.roll / 2)) }
  val projected = ArrayList<OcclusionPart>()
  val paths = ArrayList<VectorDrawPath>()
  fun visibilityOf(track: VTrack?, sampledCamera: DoubleArray? = null): Double {
    if (track == null) return 0.0
    val coverage = sampleVectorChannel(track.coverage ?: DefaultCoverage, 4, frame)
    val camera = sampledCamera ?: sampleVectorChannel(track.camera ?: DefaultCamera, 4, frame)
    return vClamp(coverage[0], 0.0, 1.0) * vClamp(camera[3], 0.0, 1.0)
  }
  val panelIndex = asset.parts.indexOfFirst { it.role == "panel" }
  val workVisibility = if (panelIndex < 0) 1.0 else visibilityOf(clip.parts.getOrNull(panelIndex))
  for (i in asset.parts.indices) {
    val part = asset.parts[i]
    val track = clip.parts.getOrNull(i) ?: continue
    if (part.opacity == 0.0 && part.stroke == null && part.role != "panel") continue
    val camera = sampleVectorChannel(track.camera ?: DefaultCamera, 4, frame)
    val partVisibility = min(visibilityOf(track, camera), if (part.role in WorkRoles) workVisibility else 1.0)
    if (partVisibility < 0.001) continue
    val matrix = track.matrix?.let { sampleVectorChannel(it, 16, frame) }
    val translation = if (matrix == null) sampleVectorChannel(track.translation!!, 3, frame) else null
    val rotation = if (matrix == null) sampleVectorChannel(track.rotation!!, 4, frame, true) else null
    val scale = if (matrix == null) sampleVectorChannel(track.scale!!, 3, frame) else null
    val parameters = track.parameters?.let { sampleVectorChannel(it, 4, frame).copyOf() } ?: doubleArrayOf(0.0, 0.0, 0.0, 0.0)
    if (motion != null && part.role == "eye") {
      val closure = 1 - (1 - parameters[2]) * motion.lid
      parameters[2] = closure
      parameters[3] = closure * closure
    }
    val projectPartHead = if (face != null && look != null && part.headPivot != null) prepareReferenceHeadProjection(face, look, part.headPivot) else projectHead
    val morph0 = parameters[2]
    val morph1 = parameters[3]
    val facial = part.face || part.role == "eye"
    var finite = true
    val points = Array(part.points.size) { index ->
      val point = part.points[index]
      val delta0 = part.delta0?.getOrNull(index)
      val delta1 = part.delta1?.getOrNull(index)
      var local = DoubleArray(3)
      local[0] = point[0] + (delta0?.get(0) ?: 0.0) * morph0 + (delta1?.get(0) ?: 0.0) * morph1
      local[1] = point[1] + (delta0?.get(1) ?: 0.0) * morph0 + (delta1?.get(1) ?: 0.0) * morph1
      local[2] = point[2] + (delta0?.get(2) ?: 0.0) * morph0 + (delta1?.get(2) ?: 0.0) * morph1
      if (face != null && facial && look != null && face.restBasis != null) {
        local = projectFace!!(local)
      } else if (face != null && facial) {
        local[0] = local[0] - face.center[0]
        local[1] = local[1] - face.center[1]
        rotateInPlace(local, faceTurn!!)
        rotateInPlace(local, faceTilt!!)
        local[0] = local[0] + face.center[0]
        local[1] = local[1] + face.center[1]
      }
      if (face != null && part.head && look != null) local = projectPartHead!!(local)
      var world = local
      if (matrix != null) {
        val x = local[0]
        val y = local[1]
        val z = local[2]
        world = DoubleArray(3) { k -> matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k] }
      } else {
        for (k in 0 until 3) local[k] = local[k] * scale!![k]
        if (face != null) world = vRotate(local, rotation!!) else rotateInPlace(local, rotation!!)
        for (k in 0 until 3) world[k] = world[k] + translation!![k]
      }
      if (face == null) {
        rotateInPlace(world, turn)
        rotateInPlace(world, tilt)
      }
      if (face != null && part.role in WorkRoles) world[1] = world[1] - 0.75
      if (motion != null) {
        for (k in 0 until 3) world[k] = world[k] * motion.scale
        if (face != null) world = vRotate(world, motionRotation!!) else rotateInPlace(world, motionRotation!!)
        world[1] = world[1] + motion.bob
      }
      val result = doubleArrayOf(160 + world[0] * camera[0] * 87, 187 - (world[1] * camera[1] + camera[2]) * 87, world[2])
      if (!(result[0].isFinite() && result[1].isFinite() && result[2].isFinite())) finite = false
      result
    }
    if (!finite) continue
    val fill = part.color ?: "#171717"
    val opacity = partVisibility
    val fillOpacity = part.opacity ?: if (part.role == "panel") 0.22 else 1.0
    val opaque = part.role != "panel" && opacity * fillOpacity >= 0.999
    projected.add(OcclusionPart(i, points, part.faces, opaque, if (opaque) fill else null))
    val stroke = part.stroke ?: if (part.role == "panel") fill else null
    val strokeWidth = if (part.stroke != null) part.strokeWidth ?: 2.0 else null
    paths.add(VectorDrawPath(i, part.role, projectedContour(points, part.faces), fill, opacity, fillOpacity, stroke, strokeWidth))
  }
  val masks = visibility.paths(projected)
  for (path in paths) masks[path.index]?.let { path.clip = it }
  fun layer(role: String?) = if (role == "screen") 2 else if (role == "panel") 1 else 0
  return paths.sortedWith(compareBy<VectorDrawPath> { layer(it.role) }.thenBy { it.index })
}

// ---- the mood ------------------------------------------------------------------------------------------------

/** The shake that says "no" (`VECTOR_DECLINE_SECONDS`). */
internal const val VectorDeclineSeconds = 1.4
private const val SadnessRate = 2.5
private const val DeclineYaw = 0.6

private fun moodUnit(value: Double) = if (value.isFinite()) vClamp(value, 0.0, 1.0) else 0.0
private fun moodEase(value: Double): Double {
  val t = moodUnit(value)
  return t * t * (3 - 2 * t)
}

/** `sampleVectorDecline`: the head turn of the shake, [time] seconds into it. */
internal fun sampleVectorDecline(time: Double): Double {
  if (!(time > 0 && time < VectorDeclineSeconds)) return 0.0
  val u = time / VectorDeclineSeconds
  return DeclineYaw * moodEase(u / 0.12) * Math.pow(1 - u, 2.0) * sin(Math.PI * 6 * u)
}

/**
 * What a frame of a sad character is drawn with ([vectorMoodFrame] over the rest pose): [since] seconds after the mood began
 * (`advanceVectorMood` in one step from its start), or settled (infinity: no shake, fully sad).
 */
internal fun sadFrame(asset: VData, action: Int, time: Double, since: Double): VectorFrameOptions {
  var sadness: Double
  var declineTime: Double
  if (since == Double.POSITIVE_INFINITY) {
    sadness = 1.0
    declineTime = Double.POSITIVE_INFINITY
  } else {
    declineTime = since
    sadness = (1 - 0.0) * (1 - exp(-since * SadnessRate))
    if (abs(1 - sadness) < 0.001) sadness = 1.0
  }
  val active = sadness > 0 || declineTime < VectorDeclineSeconds
  if (!active) return VectorFrameOptions(action, time)
  val sad = moodUnit(sadness)
  val shake = sampleVectorDecline(declineTime)
  // The rest pose (`VECTOR_REST_MOTION`) with the mood laid on (`applyVectorMood`).
  val motion = VectorMotion(
    yaw = 0.0 + shake - sad * 0.1,
    pitch = 0.0 + sad * 0.3,
    roll = 0.0 + shake * 0.12 + sad * 0.06,
    bob = 0.0 - sad * 0.04,
    scale = 1.0 * (1 - sad * 0.03),
    lid = moodUnit(1.0 * (1 - sad * 0.4)),
  )
  return VectorFrameOptions(
    action,
    time,
    yaw = 0.0 + motion.yaw - 0.0,
    pitch = 0.0 + motion.pitch - 0.0,
    look = if (asset.referenceFace != null) VectorLook(motion.yaw, motion.pitch, 1.0) else null,
    motion = motion,
  )
}
