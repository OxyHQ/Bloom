// The compiler's built-in methods (the checker's `method_sig`, spec 12) for the kotlin-compose
// backend: the ones Kotlin has no same-meaning function for, under their Bloom names. The few
// whose Kotlin member of the same name means something else (`toFloat`, `indexOf`, Optional's
// `map`) are mapped by the emitter instead. Semantics follow the TypeScript runtime's.
package so.oxy.bloom.std

// ---- String ------------------------------------------------------------------------------

/** JavaScript's `slice` in characters (the TypeScript backend's `characterSlice`): negative from
 * the end, clamped. */
fun String.slice(start: Long, end: Long = Long.MAX_VALUE): String {
  val chars = characters()
  val (a, b) = sliceBounds(chars.size, start, end)
  return if (a < b) chars.subList(a, b).joinToString("") else ""
}

/** `s[a..<b]`, `s[a...b]` (core19d's string ranges): those characters. */
fun String.bloomSlice(range: LongRange): String = slice(range.first, range.last + 1)

/** `s[a...]`: the characters from `a` on. */
fun String.bloomDrop(n: Long): String = slice(n.coerceAtLeast(0))

/** `s[..<b]`: the first `b` characters. */
fun String.bloomTake(n: Long): String = slice(0, n.coerceAtLeast(0))

// ---- Numbers -----------------------------------------------------------------------------

// Swift's rounding members give a `Double` still (`Int(x.rounded())` is the `Int`), as the
// TypeScript backend's `Math.round`/`floor`/`ceil`/`trunc` do: NaN, the infinities and `-0.0`
// come back as themselves.

/** JavaScript's `Math.round`: half toward +infinity, exactly (no `x + 0.5` rounding error). */
fun Double.rounded(): Double {
  if (isNaN() || isInfinite() || this == 0.0) return this
  val down = Math.floor(this)
  val r = if (this - down >= 0.5) down + 1.0 else down
  return if (r == 0.0 && this < 0.0) -0.0 else r
}

fun Double.floor(): Double = Math.floor(this)

fun Double.ceil(): Double = Math.ceil(this)

fun Double.truncated(): Double = kotlin.math.truncate(this)

fun Long.rounded(): Double = toDouble()

fun Long.floor(): Double = toDouble()

fun Long.ceil(): Double = toDouble()

fun Long.truncated(): Double = toDouble()

/** `Int(exactly: x)`: `x` when it is a whole number within `Int`'s range, else `none`. */
fun bloomExactly(x: Double): Long? =
  if (x.isFinite() && x == kotlin.math.truncate(x) && x >= -9.223372036854775807E18 && x < 9.223372036854775807E18) {
    x.toLong()
  } else {
    null
  }

fun Double.abs(): Double = Math.abs(this)

fun Long.abs(): Long = Math.abs(this)

fun Double.min(other: Double): Double = Math.min(this, other)

fun Double.max(other: Double): Double = Math.max(this, other)

fun Long.min(other: Long): Long = Math.min(this, other)

fun Long.max(other: Long): Long = Math.max(this, other)

fun Long.clamped(lo: Long, hi: Long): Long = coerceIn(lo, hi)

fun Double.clamped(lo: Double, hi: Double): Double = coerceIn(lo, hi)

fun Long.clamp(lo: Long, hi: Long): Long = coerceIn(lo, hi)

fun Double.clamp(lo: Double, hi: Double): Double = coerceIn(lo, hi)

// ---- Ranges ------------------------------------------------------------------------------

/** Swift's `ClosedRange.lowerBound` (`0...3` is Kotlin's `0L..3L`). */
val <T : Comparable<T>> kotlin.ranges.ClosedRange<T>.lowerBound: T get() = start

/** Swift's `ClosedRange.upperBound`. */
val <T : Comparable<T>> kotlin.ranges.ClosedRange<T>.upperBound: T get() = endInclusive

// ---- Lists -------------------------------------------------------------------------------

private fun sliceBounds(size: Int, start: Long, end: Long): Pair<Int, Int> {
  fun at(i: Long): Int = (if (i < 0) (size + i).coerceAtLeast(0) else i.coerceAtMost(size.toLong())).toInt()
  return at(start) to at(end)
}

