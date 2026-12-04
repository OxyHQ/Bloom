package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt
import so.oxy.bloom.std.Binding

/** A discrete adjustable range. Its selection, label and feedback change together for every input. */
@Composable
fun DetentTrack(value: Binding<Long>, labels: List<String>, modifier: Modifier = Modifier) {
  val last = labels.lastIndex.coerceAtLeast(0)
  val index = value.get().coerceIn(0L, last.toLong()).toInt()
  val enabled = labels.size >= 2 && !LocalDisabled.current
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val tick = rememberSelectionTick()
  var focused by remember { mutableStateOf(false) }
  val setIndex by rememberUpdatedState<(Int) -> Boolean> { requested ->
    val next = requested.coerceIn(0, last).toLong()
    if (enabled && next != value.get().coerceIn(0L, last.toLong())) {
      value.set(next)
      tick()
      true
    } else false
  }
  val rail = Colors.mutedFill
  val fill = Colors.foreground
  val center = Colors.background
  val dot = Colors.muted
  val focus = Colors.primary
  Canvas(modifier
    .fillMaxWidth()
    .height(44.dp)
    .semantics {
      progressBarRangeInfo = ProgressBarRangeInfo(index.toFloat(), 0f..last.toFloat(), (last - 1).coerceAtLeast(0))
      stateDescription = labels.getOrNull(index).orEmpty()
      if (enabled) setProgress { if (it.isFinite()) setIndex(it.coerceIn(0f, last.toFloat()).roundToInt()) else false }
      else disabled()
    }
    .onFocusChanged { focused = it.isFocused }
    .onKeyEvent { event ->
      if (!enabled || event.type != KeyEventType.KeyDown) return@onKeyEvent false
      val next = when (event.key) {
        Key.DirectionLeft -> index + if (rtl) 1 else -1
        Key.DirectionRight -> index + if (rtl) -1 else 1
        Key.DirectionDown -> index - 1
        Key.DirectionUp -> index + 1
        Key.MoveHome -> 0
        Key.MoveEnd -> last
        else -> return@onKeyEvent false
      }
      setIndex(next)
      true
    }
    .focusable(enabled)
    .pointerInput(last, enabled, rtl) {
      if (!enabled) return@pointerInput
      awaitEachGesture {
        val down = awaitFirstDown()
        val inset = min(22.dp.toPx(), size.width / 2f)
        val travel = size.width - 2f * inset
        if (travel <= 0f) return@awaitEachGesture
        fun choose(x: Float) {
          val fraction = ((x - inset) / travel).coerceIn(0f, 1f)
          setIndex(((if (rtl) 1f - fraction else fraction) * last).roundToInt())
        }
        var dragging = false
        do {
          val event = awaitPointerEvent()
          val point = event.changes.firstOrNull { it.id == down.id } ?: break
          if (point.isConsumed) break
          val delta = point.position - down.position
          if (!dragging && abs(delta.y) > viewConfiguration.touchSlop && abs(delta.y) >= abs(delta.x)) break
          if (abs(delta.x) > viewConfiguration.touchSlop) dragging = true
          if (dragging || !point.pressed) {
            choose(point.position.x)
            point.consume()
          }
        } while (point.pressed)
      }
    },
  ) {
    val radius = min(min(size.width, size.height) / 2f, 22.dp.toPx())
    if (radius <= 0) return@Canvas
    val width = size.width
    val y = size.height / 2f
    val thumb = min(18.dp.toPx(), radius)
    fun stopX(stop: Int): Float {
      val fraction = if (last == 0) 0f else stop.toFloat() / last
      return radius + (width - 2f * radius) * if (rtl) 1f - fraction else fraction
    }
    val x = stopX(index)
    val round = CornerRadius(radius)
    drawRoundRect(rail, Offset(0f, y - radius), Size(width, radius * 2f), round)
    val fillWidth = if (rtl) width - x + thumb else x + thumb
    drawRoundRect(fill, Offset(if (rtl) width - fillWidth else 0f, y - radius), Size(fillWidth, radius * 2f), round)
    for (stop in labels.indices) {
      drawCircle(dot, min(2.5.dp.toPx(), radius), Offset(stopX(stop), y))
    }
    drawCircle(fill, thumb, Offset(x, y))
    drawCircle(center, (thumb - 4.dp.toPx()).coerceAtLeast(0f), Offset(x, y))
    if (focused) {
      val edge = 2.dp.toPx().coerceAtMost(radius)
      drawRoundRect(focus, Offset(edge / 2f, y - radius + edge / 2f), Size(width - edge, 2f * radius - edge),
        CornerRadius(radius - edge / 2f), style = Stroke(edge))
    }
  }
}
