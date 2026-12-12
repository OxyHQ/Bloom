package so.oxy.bloom.ui

import android.app.UiModeManager
import android.os.Build
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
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

/** Read the system contrast while these controls are visible and release the listener with them. */
@Composable @androidx.compose.ui.UiComposable
internal fun increasedControlContrast(): Boolean {
  if (Build.VERSION.SDK_INT < 34) return false
  val context = LocalContext.current
  val manager = remember(context) { context.getSystemService(UiModeManager::class.java) } ?: return false
  var increased by remember(manager) { mutableStateOf(manager.contrast > 0f) }
  DisposableEffect(manager) {
    val listener = UiModeManager.ContrastChangeListener { increased = it > 0f }
    manager.addContrastChangeListener(context.mainExecutor, listener)
    increased = manager.contrast > 0f
    onDispose { manager.removeContrastChangeListener(listener) }
  }
  return increased
}

/** A discrete adjustable range. Its selection, label and feedback change together for every input. */
@Composable @androidx.compose.ui.UiComposable
fun DetentTrack(
  value: Binding<Long>, labels: List<String>, onCommit: (() -> Unit)? = null,
  modifier: Modifier = Modifier, foreground: Color? = null, label: String? = null,
) {
  val last = labels.lastIndex.coerceAtLeast(0)
  val index = value.get().coerceIn(0L, last.toLong()).toInt()
  val enabled = labels.size >= 2 && !LocalDisabled.current
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val commit by rememberUpdatedState(onCommit)
  var draggingFraction by remember { mutableStateOf<Float?>(null) }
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
  val fill = foreground ?: LocalForeground.current ?: Colors.primary
  val thumb = Colors.onPrimary
  val railColor = Colors.surface
  val increased = increasedControlContrast()
  val markColor = if (increased) Colors.foreground else Colors.muted
  val borderColor = if (increased) Colors.foreground else Colors.border
  Canvas(modifier
    .fillMaxWidth()
    .height(72.dp)
    .semantics {
      progressBarRangeInfo = ProgressBarRangeInfo(index.toFloat(), 0f..last.toFloat(), (last - 1).coerceAtLeast(0))
      if (!label.isNullOrBlank()) contentDescription = label
      stateDescription = labels.getOrNull(index).orEmpty()
      if (enabled) setProgress { if (it.isFinite()) setIndex(it.coerceIn(0f, last.toFloat()).roundToInt()) else false }
      else disabled()
      if (enabled && onCommit != null) onClick { commit?.invoke(); true }
    }
    .onFocusChanged { focused = it.isFocused }
    .onKeyEvent { event ->
      if (!enabled || event.type != KeyEventType.KeyDown) return@onKeyEvent false
      val next = when (event.key) {
        Key.Enter, Key.NumPadEnter, Key.DirectionCenter -> {
          if (event.nativeKeyEvent.repeatCount == 0) commit?.invoke()
          return@onKeyEvent commit != null
        }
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
      try {
        awaitEachGesture {
          val down = awaitFirstDown()
          val inset = min(36.dp.toPx(), size.width / 2f)
          val travel = size.width - 2f * inset
          if (travel <= 0f) return@awaitEachGesture
          var dragging = false
          do {
            val event = awaitPointerEvent()
            val point = event.changes.firstOrNull { it.id == down.id } ?: break
            if (point.isConsumed) break
            val delta = point.position - down.position
            if (!dragging && abs(delta.y) > viewConfiguration.touchSlop && abs(delta.y) >= abs(delta.x)) break
            if (abs(delta.x) > viewConfiguration.touchSlop) dragging = true
            if (dragging || !point.pressed) {
              val physical = ((point.position.x - inset) / travel).coerceIn(0f, 1f)
              val logical = if (rtl) 1f - physical else physical
              draggingFraction = logical
              setIndex((logical * last).roundToInt())
              point.consume()
              if (!point.pressed) commit?.invoke()
            }
          } while (point.pressed)
          draggingFraction = null
        }
      } finally {
        draggingFraction = null
      }
    },
  ) {
    val width = size.width
    val y = size.height / 2f
    val radius = min(width / 2f, y)
    if (radius <= 0f) return@Canvas
    val edge = min(1.dp.toPx(), radius)
    val rail = CornerRadius(radius)
    drawRoundRect(railColor, cornerRadius = rail)
    drawRoundRect(borderColor, Offset(edge / 2f, edge / 2f),
      Size(width - edge, size.height - edge), CornerRadius(radius - edge / 2f), style = Stroke(edge))
    if (labels.isEmpty()) return@Canvas
    val inset = min(36.dp.toPx(), width / 2f)
    val travel = width - 2f * inset
    fun at(fraction: Float) = inset + (if (rtl) 1f - fraction else fraction) * travel
    val progress = draggingFraction ?: if (last > 0) index.toFloat() / last else 0f
    val center = at(progress)
    val innerRadius = min(24.dp.toPx(), inset)
    val first = at(0f)
    drawRoundRect(fill, Offset(min(first, center) - innerRadius, y - innerRadius),
      Size(abs(center - first) + 2f * innerRadius, 2f * innerRadius), CornerRadius(innerRadius))
    labels.indices.forEach { i ->
      val fraction = if (last > 0) i.toFloat() / last else 0f
      drawCircle(if (fraction <= progress) thumb else markColor,
        min(6.dp.toPx(), radius), Offset(at(fraction), y))
    }
    drawCircle(thumb, min(20.dp.toPx(), innerRadius), Offset(center, y))
    if (focused) drawRoundRect(fill, Offset(edge, edge), Size(width - 2f * edge, size.height - 2f * edge),
      CornerRadius(radius - edge), style = Stroke(2f * edge))
  }
}
