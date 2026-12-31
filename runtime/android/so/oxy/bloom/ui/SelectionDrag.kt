package so.oxy.bloom.ui

import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.node.GlobalPositionAwareModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.TraversableNode
import androidx.compose.ui.node.findNearestAncestor
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.min

/** The vertical list that currently owns a selectable row. A chat lays out from its foot. */
internal class SelectionScroll(private val state: ScrollableState, private val reversed: Boolean = false) {
  fun move(delta: Float) = state.dispatchRawDelta(if (reversed) -delta else delta)
}
internal val LocalSelectionScroll = staticCompositionLocalOf<SelectionScroll?> { null }

private object SelectionKey
private class SelectionHost {
  val items = mutableSetOf<SelectionItem>()

  fun at(room: LayoutCoordinates, point: Offset): SelectionItem? {
    if (!room.isAttached) return null
    for (item in items) {
      val child = item.coordinates?.takeIf { it.isAttached } ?: continue
      if (item.key.isNotEmpty() && room.localBoundingBoxOf(child, clipBounds = true).contains(point)) return item
    }
    return null
  }
}

private class SelectionScope(var host: SelectionHost) : Modifier.Node(), TraversableNode {
  override val traverseKey: Any = SelectionKey
}

private data class SelectionHostElement(val host: SelectionHost) : ModifierNodeElement<SelectionScope>() {
  override fun create() = SelectionScope(host)
  override fun update(node: SelectionScope) { node.host = host }
}

private class SelectionItem(
  var key: String,
  var scroll: SelectionScroll?,
) : Modifier.Node(), GlobalPositionAwareModifierNode {
  private var host: SelectionHost? = null
  var coordinates: LayoutCoordinates? = null

  override fun onAttach() {
    host = (findNearestAncestor(SelectionKey) as? SelectionScope)?.host
    host?.items?.add(this)
  }

  override fun onGloballyPositioned(coordinates: LayoutCoordinates) { this.coordinates = coordinates }

  override fun onDetach() {
    host?.items?.remove(this)
    host = null
    coordinates = null
  }
}

private data class SelectionItemElement(val key: String, val scroll: SelectionScroll?) : ModifierNodeElement<SelectionItem>() {
  override fun create() = SelectionItem(key, scroll)
  override fun update(node: SelectionItem) {
    node.key = key
    node.scroll = scroll
  }
}

fun Modifier.bloomSelectionItem(key: String): Modifier = composed {
  this.then(SelectionItemElement(key, LocalSelectionScroll.current))
}

private class SelectionViewport { var coordinates: LayoutCoordinates? = null }

/**
 * One pointer coroutine belongs to the list instead of each row. A down stays
 * unconsumed until a hold wins, so a vertical scroll or horizontal row swipe
 * starts normally. Once held, a recycled anchor cannot interrupt the range.
 */
fun Modifier.bloomOnSelectionDrag(action: (String, String) -> Unit): Modifier = composed {
  val host = remember { SelectionHost() }
  val viewport = remember { SelectionViewport() }
  val tick = rememberLongPressTick()
  val handler = rememberUpdatedState(action)
  val insets = rememberUpdatedState(LocalChromeInsets.current)
  this.then(SelectionHostElement(host)).onGloballyPositioned { viewport.coordinates = it }.pointerInput(host) {
    coroutineScope {
      val jobs = this
      awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        val room = viewport.coordinates?.takeIf { it.isAttached } ?: return@awaitEachGesture
        val row = host.at(room, down.position) ?: return@awaitEachGesture
        val key = row.key
        val scroll = row.scroll
        // Claim before a child click handler recognises its own context hold.
        val threshold = min(440L, viewConfiguration.longPressTimeoutMillis * 9 / 10)
        val cancelled = withTimeoutOrNull(threshold) {
          var stop = false
          while (!stop) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val next = event.changes.singleOrNull()
            stop = next == null || next.id != down.id || !next.pressed || next.isConsumed ||
              (next.position - down.position).getDistance() > viewConfiguration.touchSlop
          }
          true
        }
        if (cancelled == true || row.key != key || !row.isAttached ||
          host.at(room, down.position) !== row) return@awaitEachGesture
        val first = currentEvent.changes.singleOrNull() ?: return@awaitEachGesture
        if (!first.pressed || first.id != down.id) return@awaitEachGesture
        first.consume()
        if (first.type == PointerType.Touch) tick()
        var point = down.position
        var last = key
        var lastX = point.x
        var dragging = false
        var completed = false
        val top = insets.value.topReservePx().toFloat().coerceIn(0f, size.height * .4f)
        val foot = size.height - insets.value.footPx(this).toFloat().coerceIn(0f, size.height * .4f)
        val zone = min(56.dp.toPx(), (foot - top) / 5f)
        val rate = 840.dp.toPx()
        var velocity = 0f
        var moveJob: kotlinx.coroutines.Job? = null
        val visit = {
          val at = Offset(point.x.coerceIn(0f, (size.width - 1f).coerceAtLeast(0f)), point.y.coerceIn(top, (foot - 1f).coerceAtLeast(top)))
          // Continue in the last column while crossing an empty side gutter.
          val hit = host.at(room, at)
          if (hit != null) lastX = at.x
          val id = (hit ?: if (at.x != lastX) host.at(room, Offset(lastX, at.y)) else null)?.key
          if (id != null && id != last) {
            last = id
            handler.value(id, "changed")
          }
        }
        handler.value(key, "began")
        try {
          while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val next = event.changes.singleOrNull() ?: break
            if (next.id != down.id) break
            next.consume()
            if (!next.pressed) {
              completed = true
              break
            }
            point = next.position
            if (!dragging) {
              // Holding still at the edge is a selection, not an auto-scroll.
              if ((point - down.position).getDistance() <= viewConfiguration.touchSlop) continue
              dragging = true
            }
            visit()
            if (scroll == null || zone <= 0f) continue
            val edge = (1f - (foot - point.y) / zone).coerceIn(0f, 1f) - (1f - (point.y - top) / zone).coerceIn(0f, 1f)
            velocity = rate * edge * abs(edge)
            if (velocity != 0f && moveJob?.isActive != true) {
              moveJob = jobs.launch {
                var previous = withFrameNanos { it }
                while (velocity != 0f) {
                  val now = withFrameNanos { it }
                  val moved = scroll.move(velocity * (now - previous).coerceAtMost(32_000_000L) / 1_000_000_000f)
                  previous = now
                  visit()
                  if (moved == 0f) break
                }
              }
            }
          }
        } finally {
          moveJob?.cancel()
          handler.value(last, if (completed) "ended" else "cancelled")
        }
      }
    }
  }
}
