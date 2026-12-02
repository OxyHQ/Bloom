// The sparkline's geometry on Kotlin (runtime/android/so/oxy/bloom/ui/SparklineGeometry.kt) against
// the cases the TypeScript tests hold `sparklinePoints`, `curvePath` and `areaBandPath` to
// (src/__tests__/__fixtures__/sparkline-cases.txt, written and read by
// src/__tests__/sparkline-geometry.test.ts): each path's commands, and every coordinate, as React
// Native draws them. Run by scripts/sparkline-conformance.sh.
import java.io.File
import kotlin.math.abs
import so.oxy.bloom.ui.SparkCommand
import so.oxy.bloom.ui.sparklineArea
import so.oxy.bloom.ui.sparklineLine
import so.oxy.bloom.ui.sparklinePoints

/** An SVG path's commands and numbers, in order (`M`, `L`, `C`, `Z` and the coordinates). */
private fun tokens(d: String): List<String> =
  if (d == "-") emptyList() else Regex("[MLCZ]|-?[0-9.]+(?:e-?[0-9]+)?").findAll(d).map { it.value }.toList()

private fun tokens(commands: List<SparkCommand>): List<String> =
  commands.flatMap { c -> listOf(c.op.toString()) + c.coords.map { it.toString() } }

private fun same(got: List<String>, want: List<String>): Boolean =
  got.size == want.size &&
    got.zip(want).all { (g, w) ->
      val a = g.toDoubleOrNull()
      val b = w.toDoubleOrNull()
      if (a == null || b == null) g == w else abs(a - b) <= 1e-9
    }

fun main(args: Array<String>) {
  val rows =
    File(args[0]).readLines().filter { it.isNotEmpty() && !it.startsWith("#") }.map { it.split('\t') }
  var failed = 0
  for (row in rows) {
    val (name, width, height, inset, shape) = row
    val data = row[5]
    val values = data.split(',').map { it.toDouble() }
    val h = height.toDouble()
    val curved = shape == "monotone"
    val points = sparklinePoints(values, width.toDouble(), h, inset.toDouble())
    val line = tokens(sparklineLine(points, curved))
    val area = tokens(if (points.isEmpty()) emptyList() else sparklineArea(points, h, curved))
    for ((what, got, want) in listOf(Triple("line", line, tokens(row[6])), Triple("area", area, tokens(row[7])))) {
      if (!same(got, want)) {
        failed++
        println("sparkline-conformance: $name $what: got ${got.joinToString(" ")}, TypeScript says ${want.joinToString(" ")}")
      }
    }
  }
  println("sparkline-conformance: ${rows.size * 2 - failed} of ${rows.size * 2} paths as TypeScript")
  kotlin.system.exitProcess(if (failed > 0 || rows.size < 10) 1 else 0)
}