/** JavaScript's `slice`: negative from the end, clamped. */
fun <T> List<T>.slice(start: Long, end: Long = size.toLong()): List<T> {
  val (a, b) = sliceBounds(size, start, end)
  return if (a < b) subList(a, b).toList() else emptyList()
}

fun <T> List<T>.bloomIndexOf(element: T): Long? = indexOf(element).takeIf { it >= 0 }?.toLong()

fun <T> List<T>.findIndex(predicate: (T) -> Boolean): Long? = indexOfFirst(predicate).takeIf { it >= 0 }?.toLong()

fun <T> List<T>.prefix(n: Long): List<T> = take(n.toInt().coerceAtLeast(0))

fun <T> List<T>.dropFirst(n: Long = 1L): List<T> = drop(n.toInt().coerceAtLeast(0))
fun <T> List<T>.suffix(n: Long): List<T> = takeLast(n.toInt().coerceAtLeast(0))
fun <T> List<T>.dropLast(n: Long = 1L): List<T> = dropLast(n.toInt().coerceAtLeast(0))

fun <T> List<T>.appending(element: T): List<T> = ArrayList<T>(size + 1).also { it.addAll(this); it.add(element) }

fun <T> List<T>.inserting(element: T, at: Long): List<T> =
  ArrayList(this).also { it.add(at.toInt().coerceIn(0, size), element) }



fun <T> List<T>.removing(at: Long): List<T> =
  if (at in 0 until size) ArrayList(this).also { it.removeAt(at.toInt()) } else this

// ---- Dictionaries and sets ---------------------------------------------------------------

/** `Map()`, `Map<K, V>()`: an empty map (JavaScript's `new Map`), insertion-ordered. */
fun <K, V> Map(): Map<K, V> = LinkedHashMap()

/** `Map(entries)`. */
fun <K, V> Map(entries: List<Pair<K, V>>): Map<K, V> = LinkedHashMap<K, V>().also { m -> entries.forEach { m[it.first] = it.second } }

fun <K, V> Map<K, V>.setting(key: K, value: V): Map<K, V> {
  @Suppress("UNCHECKED_CAST")
  if (this is DoubleKeyMap<*>) return (DoubleKeyMap(this as Map<Double, V>).also { it[key as Double] = value }) as Map<K, V>
  return LinkedHashMap(this).also { it[key] = value }
}

fun <K, V> Map<K, V>.removing(key: K): Map<K, V> = LinkedHashMap(this).also { it.remove(key) }

fun <T> Set<T>.inserting(element: T): Set<T> = LinkedHashSet(this).also { it.add(element) }

fun <T> Set<T>.removing(element: T): Set<T> = LinkedHashSet(this).also { it.remove(element) }

// ---- Result ------------------------------------------------------------------------------

fun <S, F, U> BloomResult<S, F>.map(transform: (S) -> U): BloomResult<U, F> =
  when (this) {
    is BloomResult.Ok -> BloomResult.Ok(transform(value))
    is BloomResult.Err -> this
  }

fun <S, F, U> BloomResult<S, F>.mapErr(transform: (F) -> U): BloomResult<S, U> =
  when (this) {
    is BloomResult.Ok -> this
    is BloomResult.Err -> BloomResult.Err(transform(error))
  }

fun <S, F> BloomResult<S, F>.unwrapOr(fallback: S): S = if (this is BloomResult.Ok) value else fallback

// Numeric conversions: `Int(s)`/`Float(s)` of a string parse (none when it is not a number);
// `Int(x)` of a number truncates toward zero, `Double(n)`/`Float(n)` is the number (#1082's
// `CallRes::Convert`).
fun Int(s: String): Long? = s.trim().toLongOrNull()
fun Float(s: String): Double? = s.trim().toDoubleOrNull()
fun Double(s: String): Double? = s.trim().toDoubleOrNull()
fun Int(x: Double): Long = x.toLong()
fun Int(x: Long): Long = x
fun Float(x: Long): Double = x.toDouble()
fun Float(x: Double): Double = x
fun Double(x: Long): Double = x.toDouble()
fun Double(x: Double): Double = x

