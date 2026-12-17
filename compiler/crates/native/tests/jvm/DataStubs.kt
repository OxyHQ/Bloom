// See JvmStubs.kt: Data.bloom's and Time.bloom's types that DataExterns.kt reads, as they declare
// them, until Data.bloom compiles on Kotlin and the harness takes the emitted Data.kt.
@file:Suppress("unused")

package so.oxy.bloom.std

/** Data.bloom's `SourcePage<T>`. */
data class SourcePage<T>(val items: List<T>, val next: String?)

/** Bloom's built-in `Date` (TimeExterns.kt's). */
data class Date(val milliseconds: Double)

/** Data.bloom's `QueryState<T>` and `PagedQueryState<T>`, which the observations' state is (`stateOf`, `pagedStateOf`). */
data class QueryState<T>(
  val value: T?,
  val isLoading: Boolean,
  val isStale: Boolean,
  val updatedAt: Date?,
  val isFetching: Boolean,
  val isRefetching: Boolean,
  val error: Throwable?,
  val isPlaceholder: Boolean,
  val isPaused: Boolean,
  val handle: Any?,
)

data class PagedQueryState<T>(
  val pages: List<T>,
  val pageParams: List<Any?>,
  val hasMore: Boolean,
  val isLoadingMore: Boolean,
  val isLoading: Boolean,
  val isStale: Boolean,
  val updatedAt: Date?,
  val isFetching: Boolean,
  val isRefetching: Boolean,
  val error: Throwable?,
  val isPlaceholder: Boolean,
  val isPaused: Boolean,
  val handle: Any?,
)

/** DataNetwork.kt's: the JVM has no network callback; a scenario says `online` and `offline` itself. */
internal fun followNetwork() {}
