// The sparkline's geometry for the kotlin-compose backend, with no Compose in it (so the JVM
// conformance harness, tests/jvm/SparklineConformance.kt, holds it to the TypeScript one): the points
// of `sparklinePoints` (`src/chart-cards/primitives/Sparkline.tsx`) and the paths of `curvePath` and
// `areaBandPath` (`src/chart-cards/geometry.ts`): d3's `curveMonotoneX` or straight segments, every
// coordinate rounded to 3 decimals as d3's path serialiser rounds it, which is what React Native draws.
package so.oxy.bloom.ui

import kotlin.math.abs
import kotlin.math.floor

/** A point of the sparkline, in dp from its top-left corner. */
class SparkPoint(val x: Double, val y: Double)

/**
 * One command of a path, as SVG's: `M` (move), `L` (line) or `C` (cubic, `x1 y1 x2 y2 x y`), each
 * coordinate already rounded as d3 rounds it; `Z` closes the path.
 */
class SparkCommand(val op: Char, val coords: DoubleArray)

/**
 * `sparklinePoints(data, width, height, inset)`: the values left to right in a `width × height` box,
 * inset so the stroke is never clipped, scaled to their own min–max. Fewer than two draws nothing; a
 * flat series sits on the middle line rather than the floor.
 */
fun sparklinePoints(data: List<Double>, width: Double, height: Double, inset: Double): List<SparkPoint> {
  if (data.size < 2) return emptyList()
  var min = data[0]
  var max = data[0]
  for (v in data) {
    min = jsMin(min, v)
    max = jsMax(max, v)
  }
  val span = max - min
  val usableW = maxOf(0.0, width - inset * 2)
  val usableH = maxOf(0.0, height - inset * 2)
  return data.mapIndexed { i, v ->
    SparkPoint(
      inset + (usableW * i) / (data.size - 1),
      if (span == 0.0) height / 2 else inset + usableH * (1 - (v - min) / span),
    )
  }
}

/** JavaScript's `Math.round(n * 1000) / 1000`: d3's path serialiser, which React Native draws. */
private fun r3(n: Double): Double = floor(n * 1000 + 0.5) / 1000

/** `Math.min`/`Math.max` as JavaScript's: NaN wins. */
private fun jsMin(a: Double, b: Double): Double = if (a.isNaN() || b.isNaN()) Double.NaN else minOf(a, b)
private fun jsMax(a: Double, b: Double): Double = if (a.isNaN() || b.isNaN()) Double.NaN else maxOf(a, b)

/** A number as JavaScript's `||` reads it: `0`, `-0` and NaN are false. */
private fun truthy(n: Double): Boolean = !(n == 0.0 || n.isNaN())

private fun sign(x: Double): Double = if (x < 0) -1.0 else 1.0

/** `linearPath`: `M` to the first point, `L` to each other. */
private fun linearCommands(points: List<SparkPoint>): List<SparkCommand> =
  points.mapIndexed { i, p -> SparkCommand(if (i == 0) 'M' else 'L', doubleArrayOf(r3(p.x), r3(p.y))) }

/**
 * `monotoneXPath`: d3's `curveMonotoneX` (Fritsch–Carlson, so the curve never overshoots a value):
 * `slope3` tangents at the interior points, `slope2` at the ends, one cubic per segment; two points
 * are a line.
 */
private fun monotoneCommands(points: List<SparkPoint>): List<SparkCommand> {
  val n = points.size
  if (n == 0) return emptyList()
  val first = points[0]
  if (n == 1) return listOf(SparkCommand('M', doubleArrayOf(r3(first.x), r3(first.y))), SparkCommand('Z', DoubleArray(0)))
  if (n == 2) return linearCommands(points)
  val tangents = DoubleArray(n)
  for (i in 1 until n - 1) {
    val p0 = points[i - 1]
    val p1 = points[i]
    val p2 = points[i + 1]
    val h0 = p1.x - p0.x
    val h1 = p2.x - p1.x
    val s0 = (p1.y - p0.y) / (if (truthy(h0)) h0 else if (h1 < 0) -0.0 else 0.0)
    val s1 = (p2.y - p1.y) / (if (truthy(h1)) h1 else if (h0 < 0) -0.0 else 0.0)
    val p = (s0 * h1 + s1 * h0) / (h0 + h1)
    val t = (sign(s0) + sign(s1)) * jsMin(jsMin(abs(s0), abs(s1)), 0.5 * abs(p))
    tangents[i] = if (truthy(t)) t else 0.0
  }
  fun slope2(a: SparkPoint, b: SparkPoint, t: Double): Double {
    val h = b.x - a.x
    return if (truthy(h)) ((3 * (b.y - a.y)) / h - t) / 2 else t
  }
  tangents[0] = slope2(points[0], points[1], tangents[1])
  tangents[n - 1] = slope2(points[n - 2], points[n - 1], tangents[n - 2])
  val commands = ArrayList<SparkCommand>(n)
  commands.add(SparkCommand('M', doubleArrayOf(r3(first.x), r3(first.y))))
  for (i in 1 until n) {
    val a = points[i - 1]
    val b = points[i]
    val dx = (b.x - a.x) / 3
    commands.add(
      SparkCommand(
        'C',
        doubleArrayOf(
          r3(a.x + dx), r3(a.y + dx * tangents[i - 1]),
          r3(b.x - dx), r3(b.y - dx * tangents[i]),
          r3(b.x), r3(b.y),
        ),
      ),
    )
  }
  return commands
}

/** `curvePath(points, shape)`: the line, `curved` (monotone) or `sharp` (straight segments). */
fun sparklineLine(points: List<SparkPoint>, curved: Boolean): List<SparkCommand> =
  if (curved) monotoneCommands(points) else linearCommands(points)

/**
 * `areaBandPath(points, floor, shape)` with the flat floor at `base`: the line, a straight drop to
 * the floor under the last point, the floor drawn back to the first (as the same curve), closed.
 */
fun sparklineArea(points: List<SparkPoint>, base: Double, curved: Boolean): List<SparkCommand> {
  if (points.isEmpty()) return emptyList()
  val upper = sparklineLine(points, curved)
  val reversed = points.asReversed().map { SparkPoint(it.x, base) }
  // The floor's own path without its `M` and any `Z`.
  val lower = sparklineLine(reversed, curved).drop(1).filter { it.op != 'Z' }
  val last = reversed[0]
  return upper + SparkCommand('L', doubleArrayOf(r3(last.x), r3(last.y))) + lower + SparkCommand('Z', DoubleArray(0))
}