/** Swift's smart `<<`: a negative count shifts right, and a count of 64 or more gives 0. */
fun bloomShl(x: Long, n: Long): Long = when {
  n >= 64 -> 0L
  n >= 0 -> x shl n.toInt()
  n <= -64 -> if (x < 0) -1L else 0L
  else -> x shr (-n).toInt()
}

/** Swift's smart `>>` (arithmetic): a negative count shifts left, and 64 or more gives 0 or -1. */
fun bloomShr(x: Long, n: Long): Long = when {
  n >= 64 -> if (x < 0) -1L else 0L
  n >= 0 -> x shr n.toInt()
  n <= -64 -> 0L
  else -> x shl (-n).toInt()
}

/** JavaScript's truthiness, which `a || b` of a non-`Bool` optional reads (spec 4.7). */
fun jsTruthy(value: Any?): Boolean = when (value) {
  null -> false
  is Boolean -> value
  is String -> value.isNotEmpty()
  is Long -> value != 0L
  is Double -> value != 0.0 && !value.isNaN()
  else -> true
}

/** `a || b` of a non-`Bool` optional: `a` when it is truthy, else `b` (evaluated only then). */
inline fun <T> bloomOr(a: T?, b: () -> T): T = if (jsTruthy(a)) a as T else b()

/** Swift's `areInIncreasingOrder` closure (`sorted(by:)`, `min(by:)`) as a Kotlin `Comparator`. */
fun <T> bloomComparator(before: (T, T) -> Boolean): Comparator<T> =
  Comparator { a, b -> if (before(a, b)) -1 else if (before(b, a)) 1 else 0 }

/** `xs.indices`: its `Int` indices (Bloom's are 64-bit). */
val <T> List<T>.bloomIndices: LongRange get() = 0L until size.toLong()

/**
 * A `Double` as the TypeScript backend writes it (JS's `Number#toString`): an integral value has no
 * `.0`, the shortest digits that read back as the value, and an exponent below 1e-6 or from 1e21.
 */
fun jsNumber(d: Double): String {
  if (d.isNaN()) return "NaN"
  if (d.isInfinite()) return if (d > 0) "Infinity" else "-Infinity"
  if (d == 0.0) return "0"
  val exact = java.math.BigDecimal(d.toString()).stripTrailingZeros()
  val digits = exact.unscaledValue().abs().toString()
  val k = digits.length
  val n = k - exact.scale()
  val sign = if (d < 0) "-" else ""
  val body = when {
    n in k..21 -> digits + "0".repeat(n - k)
    n in 1..21 -> digits.substring(0, n) + "." + digits.substring(n)
    n in -5..0 -> "0." + "0".repeat(-n) + digits
    else -> {
      val e = n - 1
      val mantissa = if (k == 1) digits else digits[0] + "." + digits.substring(1)
      mantissa + "e" + (if (e >= 0) "+" else "-") + kotlin.math.abs(e)
    }
  }
  return sign + body
}

/** JS's `toFixed(digits)` (`formatted(fractionDigits:)`): the value rounded to that many decimals. */
fun Double.bloomToFixed(digits: Long): String {
  if (isNaN()) return "NaN"
  if (isInfinite()) return if (this > 0) "Infinity" else "-Infinity"
  return java.math.BigDecimal(this).setScale(digits.toInt(), java.math.RoundingMode.HALF_UP).toPlainString()
}

fun Long.bloomToFixed(digits: Long): String = toDouble().bloomToFixed(digits)

// ---- Identity ----------------------------------------------------------------------------

private val uniqueIds = java.util.concurrent.atomic.AtomicLong(0)

/** `@State private var id = UniqueID()`: the string of an identity for a view's life, unique in the app while it
 * runs (the web's `$uniqueId()`: `b` and a counter in base 36). The emitter writes `UniqueID(bloomUniqueId())`. */
fun bloomUniqueId(): String = "b" + uniqueIds.incrementAndGet().toString(36)
