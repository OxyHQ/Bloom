// Android's currency formatters (runtime/android/so/oxy/bloom/std/NumberFormatExterns.kt) against the web runtime's, over Node's
// Intl (tests/number-format/intl-currency.mjs writes the reference): ISO 4217's currencies and Bloom's own (FAIR, ⊜), plain and
// compact. scripts/number-format-conformance.sh compiles the externs against ICU4J, which `android.icu` is.
import java.io.File
import so.oxy.bloom.std.*

fun main(args: Array<String>) {
  var checked = 0
  val misses = mutableListOf<String>()
  for (line in File(args[0]).readLines()) {
    if (line.isEmpty()) continue
    val (kind, locale, number, want) = line.split("\t")
    val n = number.toDouble()
    val got = when (kind) {
      "FAIR" -> formatCurrency(n, locale, "FAIR", "⊜", 2, 8)
      "EUR" -> formatCurrency(n, locale, "EUR", "", -1, -1)
      "compact FAIR" -> formatCompactCurrency(n, locale, "FAIR", "⊜")
      "compact EUR" -> formatCompactCurrency(n, locale, "EUR", "")
      else -> error("no kind $kind")
    }
    checked++
    if (got != want) misses.add("$kind $locale $number: Android ${quoted(got)}, web ${quoted(want)}")
  }
  misses.forEach(::println)
  println("currency formats: $checked cases, ${misses.size} differ from the web")
  if (misses.isNotEmpty()) kotlin.system.exitProcess(1)
}

private fun quoted(s: String) = "\"" + s.map { if (it.code in 0x20..0x7e || it == '⊜' || it == '€') "$it" else "\\u%04x".format(it.code) }.joinToString("") + "\""
