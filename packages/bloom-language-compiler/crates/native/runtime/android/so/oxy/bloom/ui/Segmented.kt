// Bloom's segmented control on the Kotlin runtime (React Native's
// `segmented-control/SegmentedControl.tsx`): the options in a pill track, the chosen one's thumb
// sliding under it, a drag across the track choosing as it lets go.
package so.oxy.bloom.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInParent
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Binding
import kotlin.math.roundToInt

/** `.style(…)` of a segmented control: `solid` (the track and its thumb) or `plain` (neither). */
enum class SegmentedStyle { solid, plain }

/** The segmented control's geometry (`GEOMETRY`, `TRACK_PADDING`, `SEGMENT_GAP`, `TRANSITION_MS`). */
internal object SegmentedGeometry {
  val trackPadding = 4.dp
  val gap = 2.dp
  const val TRANSITION_MS = 200

  /** CSS `ease`, the thumb's and the text's 200ms. */
  val ease = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)

  fun height(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 16.dp
    ControlSize.sm -> 24.dp
    ControlSize.md -> 28.dp
    ControlSize.lg -> 36.dp
  }

  fun sides(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 6.dp
    ControlSize.sm -> 8.dp
    ControlSize.md -> 10.dp
    ControlSize.lg -> 12.dp
  }

  fun type(size: ControlSize, chosen: Boolean) = when (size) {
    ControlSize.xs -> if (chosen) Font.caption1Medium else Font.caption1Regular
    ControlSize.sm -> if (chosen) Font.body2Medium else Font.body2Regular
    ControlSize.md, ControlSize.lg -> if (chosen) Font.bodyMedium else Font.bodyRegular
  }
}

/** What an `Option` of a segmented control reads: the choice, the rung, and where segments lie. */
private class SegmentedScope(
  val chosen: Any?,
  val choose: (Any?) -> Unit,
  val size: ControlSize,
  val disabled: Boolean,
  val tabs: Boolean,
  /** Each segment's left edge and width in the track, in px, by its value. */
  val bounds: MutableMap<Any?, Pair<Float, Float>>,
  val disabledValues: MutableMap<Any?, Boolean>,
)

private val LocalSegmented = staticCompositionLocalOf<SegmentedScope?> { null }

/**
 * `Segmented($choice) { Option(value, label) … }`: Bloom's segmented control. `solid` (the default
 * [style]) is a pill track of the raised fill, 4dp in, its segments 2dp apart and each the size's
 * height (28dp at `md`), the chosen one on the card's thumb that slides to a new choice over 200ms;
 * `plain` draws no track and no thumb. The chosen segment's label is medium in the text colour,
 * the others regular in the secondary text. A press chooses an option, with the selection tick; a
 * drag across the track carries the thumb and chooses where it lets go. [disabled] dims every
 * segment to half; `.tabs()` makes it a tab list for assistive technology. [label] names it.
 */
