// The standard library's number formatters (stdlib/Bloom/Math.bloom: `formatted`, `compact`) on
// Android, through ICU, which Hermes' `Intl.NumberFormat` uses on Android. A negative fraction bound
// is the currency's own decimal places, as the TypeScript runtime reads it.
package so.oxy.bloom.std

import android.icu.math.BigDecimal
import android.icu.text.CompactDecimalFormat
import android.icu.text.NumberFormat
import android.icu.util.Currency
import android.icu.util.ULocale

private fun localeOf(tag: String): ULocale = ULocale.forLanguageTag(formattingLocale(tag))

/** The formats by locale, fraction digits and style: one is costly to build, and a list formats the same way per row. A format is
 * not thread-safe, so each is used under the map's lock. */
private val numberFormats = HashMap<String, NumberFormat>()

/** `Intl.NumberFormat(locale, { style: percent ? "percent" : "decimal", minimumFractionDigits, maximumFractionDigits })`: halves away
 * from zero, as `Intl` rounds (ICU's own default is half even, so 2.5 was "2" on Android and "3" everywhere else). */
fun formatNumber(n: Double, locale: String, minFraction: Long, maxFraction: Long, percent: Boolean): String {
  val tag = formattingLocale(locale)
  synchronized(numberFormats) {
    val format = numberFormats.getOrPut("$tag $minFraction $maxFraction $percent") {
      val at = ULocale.forLanguageTag(tag)
      (if (percent) NumberFormat.getPercentInstance(at) else NumberFormat.getInstance(at)).apply {
        minimumFractionDigits = minFraction.toInt()
        maximumFractionDigits = maxFraction.toInt()
        roundingMode = BigDecimal.ROUND_HALF_UP
      }
    }
    return format.format(n)
  }
}

fun formatCurrency(n: Double, locale: String, currency: String, minFraction: Long, maxFraction: Long): String {
  val format = NumberFormat.getCurrencyInstance(localeOf(locale))
  format.currency = Currency.getInstance(currency)
  if (minFraction >= 0) format.minimumFractionDigits = minFraction.toInt()
  if (maxFraction >= 0) format.maximumFractionDigits = maxFraction.toInt()
  return format.format(n)
}

/** `Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 })`, as the web and iOS write it: ICU's own default is two
 * significant digits, so 15,500 was "16K" on Android and "15.5K" everywhere else. */
fun formatCompact(n: Double, locale: String): String {
  val format = CompactDecimalFormat.getInstance(localeOf(locale), CompactDecimalFormat.CompactStyle.SHORT)
  format.minimumFractionDigits = 0
  format.maximumFractionDigits = 1
  return format.format(n)
}
