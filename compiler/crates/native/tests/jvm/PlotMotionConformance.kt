// A plot's motion on Kotlin (runtime/android/so/oxy/bloom/ui/PlotGeometry.kt, no Compose) held to the web's
// (runtime/web/src/plot-motion.ts) through the values it wrote, runtime/plot-parity.generated.json: the line read between its
// points, the morph, the scrub's hit-testing and keys, the label's place and the motion tokens' curves; then the motion's own
// clock: the first frame of a draw-in draws nothing, a morph starts on the old line and hands a live update over from where it
// is, reduced motion draws at once. Run by scripts/plot-motion-conformance.sh (with the parity file's path).
import so.oxy.bloom.ui.PlotMotionCore
import so.oxy.bloom.ui.PlotTiming
import so.oxy.bloom.ui.chartLabelOffset
import so.oxy.bloom.ui.chartNearestIndex
import so.oxy.bloom.ui.morphSeries
import so.oxy.bloom.ui.plotKeyStep
import so.oxy.bloom.ui.plotSeries
import so.oxy.bloom.ui.seriesAt
import java.io.File

/** Just enough JSON for the parity file: objects, arrays, numbers, strings, booleans and null. */
private class Json(private val s: String) {
  private var i = 0

  fun read(): Any? {
    skip()
    val c = s[i]
    return when {
      c == '{' -> {
        i++
        val out = LinkedHashMap<String, Any?>()
        skip()
        if (s[i] == '}') { i++; return out }
        while (true) {
          skip()
          val key = read() as String
          skip(); i++ // :
          out[key] = read()
          skip()
          if (s[i++] == '}') return out
        }
        @Suppress("UNREACHABLE_CODE") out
      }
      c == '[' -> {
        i++
        val out = ArrayList<Any?>()
        skip()
        if (s[i] == ']') { i++; return out }
        while (true) {
          out.add(read())
          skip()
          if (s[i++] == ']') return out
        }
        @Suppress("UNREACHABLE_CODE") out
      }
      c == '"' -> {
        i++
        val start = i
        while (s[i] != '"') i++
        s.substring(start, i++)
      }
      s.startsWith("null", i) -> { i += 4; null }
      s.startsWith("true", i) -> { i += 4; true }
      s.startsWith("false", i) -> { i += 5; false }
      else -> {
        val start = i
        while (i < s.length && (s[i].isDigit() || s[i] in "-+.eE")) i++
        s.substring(start, i).toDouble()
      }
    }
  }

  private fun skip() {
    while (i < s.length && s[i].isWhitespace()) i++
  }
}

@Suppress("UNCHECKED_CAST")
private fun Any?.obj() = this as Map<String, Any?>
@Suppress("UNCHECKED_CAST")
private fun Any?.list() = this as List<Any?>
private fun Any?.doubles() = list().map { (it as Double) }
private fun Any?.int() = (this as Double).toInt()

private var failed = 0

private fun check(ok: Boolean, what: () -> String) {
  if (!ok) {
    failed++
    println("plot-motion-conformance: ${what()}")
  }
}

private fun close(a: Double, b: Double, eps: Double = 1e-7) = Math.abs(a - b) <= eps

