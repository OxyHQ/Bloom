// See JvmStubs.kt: Core's names that Std.kt and Builtins.kt read 
@file:Suppress("unused", "UNUSED_PARAMETER")

package so.oxy.bloom.std

/** Core.bloom's `Result`, as far as Builtins.kt reads it. */
sealed interface BloomResult<out S, out F> {
  data class Ok<S>(val value: S) : BloomResult<S, Nothing>
  data class Err<F>(val error: F) : BloomResult<Nothing, F>
}

/** Core.bloom's element write of a list value. */
fun <T> List<T>.replacing(at: Long, with: T): List<T> = ArrayList(this).also { it[at.toInt()] = with }

/** Core.bloom's `contains(where:)` (`Array$contains`), as its Bloom body writes it. */
fun <Element> List<Element>.contains(where: (Element) -> Boolean): Boolean = any(where)

/** Core.bloom's string slices, by grapheme clusters as its Bloom bodies take them. */
fun String.prefix(n: Long): String = characters().take(n.toInt().coerceAtLeast(0)).joinToString("")

fun String.suffix(n: Long): String = characters().takeLast(n.toInt().coerceAtLeast(0)).joinToString("")

fun String.dropFirst(n: Long = 1L): String = characters().drop(n.toInt().coerceAtLeast(0)).joinToString("")

fun String.dropLast(n: Long = 1L): String = characters().dropLast(n.toInt().coerceAtLeast(0)).joinToString("")

