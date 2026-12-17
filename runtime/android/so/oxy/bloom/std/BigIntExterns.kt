// `stdlib/Bloom/BigInt.bloom`'s externs for the kotlin-compose backend: exact integers over `java.math.BigInteger`, each value handed
// across as its canonical decimal text, as the TypeScript runtime's over the platform's `bigint` (big-integer.ts). A division rounds
// through `BigDecimal` with the `RoundingMode` asked for, and a number is formatted from a `BigDecimal` by the locale's
// `DecimalFormat`, never through a `Double`.
package so.oxy.bloom.std

import java.math.BigDecimal
import java.math.BigInteger
import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.NumberFormat
import java.util.Locale

private val WHOLE = kotlin.text.Regex("^[+-]?[0-9]+$")

internal fun bigParse(text: String): String? {
  val trimmed = text.trim()
  if (!WHOLE.matches(trimmed)) return null
  return BigInteger(trimmed.removePrefix("+")).toString()
}

internal fun bigOfInt(n: Long): String = n.toString()

internal fun bigAdd(a: String, b: String): String = BigInteger(a).add(BigInteger(b)).toString()

internal fun bigSub(a: String, b: String): String = BigInteger(a).subtract(BigInteger(b)).toString()

internal fun bigMul(a: String, b: String): String = BigInteger(a).multiply(BigInteger(b)).toString()

internal fun bigNeg(a: String): String = BigInteger(a).negate().toString()

internal fun bigPow(a: String, exponent: Long): String = BigInteger(a).pow(exponent.coerceIn(0, Int.MAX_VALUE.toLong()).toInt()).toString()

internal fun bigCompare(a: String, b: String): Long = BigInteger(a).compareTo(BigInteger(b)).toLong()

/** The remainder of truncating division, its sign the dividend's (`BigInteger.rem`, as Swift's `%`). Throws on a zero divisor. */
internal fun bigRem(a: String, b: String): String = BigInteger(a).rem(BigInteger(b)).toString()

private fun modeOf(rounding: String): RoundingMode = when (rounding) {
  "up" -> RoundingMode.UP
  "floor" -> RoundingMode.FLOOR
  "ceiling" -> RoundingMode.CEILING
  "halfUp" -> RoundingMode.HALF_UP
  "halfEven" -> RoundingMode.HALF_EVEN
  else -> RoundingMode.DOWN
}

/** `a / b` rounded as `rounding` says (`down`, `up`, `floor`, `ceiling`, `halfUp`, `halfEven`). Throws on a zero divisor. */
internal fun bigDiv(a: String, b: String, rounding: String): String =
  BigDecimal(BigInteger(a)).divide(BigDecimal(BigInteger(b)), 0, modeOf(rounding)).toBigIntegerExact().toString()

/** The integer as an `Int` (`Long`) when it fits one, else null. */
internal fun bigToInt(a: String): Long? {
  val value = BigInteger(a)
  return if (value.bitLength() < 64) value.toLong() else null
}

/**
 * [units] (an integer of [scale] decimals) as the locale writes the number, exactly: rounded half away from zero to [maxFraction]
 * decimals, at least [minFraction] kept, grouped when [grouping] is.
 */
internal fun bigFormat(units: String, scale: Long, locale: String, minFraction: Long, maxFraction: Long, grouping: Boolean): String {
  val max = maxFraction.coerceIn(0, 100).toInt()
  val min = minFraction.coerceIn(0, max.toLong()).toInt()
  val value = BigDecimal(BigInteger(units), scale.coerceAtLeast(0).toInt()).setScale(max, RoundingMode.HALF_UP)
  val tag = if (locale.isEmpty()) Locale.getDefault() else Locale.forLanguageTag(locale)
  val format = NumberFormat.getNumberInstance(tag)
  if (format is DecimalFormat) format.isParseBigDecimal = true
  format.isGroupingUsed = grouping
  format.minimumFractionDigits = min
  format.maximumFractionDigits = max
  format.roundingMode = RoundingMode.HALF_UP
  return format.format(value)
}
