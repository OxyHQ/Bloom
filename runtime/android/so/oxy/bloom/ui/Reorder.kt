// The reorder gesture of Bloom's lists on Compose, as the DOM's `runtime/web/src/reorder.ts` runs it: the item a drag carries follows the finger along the
// list while the others make way, each once, as its centre passes theirs (150 ms); letting go lands it in its slot and only then hands the new order over,
// once; the offsets come off in the frame the list is laid out in that order, so nothing jumps. A Deck's grip (`Deck.kt`'s `DeckHandle`) runs it.
//
// Nothing is laid out by the gesture: the items stay where the list's layout places them, moved only by a layer's translation while the gesture shows them
// somewhere else, and the order itself is the state's, which composes the list again in it (its rows are keyed, so nothing in them is composed again).
package so.oxy.bloom.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch

/** The time an item takes to land in its slot, and the others to make way (the DOM's `REORDER_MS`). */
internal const val REORDER_MS = 150

/** An item's box along the list's axis: where it starts and how long it is. */
internal data class ReorderSpan(val start: Float, val size: Float)

/** Where a carried item would land (`target`), how far each item is drawn from its place (`shifts`; the carried one's is its offset) and from its place to its slot (`landing`). */
internal class ReorderPreview(val target: Int, val shifts: FloatArray, val landing: Float)

/**
 * Where the item at [from], carried [offset] along the axis, would land: the slot whose centre is nearest its own; the items between its place and that slot
 * move by its size and the gap after it, towards its place (the DOM's `reorderPreview`).
 */
internal fun reorderPreview(spans: List<ReorderSpan>, from: Int, offset: Float): ReorderPreview {
  val own = spans.getOrNull(from) ?: return ReorderPreview(from, FloatArray(spans.size), 0f)
  // The carried item's centre at each possible destination depends on the width of the
  // columns it passes. A wide column can travel just the width of its narrow neighbour.
  var target = from
  var landing = 0f
  spans.forEachIndexed { i, slot ->
    val shift = if (slot.start > own.start) slot.start + slot.size - (own.start + own.size) else slot.start - own.start
    if (kotlin.math.abs(shift - offset) < kotlin.math.abs(landing - offset)) {
      target = i
      landing = shift
    }
  }
  val next = spans.getOrNull(from + 1) ?: spans.getOrNull(from - 1)
  val gap = when {
    next == null -> 0f
    next.start > own.start -> next.start - (own.start + own.size)
    else -> own.start - (next.start + next.size)
  }
  val room = own.size + maxOf(0f, gap)
  val shifts = FloatArray(spans.size) { i ->
    when {
      i == from -> offset
      i < minOf(from, target) || i > maxOf(from, target) -> 0f
      else -> -kotlin.math.sign(landing) * room
    }
  }
  return ReorderPreview(target, shifts, landing)
}

/**
 * The offsets a reorder gesture draws a list's items at, by key (read in each item's layer, so a change draws again and composes nothing): the carried
 * item's follows the finger, the others glide to make way, and all come off when the list is laid out in the order the gesture handed over ([settle]).
 */
@Stable
internal class ReorderOffsets {
  private val offsets = mutableStateMapOf<String, Float>()
  private val jobs = HashMap<String, Job>()

  /** The item a gesture carries (drawn over the others), or none. */
  var dragging by mutableStateOf<String?>(null)

  /** The order handed over and not yet laid out: the offsets stay until it is. */
  private var settling: List<String>? = null

  fun of(key: String?): Float = key?.let { offsets[it] } ?: 0f

  /** Draws [key] at [value] now (the carried item, under the finger). */
  fun snap(key: String, value: Float) {
    jobs.remove(key)?.cancel()
    offsets[key] = value
  }

  /** Draws [key] gliding to [value]; [then] runs once it is there. */
  fun glide(scope: CoroutineScope, key: String, value: Float, then: (() -> Unit)? = null) {
    jobs.remove(key)?.cancel()
    val start = of(key)
    if (start == value) {
      then?.invoke()
      return
    }
    jobs[key] = scope.launch {
      animate(start, value, animationSpec = tween(REORDER_MS, easing = FastOutSlowInEasing)) { v, _ -> offsets[key] = v }
      if (jobs[key] === coroutineContext[Job]) jobs.remove(key)
      then?.invoke()
    }
  }

  /** The carried item lands in its slot ([landing] from its place), then [commit] hands the order over; the offsets come off when [order] is laid out. */
  fun land(scope: CoroutineScope, key: String, landing: Float, order: List<String>, commit: () -> Unit) {
    glide(scope, key, landing)
    // A drop directly in the slot has no travel of its own. Wait for neighbours that are
    // still moving out of the way before the layout removes their layer translations.
    val moving = jobs.values.toList()
    scope.launch {
      moving.joinAll()
      if (dragging != key) return@launch
      settling = order
      commit()
      // A state that does not take the order (it refused the move) leaves the list as it was: the items go back to their places.
      repeat(3) { withFrameNanos { } }
      if (settling == order) back(scope)
    }
  }

  /** Every item back to its place, and the gesture is over (it was cancelled, or let go where it was). */
  fun back(scope: CoroutineScope) {
    settling = null
    val keys = offsets.keys.toList()
    if (keys.isEmpty()) {
      dragging = null
      return
    }
    var left = keys.size
    for (key in keys) glide(scope, key, 0f) {
      left -= 1
      if (left == 0) clear()
    }
  }

  /** The list was laid out in [order]: when it is the order handed over, the offsets come off in this same frame. */
  fun settle(order: List<String>) {
    if (settling != null && settling == order) clear()
  }

  private fun clear() {
    for (job in jobs.values) job.cancel()
    jobs.clear()
    offsets.clear()
    dragging = null
    settling = null
  }
}
