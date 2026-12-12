// How Bloom's plots move and answer a pointer, on Android, as the web's `plot-motion.ts` (and SwiftUI's `PlotMotion`) do: the
// one implementation `ChartPlot` (the chart cards, BloomUI's `PriceChart`) and `Sparkline` share. No Compose here: the geometry,
// the morph, the timing and the motion's own clock are plain Kotlin, held to the web's values on the JVM
// (`tests/jvm/PlotMotionConformance.kt` reads `runtime/plot-parity.generated.json`); `PlotMotion.kt` drives them from Compose's
// frames.
//
//   series   a line as points, each `x` across the plot (0 its leading edge, 1 its trailing edge) and `y` up it (0 its floor,
//            1 its top): the values a node is handed, spread edge to edge (`plotSeries`)
//   draw-in  a plot's first data is revealed from its leading edge over the motion token `restack` (600 ms, out-quart); the frame
//            before it plays draws none of it (`reveal` 0), so nothing shows and then hides
//   morph    new data moves the line from where it is to where it goes over `roll` (400 ms, out-expo): each series is read at
//            every `x` either line has a point at, and each `y` goes from the old line's to the new line's there
//   reduced  with the system's animations off neither plays: the plot is drawn as it ends
package so.oxy.bloom.ui

/** A line of a plot: `xs[i]` across it and `ys[i]` up it, both fractions, `xs` ascending. */
class PlotSeries(val xs: DoubleArray, val ys: DoubleArray) {
  val size: Int get() = xs.size

  override fun equals(other: Any?): Boolean =
    other is PlotSeries && xs.contentEquals(other.xs) && ys.contentEquals(other.ys)

  override fun hashCode(): Int = 31 * xs.contentHashCode() + ys.contentHashCode()

  companion object {
    val NONE = PlotSeries(DoubleArray(0), DoubleArray(0))
  }
}

/** `values` spread edge to edge: the first at 0, the last at 1 (one value in the middle). A value that is not a number is 0. */
fun plotSeries(values: List<Double>): PlotSeries {
  val n = values.size
  return PlotSeries(
    DoubleArray(n) { i -> if (n <= 1) 0.5 else i.toDouble() / (n - 1) },
    DoubleArray(n) { i -> values[i].let { if (it.isFinite()) it else 0.0 } },
  )
}

/** The tangents of a monotone cubic through the points (Fritsch-Carlson, d3's `curveMonotoneX`), as slopes. */
fun plotMonotoneTangents(xs: DoubleArray, ys: DoubleArray): DoubleArray {
  val n = xs.size
  val t = DoubleArray(n)
  if (n < 2) return t
  fun sign(x: Double) = if (x < 0) -1.0 else 1.0
  for (i in 1 until n - 1) {
    val h0 = xs[i] - xs[i - 1]
    val h1 = xs[i + 1] - xs[i]
    val s0 = (ys[i] - ys[i - 1]) / h0
    val s1 = (ys[i + 1] - ys[i]) / h1
    val p = (s0 * h1 + s1 * h0) / (h0 + h1)
    val v = (sign(s0) + sign(s1)) * minOf(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p))
    t[i] = if (v.isNaN()) 0.0 else v
  }
  fun end(a: Int, b: Int, tangent: Double): Double {
    val h = xs[b] - xs[a]
    return if (h != 0.0) ((3 * (ys[b] - ys[a])) / h - tangent) / 2 else tangent
  }
  if (n == 2) {
    val h = xs[1] - xs[0]
    t[0] = (ys[1] - ys[0]) / (if (h == 0.0) 1.0 else h)
    t[1] = t[0]
  } else {
    t[0] = end(0, 1, t[1])
    t[n - 1] = end(n - 2, n - 1, t[n - 2])
  }
  return t
}

/**
 * The line's height at [x]: straight between its points, or on the monotone cubic through them (the curve the plot draws: a cubic
 * Hermite in `x`, which is what its Bézier segments with their handles a third of the way along are). Flat past its ends; 0 for a
 * line with no points.
 */
