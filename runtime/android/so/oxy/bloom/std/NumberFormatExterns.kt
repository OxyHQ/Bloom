// The standard library's number formatters (stdlib/Bloom/Math.bloom: `formatted`, `compact`) on
// Android, through ICU, which Hermes' `Intl.NumberFormat` uses on Android. A negative fraction bound
// is the currency's own decimal places, as the TypeScript runtime reads it.
package so.oxy.bloom.std

import android.icu.math.BigDecimal
import android.icu.text.CompactDecimalFormat
import android.icu.text.DecimalFormat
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

/** `n` in `currency`, halves away from zero as `Intl` rounds. With a `symbol` (a currency ISO 4217 has not, Math.bloom's `ownCurrencies`),
 * `n` is written as the locale writes a currency, with `symbol` as the currency's: ICU places and spaces it as CLDR says. */
fun formatCurrency(n: Double, locale: String, currency: String, symbol: String, minFraction: Long, maxFraction: Long): String {
  val format = currencyFormat(locale, currency, symbol)
  if (minFraction >= 0) format.minimumFractionDigits = minFraction.toInt()
  if (maxFraction >= 0) format.maximumFractionDigits = maxFraction.toInt()
  return format.format(n)
}

/** `Intl.NumberFormat(locale, { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 })`: the compact number
 * between the affixes of the locale's currency format (`€` before `1.2K` in English, ` €` after `1,2 mil` in Spanish), a negative one
 * with the locale's minus before them all, as CLDR's compact currency forms are. ICU's compact format writes no currency before
 * Android 11 (API 30). A symbol that ends in a letter is spaced from the digits (`EUR 999`), CLDR's currency spacing. */
fun formatCompactCurrency(n: Double, locale: String, currency: String, symbol: String): String {
  val format = currencyFormat(locale, currency, symbol)
  var number = formatCompact(Math.abs(n), locale)
  val prefix = format.positivePrefix
  if (prefix.isNotEmpty() && java.lang.Character.isLetter(prefix.last()) && java.lang.Character.isDigit(number.firstOrNull() ?: ' ')) number = "\u00a0$number"
  val text = prefix + number + format.positiveSuffix
  return if (n < 0) (NumberFormat.getInstance(localeOf(locale)) as DecimalFormat).negativePrefix + text else text
}

/** The locale's currency format for `currency`, or for no currency (ISO 4217's XXX) written with `symbol`. */
private fun currencyFormat(locale: String, currency: String, symbol: String): DecimalFormat {
  val format = NumberFormat.getCurrencyInstance(localeOf(locale)) as DecimalFormat
  format.currency = Currency.getInstance(if (symbol.isEmpty()) currency.uppercase() else "XXX")
  if (symbol.isNotEmpty()) format.decimalFormatSymbols = format.decimalFormatSymbols.apply { currencySymbol = symbol }
  format.roundingMode = BigDecimal.ROUND_HALF_UP
  return format
}

/** `Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 })`, as the web and iOS write it: ICU's own default is two
 * significant digits, so 15,500 was "16K" on Android and "15.5K" everywhere else. */
fun formatCompact(n: Double, locale: String): String {
  val format = CompactDecimalFormat.getInstance(localeOf(locale), CompactDecimalFormat.CompactStyle.SHORT)
  format.minimumFractionDigits = 0
  format.maximumFractionDigits = 1
  format.roundingMode = BigDecimal.ROUND_HALF_UP
  return format.format(n)
}
