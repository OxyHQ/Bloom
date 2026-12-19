// `.transition(.reveal)` on an item of an id'd list, on Android: the items of a `ForEach` whose rows carry it come and go as the DOM's do
// (`runtime/web/src/transition.ts`), the kit's storage table's rows (`SettingsStorage`'s `AnimatedRow`):
//
//   in    the row grows from nothing to its height while its content comes down from above it (`ItemMotion.reveal`, 400 ms decelerating),
//         fading in on `revealFade` (240 ms)
//   out   the reverse: it shrinks to nothing while its content goes up (`conceal`, 225 ms accelerating), fading out on `concealFade` (160 ms)
//
// ```swift
// ForEach(files) { file in FileRow(file).id(file.id).transition(.reveal) }
// ```
//
// The compiler writes the `for` as `BloomItems(files, key = { file -> file.id }, transition = BloomTransition.reveal) { file -> … }`. Only a
// change plays: the items it first draws are drawn as they are, and so is a list none of whose items stayed (a page turned). An item that goes stays where it was, its last picture, until it has left.
// With the system's animations off (animator duration scale 0) nothing plays and an item that goes is taken out at once.
package so.oxy.bloom.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment

/** How an item of a list comes and goes (`.transition(…)`: the spec's `transition` tokens). */
enum class BloomTransition { reveal }

/** One item drawn: its key, its item now, and whether it is in (it stays, leaving, while its way out plays). */
internal class PresentItem<T>(val key: Any?, var item: T, val state: MutableTransitionState<Boolean>)

/**
 * The items drawn for `keys` (in order) after `drawn`: each kept item updated, a new one coming in (`entering`, unless it is the first draw),
 * and each item gone left in place, after the item it followed, as it leaves. An item that has left (its way out over) is dropped.
 */
internal fun <T> presentItems(
  drawn: List<PresentItem<T>>,
  items: List<T>,
  key: (T) -> Any?,
  entering: Boolean,
): List<PresentItem<T>> {
  val byKey = drawn.associateBy { it.key }
  // A list none of whose items stayed (a page turned, another filter) is a new list: drawn as it is, its items neither coming nor going.
  if (drawn.isNotEmpty() && items.isNotEmpty() && items.none { key(it) in byKey }) {
    val seen = HashSet<Any?>()
    return items.filter { seen.add(key(it)) }.map { PresentItem(key(it), it, MutableTransitionState(true)) }
  }
  val out = ArrayList<PresentItem<T>>(items.size)
  val seen = HashSet<Any?>()
  for (item in items) {
    val k = key(item)
    if (!seen.add(k)) continue
    val kept = byKey[k]
    if (kept != null) {
      kept.item = item
      kept.state.targetState = true
      out.add(kept)
    } else {
      out.add(PresentItem(k, item, MutableTransitionState(!entering).apply { targetState = true }))
    }
  }
  // The items gone: each after the one it followed (or first), leaving; one whose way out is over is no longer drawn.
  var after: PresentItem<T>? = null
  for (old in drawn) {
    if (old.key in seen) {
      after = old
      continue
    }
    if (!old.state.currentState && !old.state.targetState && old.state.isIdle) continue
    old.state.targetState = false
    val at = after?.let { out.indexOf(it) + 1 } ?: 0
    out.add(at, old)
    after = old
  }
  return out
}

/** The way in and out of `transition`, on `ItemMotion`'s timings (`spec.motion`). */
internal fun enterOf(transition: BloomTransition): EnterTransition = when (transition) {
  BloomTransition.reveal ->
    expandVertically(tween(ItemMotion.reveal, easing = ItemMotion.revealEasing), expandFrom = Alignment.Top) +
      slideInVertically(tween(ItemMotion.reveal, easing = ItemMotion.revealEasing)) { -it } +
      fadeIn(tween(ItemMotion.revealFade, easing = ItemMotion.revealFadeEasing))
}

internal fun exitOf(transition: BloomTransition): ExitTransition = when (transition) {
  BloomTransition.reveal ->
    shrinkVertically(tween(ItemMotion.conceal, easing = ItemMotion.concealEasing), shrinkTowards = Alignment.Top) +
      slideOutVertically(tween(ItemMotion.conceal, easing = ItemMotion.concealEasing)) { -it } +
      fadeOut(tween(ItemMotion.concealFade, easing = ItemMotion.concealFadeEasing))
}

/**
 * `for x in xs { Row(x).id(x.id).transition(.reveal) }`: each item drawn by `content`, coming in and going out on `transition` when the
 * list changes (never on its first draw).
 */
@Composable @androidx.compose.ui.UiComposable
fun <T> BloomItems(
  items: List<T>,
  key: (T) -> Any?,
  transition: BloomTransition,
  content: @Composable (T) -> Unit,
) {
  val context = androidx.compose.ui.platform.LocalContext.current
  val still = remember(context) {
    runCatching {
      android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f) == 0f
  }
  val held = remember { arrayOfNulls<List<PresentItem<T>>>(1) }
  val drawn = held[0]
  val present = presentItems(drawn ?: emptyList(), items, key, entering = drawn != null && !still)
    .filter { !still || it.state.targetState }
  held[0] = present
  val enter = remember(transition) { enterOf(transition) }
  val exit = remember(transition) { exitOf(transition) }
  for (entry in present) {
    key(entry.key) {
      AnimatedVisibility(visibleState = entry.state, enter = enter, exit = exit) { content(entry.item) }
    }
  }
}
