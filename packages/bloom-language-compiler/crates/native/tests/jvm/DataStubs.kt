// See JvmStubs.kt: Data.bloom's and Time.bloom's types that DataExterns.kt reads, as they declare
// them, until Data.bloom compiles on Kotlin and the harness takes the emitted Data.kt.
@file:Suppress("unused")

package so.oxy.bloom.std

/** Data.bloom's `SourcePage<T>`. */
data class SourcePage<T>(val items: List<T>, val next: String?)

/** Bloom's built-in `Date` (TimeExterns.kt's). */
data class Date(val milliseconds: Double)