fun seriesAt(s: PlotSeries, x: Double, curved: Boolean, tangents: DoubleArray? = null): Double {
  val n = s.size
  if (n == 0) return 0.0
  if (n == 1 || x <= s.xs[0]) return s.ys[0]
  if (x >= s.xs[n - 1]) return s.ys[n - 1]
  var lo = 0
  var hi = n - 1
  while (hi - lo > 1) {
    val mid = (lo + hi) ushr 1
    if (s.xs[mid] <= x) lo = mid else hi = mid
  }
  val h = s.xs[hi] - s.xs[lo]
  if (h <= 0) return s.ys[hi]
  val u = (x - s.xs[lo]) / h
  val y0 = s.ys[lo]
  val y1 = s.ys[hi]
  if (!curved || n == 2) return y0 + (y1 - y0) * u
  val t = tangents ?: plotMonotoneTangents(s.xs, s.ys)
  val u2 = u * u
  val u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * t[lo] + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * t[hi]
}

/** Every `x` of [a] and of [b], ascending, the ones closer than a millionth kept once. */
private fun unionXs(a: DoubleArray, b: DoubleArray): DoubleArray {
  val out = ArrayList<Double>(a.size + b.size)
  var i = 0
  var j = 0
  fun push(x: Double) {
    if (out.isEmpty() || x - out[out.size - 1] > 1e-6) out.add(x)
  }
  while (i < a.size || j < b.size) {
    if (j >= b.size || (i < a.size && a[i] <= b[j])) push(a[i++]) else push(b[j++])
  }
  return out.toDoubleArray()
}

/**
 * The line [t] of the way from [from] to [to] (both read at every `x` either has a point at): [from] itself at 0, [to] itself at
 * 1. A line with no points is read as the floor, so a new series grows from it.
 */
fun morphSeries(from: PlotSeries, to: PlotSeries, t: Double, curved: Boolean): PlotSeries {
  if (t >= 1 || from === to) return to
  if (t <= 0) return from
  val xs = unionXs(from.xs, to.xs)
  val tf = if (curved) plotMonotoneTangents(from.xs, from.ys) else null
  val tt = if (curved) plotMonotoneTangents(to.xs, to.ys) else null
  return PlotSeries(
    xs,
    DoubleArray(xs.size) { i ->
      val a = seriesAt(from, xs[i], curved, tf)
      a + (seriesAt(to, xs[i], curved, tt) - a) * t
    },
  )
}

/** Where category [i] of [count] sits across a plot, as a fraction. */
fun plotCategoryX(i: Int, count: Int): Double = if (count <= 1) 0.5 else i.toDouble() / (count - 1)

/** The category nearest to [x] on a scale whose [count] categories run from [left] to [right]. */
fun chartNearestIndex(x: Double, count: Int, left: Double, right: Double): Int {
  if (count <= 1) return 0
  val step = (right - left) / (count - 1)
  return Math.round((x - left) / step).toInt().coerceIn(0, count - 1)
}

internal fun chartNearestIndex(x: Float, count: Int, left: Float, right: Float): Int =
  chartNearestIndex(x.toDouble(), count, left.toDouble(), right.toDouble())

/** What a key does to a scrub: moves it to [index], or clears it (`index` null, Escape). */
class PlotStep(val index: Int?)

/**
 * The category a key moves a scrub to, of [count] (the web's key names: `ArrowLeft`, `Home`, …): ← and → one, Home and End the
 * ends, Page Up and Page Down a tenth; from none, ← and → start at the last (the latest value). `null` for a key that does not
 * move it; a step to none for Escape.
 */
fun plotKeyStep(key: String, current: Int?, count: Int): PlotStep? {
  if (count == 0) return null
  val last = count - 1
  val page = maxOf(1, Math.round(count / 10.0).toInt())
  fun clamp(i: Int) = i.coerceIn(0, last)
  return when (key) {
    "ArrowLeft", "ArrowDown" -> PlotStep(if (current == null) last else clamp(current - 1))
    "ArrowRight", "ArrowUp" -> PlotStep(if (current == null) last else clamp(current + 1))
    "Home" -> PlotStep(0)
    "End" -> PlotStep(last)
    "PageUp" -> PlotStep(clamp((current ?: last) + page))
    "PageDown" -> PlotStep(clamp((current ?: last) - page))
    "Escape" -> PlotStep(null)
    else -> null
  }
}

/** Where the label of the category at [x] starts: centred on it, kept inside `[0, width]`. */
fun chartLabelOffset(x: Double, labelWidth: Double, width: Double): Double =
  minOf(maxOf(0.0, width - labelWidth), maxOf(0.0, x - labelWidth / 2))