fun main(args: Array<String>) {
  val parity = Json(File(args[0]).readText()).read().obj()
  for (c in parity["seriesAt"].list().map { it.obj() }) {
    val s = plotSeries(c["values"].doubles())
    val curved = c["curved"] as Boolean
    c["xs"].doubles().zip(c["ys"].doubles()).forEach { (x, y) ->
      val got = seriesAt(s, x, curved)
      check(close(got, y)) { "seriesAt(${c["values"]}, $x, curved=$curved): $got, the web reads $y" }
    }
  }
  for (c in parity["morph"].list().map { it.obj() }) {
    val m = morphSeries(plotSeries(c["from"].doubles()), plotSeries(c["to"].doubles()), c["t"] as Double, c["curved"] as Boolean)
    val xs = c["xs"].doubles()
    val ys = c["ys"].doubles()
    check(m.xs.size == xs.size && xs.indices.all { close(m.xs[it], xs[it]) && close(m.ys[it], ys[it]) }) {
      "morph(${c["from"]} → ${c["to"]}, t=${c["t"]}, curved=${c["curved"]}): ${m.xs.toList()} ${m.ys.toList()}, the web's $xs $ys"
    }
  }
  for (c in parity["nearest"].list().map { it.obj() }) {
    val got = chartNearestIndex(c["x"] as Double, c["count"].int(), c["left"] as Double, c["right"] as Double)
    check(got == c["index"].int()) { "nearest $c: $got" }
  }
  for (c in parity["keys"].list().map { it.obj() }) {
    val step = plotKeyStep(c["key"] as String, (c["current"] as Double?)?.toInt(), c["count"].int())
    // `null`: the key clears the scrub (Escape); "none": it does not move it.
    val want = c["next"]
    val ok = when (want) {
      null -> step != null && step.index == null
      "none" -> step == null
      else -> step?.index == want.int()
    }
    check(ok) { "key $c: ${step?.let { "step to ${it.index}" } ?: "no step"}" }
    if (c["key"] == "Escape") check(step != null && step.index == null) { "Escape does not clear the scrub" }
  }
  for (c in parity["labels"].list().map { it.obj() }) {
    val got = chartLabelOffset(c["x"] as Double, c["labelWidth"] as Double, c["width"] as Double)
    check(close(got, c["offset"] as Double)) { "label $c: $got" }
  }
  val easing = parity["easing"].obj()
  val ts = easing["ts"].doubles()
  for ((name, curve) in listOf("restack" to PlotTiming.drawIn, "roll" to PlotTiming.morph)) {
    ts.zip(easing[name].doubles()).forEach { (t, y) ->
      check(close(curve(t), y, 1e-5)) { "$name at $t: ${curve(t)}, the web plays $y" }
    }
  }

  // The motion's clock.
  val motion = PlotMotionCore(reduced = { false })
  motion.set(listOf(plotSeries(listOf(0.0, 1.0))), true, 0.0)
  check(motion.reveal == 0.0) { "the first frame of a draw-in reveals ${motion.reveal}, not nothing" }
  check(motion.playing) { "a draw-in does not play" }
  motion.frame(300.0)
  check(motion.reveal > 0 && motion.reveal < 1) { "halfway through the draw-in it reveals ${motion.reveal}" }
  check(!motion.frame(700.0) && motion.reveal == 1.0) { "the draw-in does not end" }
  val generation = motion.generation
  motion.set(listOf(plotSeries(listOf(0.0, 1.0))), true, 800.0)
  check(motion.generation == generation && !motion.playing) { "the same data again plays" }
  motion.set(listOf(plotSeries(listOf(1.0, 1.0))), false, 1000.0)
  check(motion.shown[0].ys.toList() == listOf(0.0, 1.0)) { "a morph's first frame is not the old line: ${motion.shown[0].ys.toList()}" }
  motion.frame(1100.0)
  val mid = motion.shown[0].ys[0]
  check(mid > 0 && mid < 1) { "a morph's middle frame is at $mid" }
  motion.set(listOf(plotSeries(listOf(0.5, 0.5))), false, 1100.0)
  check(close(motion.shown[0].ys[0], mid, 1e-6)) { "a live update jumps: ${motion.shown[0].ys[0]}, the line was at $mid" }
  motion.frame(3000.0)
  check(motion.shown[0].ys.toList() == listOf(0.5, 0.5) && !motion.playing) { "the morph ends at ${motion.shown[0].ys.toList()}" }
  val still = PlotMotionCore(reduced = { true })
  still.set(listOf(plotSeries(listOf(0.0, 1.0))), true, 0.0)
  check(still.reveal == 1.0 && !still.playing) { "reduced motion draws in" }
  still.set(listOf(plotSeries(listOf(1.0, 0.0))), true, 10.0)
  check(still.shown[0].ys.toList() == listOf(1.0, 0.0) && !still.playing) { "reduced motion morphs" }

  if (failed > 0) {
    println("plot-motion-conformance: $failed failed")
    kotlin.system.exitProcess(1)
  }
  println("plot-motion-conformance: ok")
}
