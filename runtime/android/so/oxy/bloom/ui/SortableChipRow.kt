// `SortableChipRow` and `SortableChip` on Compose: a reorderable row of chips, wrapped as a profile's links are, drawn as the
// DOM runtime draws it (`runtime/web/src/sortable-chip-row.ts`). Press and drag a chip to move it (past a small threshold, so
// a tap still reaches the chip); the arrow keys and the screen reader's "move earlier / later" actions move it by one. Only
// the order changes: the app keeps the chips' data and draws them again in the order `onReorder` gives it.
package so.oxy.bloom.ui

import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex

/** Pointer travel (dp) before a press becomes a drag, so a tap still reaches the chip. */
private const val DRAG_THRESHOLD = 6f

/** The gap between chips, across and down. */
private val SORTABLE_GAP = 8.dp

/** The index of the chip whose centre is nearest [point], in the row's coordinates; `0` for an empty list. */
internal fun nearestChipIndex(rects: List<Rect>, point: Offset): Int {
  var best = 0
  var bestDistance = Float.POSITIVE_INFINITY
  rects.forEachIndexed { index, rect ->
    val d = rect.center - point
    val distance = d.x * d.x + d.y * d.y
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/** A copy of [list] with the item at [from] moved to [to] (clamped into range); an out-of-range [from] leaves it unchanged. */
internal fun <T> moveItem(list: List<T>, from: Int, to: Int): List<T> {
  val next = list.toMutableList()
  if (list.isEmpty() || from < 0 || from >= list.size) return next
  val target = to.coerceIn(0, list.size - 1)
  if (target == from) return next
  next.add(target, next.removeAt(from))
  return next
}

/** What a row's chips share: the order and boxes its layout last placed, the drag in flight, and the row's callbacks. */
internal class SortableChipRowState {
  /** The chips' keys in the order the layout placed them, and their boxes in the row's coordinates. */
  var keys: List<String> = emptyList()
  var rects: List<Rect> = emptyList()
  val dragKey = mutableStateOf<String?>(null)
  val dx = mutableFloatStateOf(0f)
  val dy = mutableFloatStateOf(0f)
  var over = 0
  var disabled = false
  var onReorder: ((List<String>) -> Unit)? = null
  var onDragChange: ((Boolean) -> Unit)? = null

  fun commit(from: Int, to: Int) {
    if (from < 0 || to == from) return
    onReorder?.invoke(moveItem(keys, from, to))
  }

  fun moveBy(key: String, delta: Int) {
    if (disabled) return
    val from = keys.indexOf(key)
    val to = from + delta
    if (from < 0 || to < 0 || to >= keys.size) return
    commit(from, to)
  }
}

internal val LocalSortableChipRow = staticCompositionLocalOf<SortableChipRowState?> { null }

/** The layout id of a row's trailing views. */
private object SortableTrailing

/**
 * `SortableChipRow { SortableChip(…) … }`: the chips in the screen's order, side by side and wrapped [SORTABLE_GAP] apart,
 * each line centred on its tallest chip, then [trailing] (an add control, not part of the order). A drag lifts the chip
 * (0.85 opaque, over the others) and it follows the finger; on release it takes the place of the chip whose centre is
 * nearest its own, and [onReorder] gets the keys in their new order. [onDragChange] hears a drag begin and end (a parent
 * holds its scroll). [disabled] stops the drag, the keys and the actions.
 */
@Composable @androidx.compose.ui.UiComposable
fun SortableChipRow(
  onReorder: ((List<String>) -> Unit)? = null,
  onDragChange: ((Boolean) -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val state = remember { SortableChipRowState() }
  state.onReorder = onReorder
  state.onDragChange = onDragChange
  state.disabled = disabled
  CompositionLocalProvider(LocalSortableChipRow provides state) {
    Layout(
      content = {
        content()
        if (trailing != null) androidx.compose.foundation.layout.Box(Modifier.layoutId(SortableTrailing)) { trailing() }
      },
      modifier = modifier,
    ) { measurables, constraints ->
      val gap = SORTABLE_GAP.roundToPx()
      val available = constraints.maxWidth
      val loose = androidx.compose.ui.unit.Constraints(maxWidth = available)
      val placeables = measurables.map { it.measure(loose) }
      // Greedy flex-wrap, each line centred on its tallest view: lines first, then positions.
      val lineOf = IntArray(placeables.size)
      val lineHeights = ArrayList<Int>()
      val lineWidths = ArrayList<Int>()
      var cursor = 0
      placeables.forEachIndexed { i, p ->
        if (lineHeights.isEmpty() || cursor + gap + p.width > available) {
          lineHeights.add(0)
          lineWidths.add(0)
          cursor = p.width
        } else {
          cursor += gap + p.width
        }
        val line = lineHeights.size - 1
        lineOf[i] = line
        lineWidths[line] = cursor
        if (p.height > lineHeights[line]) lineHeights[line] = p.height
      }
      val total = lineHeights.sum() + gap * (lineHeights.size - 1).coerceAtLeast(0)
      val width = if (constraints.hasBoundedWidth) available else (lineWidths.maxOrNull() ?: 0)
      val tops = IntArray(lineHeights.size)
      for (l in 1 until lineHeights.size) tops[l] = tops[l - 1] + lineHeights[l - 1] + gap
      val xs = IntArray(placeables.size)
      val ys = IntArray(placeables.size)
      var x = 0
      var line = -1
      placeables.forEachIndexed { i, p ->
        if (lineOf[i] != line) {
          line = lineOf[i]
          x = 0
        }
        xs[i] = x
        ys[i] = tops[line] + (lineHeights[line] - p.height) / 2
        x += p.width + gap
      }
      // The chips' order and boxes, as placed: what a drag and the keys read.
      val keys = ArrayList<String>()
      val rects = ArrayList<Rect>()
      measurables.forEachIndexed { i, m ->
        val key = m.layoutId as? String ?: return@forEachIndexed
        keys.add(key)
        val p = placeables[i]
        rects.add(Rect(xs[i].toFloat(), ys[i].toFloat(), (xs[i] + p.width).toFloat(), (ys[i] + p.height).toFloat()))
      }
      state.keys = keys
      state.rects = rects
      layout(width, total.coerceIn(constraints.minHeight, constraints.maxHeight)) {
        placeables.forEachIndexed { i, p -> p.placeRelative(xs[i], ys[i]) }
      }
    }
  }
}

/**
 * `SortableChip(key, label) { … }`: one chip of a row. [key] is its identity across moves, [label] what a screen reader says
 * of it when it is moved; [content] is the chip itself, drawn as the app wants it.
 */
@Composable @androidx.compose.ui.UiComposable
fun SortableChip(key: String, label: String, content: @Composable () -> Unit) {
  val row = LocalSortableChipRow.current
  if (row == null) {
    content()
    return
  }
  val currentKey = rememberUpdatedState(key)
  val dragging = row.dragKey.value == key
  val disabled = row.disabled
  androidx.compose.foundation.layout.Box(
    Modifier
      .layoutId(key)
      .then(if (dragging) Modifier.zIndex(10f) else Modifier)
      .graphicsLayer {
        if (row.dragKey.value == currentKey.value) {
          translationX = row.dx.floatValue
          translationY = row.dy.floatValue
          alpha = 0.85f
        }
      }
      .semantics {
        if (!disabled) {
          customActions = listOf(
            CustomAccessibilityAction("Move $label earlier") { row.moveBy(currentKey.value, -1); true },
            CustomAccessibilityAction("Move $label later") { row.moveBy(currentKey.value, 1); true },
          )
        }
      }
      .onKeyEvent { event ->
        if (row.disabled || event.type != KeyEventType.KeyDown) return@onKeyEvent false
        when (event.key) {
          Key.DirectionLeft, Key.DirectionUp -> { row.moveBy(currentKey.value, -1); true }
          Key.DirectionRight, Key.DirectionDown -> { row.moveBy(currentKey.value, 1); true }
          else -> false
        }
      }
      .focusable(enabled = !disabled)
      .pointerInput(row, disabled) {
        if (disabled) return@pointerInput
        val threshold = DRAG_THRESHOLD.dp.toPx()
        awaitEachGesture {
          // The chip's own press sees the touch first; the drag takes it once it passes the threshold.
          val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Main)
          var total = Offset.Zero
          var started = false
          while (true) {
            val event = awaitPointerEvent(PointerEventPass.Main)
            val change = event.changes.firstOrNull { it.id == down.id } ?: break
            if (!change.pressed) break
            total += change.positionChange()
            if (!started && total.getDistance() >= threshold) {
              started = true
              val k = currentKey.value
              row.over = row.keys.indexOf(k)
              row.dragKey.value = k
              row.onDragChange?.invoke(true)
            }
            if (started) {
              change.consume()
              row.dx.floatValue = total.x
              row.dy.floatValue = total.y
              val index = row.keys.indexOf(currentKey.value)
              val origin = row.rects.getOrNull(index)
              if (origin != null) row.over = nearestChipIndex(row.rects, origin.center + total)
            }
          }
          if (started) {
            val k = currentKey.value
            val from = row.keys.indexOf(k)
            row.dragKey.value = null
            row.dx.floatValue = 0f
            row.dy.floatValue = 0f
            row.commit(from, row.over)
            row.onDragChange?.invoke(false)
          }
        }
      },
  ) {
    content()
  }
}