/** A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of time (Newton's method, then bisection), as the web reads a token's. */
fun plotCubicBezier(x1: Double, y1: Double, x2: Double, y2: Double): (Double) -> Double {
  val cx = 3 * x1
  val bx = 3 * (x2 - x1) - cx
  val ax = 1 - cx - bx
  val cy = 3 * y1
  val by = 3 * (y2 - y1) - cy
  val ay = 1 - cy - by
  fun xAt(u: Double) = ((ax * u + bx) * u + cx) * u
  fun yAt(u: Double) = ((ay * u + by) * u + cy) * u
  fun dxAt(u: Double) = (3 * ax * u + 2 * bx) * u + cx
  return fun(t: Double): Double {
    if (t <= 0) return 0.0
    if (t >= 1) return 1.0
    var u = t
    for (i in 0 until 8) {
      val err = xAt(u) - t
      if (Math.abs(err) < 1e-6) return yAt(u)
      val d = dxAt(u)
      if (Math.abs(d) < 1e-6) break
      u -= err / d
    }
    var lo = 0.0
    var hi = 1.0
    u = t
    for (i in 0 until 30) {
      val x = xAt(u)
      if (Math.abs(x - t) < 1e-6) break
      if (x < t) lo = u else hi = u
      u = (lo + hi) / 2
    }
    return yAt(u)
  }
}

/** The motion tokens a plot plays: its draw-in (`restack`) and its morph (`roll`), as `tokens.motion` has them. */
object PlotTiming {
  const val DRAW_IN_MS = 600.0
  const val MORPH_MS = 400.0
  val drawIn: (Double) -> Double = plotCubicBezier(0.165, 0.84, 0.44, 1.0)
  val morph: (Double) -> Double = plotCubicBezier(0.16, 1.0, 0.3, 1.0)
}

/**
 * What a plot shows while it moves, on a clock it is handed (milliseconds): its series where they are now ([shown]) and how much
 * of it is drawn in from its leading edge ([reveal], 0 to 1). [set] hands it new data; [frame] moves it to a time. The web's
 * `PlotMotion`, with Compose's frames (or a test's) for the page's.
 */
class PlotMotionCore(private val reduced: () -> Boolean) {
  var shown: List<PlotSeries> = emptyList()
    private set
  var reveal = 1.0
    private set
  private var target: List<PlotSeries> = emptyList()
  private var from: List<PlotSeries> = emptyList()
  private var curved = true
  private var revealStart: Double? = null
  private var morphStart: Double? = null

  /** Each start of a draw-in or a morph: what the frames are keyed by. */
  var generation = 0
    private set

  /** Whether a draw-in or a morph is playing. */
  val playing: Boolean get() = revealStart != null || morphStart != null

  /** The plot's data: drawn in when it is its first, moved to when it replaces some, at once under reduced motion. */
  fun set(next: List<PlotSeries>, curved: Boolean, now: Double) {
    val had = target.any { it.size > 0 }
    val has = next.any { it.size > 0 }
    if (next == target && curved == this.curved) return
    val current = current(now)
    this.curved = curved
    target = next
    if (!has || reduced()) {
      finish()
      return
    }
    if (!had) {
      shown = target
      from = emptyList()
      morphStart = null
      revealStart = now
      reveal = 0.0
    } else {
      from = current
      morphStart = now
      shown = current
    }
    generation++
  }

  /** Stops what plays and shows the data as it ends. */
  fun finish() {
    revealStart = null
    morphStart = null
    shown = target
    reveal = 1.0
  }

  private fun current(now: Double): List<PlotSeries> {
    val start = morphStart ?: return target
    val t = PlotTiming.morph(minOf(1.0, (now - start) / PlotTiming.MORPH_MS))
    return target.mapIndexed { s, to -> morphSeries(from.getOrNull(s) ?: PlotSeries.NONE, to, t, curved) }
  }

  /** The plot at [now]: its reveal and its lines; false once nothing plays. */
  fun frame(now: Double): Boolean {
    revealStart?.let { start ->
      val p = ((now - start) / PlotTiming.DRAW_IN_MS).coerceIn(0.0, 1.0)
      reveal = PlotTiming.drawIn(p)
      if (p >= 1) revealStart = null
    }
    morphStart?.let { start ->
      val p = ((now - start) / PlotTiming.MORPH_MS).coerceIn(0.0, 1.0)
      shown = if (p >= 1) target else current(now)
      if (p >= 1) morphStart = null
    }
    return playing
  }
}