@Composable
fun <T> Segmented(
  selection: Binding<T>,
  label: String? = null,
  style: SegmentedStyle = SegmentedStyle.solid,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  tabs: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val solid = style == SegmentedStyle.solid
  val pad = if (solid) SegmentedGeometry.trackPadding else 0.dp
  val tick = rememberSelectionTick()
  val chosen = selection.get()
  val latest by rememberUpdatedState(selection)
  val bounds = remember { mutableStateMapOf<Any?, Pair<Float, Float>>() }
  val disabledValues = remember { mutableStateMapOf<Any?, Boolean>() }
  @Suppress("UNCHECKED_CAST")
  val choose: (Any?) -> Unit = { value ->
    if (value != latest.get()) {
      tick()
      latest.set(value as T)
    }
  }
  val thumbX = remember { Animatable(0f) }
  val thumbWidth = remember { Animatable(0f) }
  var placed by remember { mutableStateOf(false) }
  var dragging by remember { mutableStateOf(false) }
  val target = bounds[chosen]
  // The thumb slides to the chosen segment (and is put there, unanimated, the first time).
  LaunchedEffect(target, dragging) {
    if (target == null || dragging) return@LaunchedEffect
    if (!placed) {
      thumbX.snapTo(target.first)
      thumbWidth.snapTo(target.second)
      placed = true
    } else {
      launch { thumbX.animateTo(target.first, tween(SegmentedGeometry.TRANSITION_MS, easing = SegmentedGeometry.ease)) }
      thumbWidth.animateTo(target.second, tween(SegmentedGeometry.TRANSITION_MS, easing = SegmentedGeometry.ease))
    }
  }
  val scope = rememberCoroutineScope()
  val track = Colors.surface
  val thumb = Colors.card
  val dark = LocalDark.current
  val density = LocalDensity.current
  val padPx = with(density) { pad.toPx() }
  var candidate by remember { mutableStateOf<Any?>(null) }
  Box(
    modifier
      .height(SegmentedGeometry.height(size) + pad * 2)
      .then(if (solid) Modifier.bloomMaterial(RoundedCornerShape(50), track) else Modifier)
      .semantics {
        if (label != null) contentDescription = label
      }
      .pointerInput(disabled) {
        if (disabled) return@pointerInput
        detectHorizontalDragGestures(
          onDragStart = { start ->
            val origin = bounds.entries.firstOrNull { (v, b) -> start.x - padPx in b.first..(b.first + b.second) && disabledValues[v] != true }
            dragging = origin != null
            candidate = null
          },
          onHorizontalDrag = { change, _ ->
            if (!dragging) return@detectHorizontalDragGestures
            val x = change.position.x - padPx
            val enabled = bounds.entries.filter { disabledValues[it.key] != true }.sortedBy { it.value.first }
            if (enabled.isEmpty()) return@detectHorizontalDragGestures
            var left = enabled.first()
            var right = enabled.last()
            for (item in enabled) {
              val center = item.value.first + item.value.second / 2
              if (center <= x) left = item
              if (center >= x) {
                right = item
                break
              }
            }
            val start = left.value.first + left.value.second / 2
            val end = right.value.first + right.value.second / 2
            val progress = if (end == start) 0f else ((x - start) / (end - start)).coerceIn(0f, 1f)
            scope.launch {
              thumbX.snapTo(left.value.first + (right.value.first - left.value.first) * progress)
              thumbWidth.snapTo(left.value.second + (right.value.second - left.value.second) * progress)
            }
            candidate = if (progress < 0.5f) left.key else right.key
            change.consume()
          },
          onDragEnd = {
            if (dragging) {
              dragging = false
              candidate?.let(choose)
            }
          },
          onDragCancel = { dragging = false },
        )
      }
      .padding(pad),
  ) {
    if (solid && placed) {
      val shadow = if (dark) Color(0x29000000) else Color(0x0D000000)
      Box(
        Modifier
          .fillMaxHeight()
          // Placed and sized in layout, from the animations, so the slide recomposes nothing.
          .layout { measurable, constraints ->
            val w = thumbWidth.value.roundToInt().coerceAtLeast(0)
            val placeable = measurable.measure(constraints.copy(minWidth = w, maxWidth = w))
            layout(w, placeable.height) { placeable.place(thumbX.value.roundToInt(), 0) }
          }
          // `0 1px 0 0` of the shadow under the thumb.
          .drawBehind {
            val r = this.size.height / 2
            drawRoundRect(shadow, Offset(0f, 1.dp.toPx()), Size(this.size.width, this.size.height), CornerRadius(r))
          }
          .bloomMaterial(RoundedCornerShape(50), thumb),
      )
    }
    val owner = SegmentedScope(chosen, choose, size, disabled, tabs, bounds, disabledValues)
    CompositionLocalProvider(LocalSegmented provides owner) {
      Row(
        Modifier.fillMaxHeight(),
        horizontalArrangement = Arrangement.spacedBy(SegmentedGeometry.gap),
        verticalAlignment = Alignment.CenterVertically,
      ) { content() }
    }
  }
}

/**
 * `Option(value, label)`: one segment of the [Segmented] control around it, as wide as its label
 * (the track hugs its segments); `.disabled()` dims it to half and takes no press.
 */
@Composable
fun <T> Option(
  value: T,
  label: String,
  disabled: Boolean = false,
  testID: String? = null,
  modifier: Modifier = Modifier,
) {
  val owner = LocalSegmented.current ?: return
  val off = owner.disabled || disabled
  val chosen = owner.chosen == value
  SideEffect { owner.disabledValues[value] = off }
  // A segment that leaves (a condition, a changed list) is no longer a place the drag can choose.
  DisposableEffect(value) {
    onDispose {
      owner.bounds.remove(value)
      owner.disabledValues.remove(value)
    }
  }
  val ink by animateColorAsState(
    if (chosen) Colors.foreground else Colors.muted,
    tween(SegmentedGeometry.TRANSITION_MS, easing = SegmentedGeometry.ease),
    label = "segment",
  )
  Box(
    modifier
      .height(SegmentedGeometry.height(owner.size))
      .onGloballyPositioned { owner.bounds[value] = it.boundsInParent().left to it.size.width.toFloat() }
      .clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        enabled = !off,
      ) { owner.choose(value) }
      .semantics {
        role = if (owner.tabs) Role.Tab else Role.RadioButton
        selected = chosen
      }
      .alpha(if (off) 0.5f else 1f)
      .padding(horizontal = SegmentedGeometry.sides(owner.size)),
    contentAlignment = Alignment.Center,
  ) {
    Text(label, font = SegmentedGeometry.type(owner.size, chosen), foreground = ink, lines = 1, textAlign = TextAlignment.center)
  }
}
