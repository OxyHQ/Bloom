package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.SemanticsPropertyReceiver
import androidx.compose.ui.semantics.disabled as markDisabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/**
 * `Checkbox($agreed, "I agree")`: Bloom's checkbox (src/checkbox): a box of 12, 14, 16 or 20 with a 4 radius and its label (and
 * `.description`) beside it. Unmarked it is the surface with a 1 border; marked it is the tone's colour with its tick (or the bar
 * of `.indeterminate()`), a 2 highlight along its top and the colour again as its edge. A disabled box dims, not its label;
 * `.readOnly()` draws the state at full strength and takes no press. The 200 ms draw-in of the tick is not drawn.
 */
@Composable @androidx.compose.ui.UiComposable
fun Checkbox(
  isOn: Binding<Boolean>,
  label: String = "",
  description: String? = null,
  size: ControlSize = ControlSize.md,
  tint: Tone = Tone.accent,
  readOnly: Boolean = false,
  indeterminate: Boolean = false,
  disabled: Boolean = false,
  accessibilityName: String? = null,
  modifier: Modifier = Modifier,
) {
  val field = LocalFieldControl.current
  val off = disabled || field?.disabled == true
  val on = isOn.get()
  val marked = on || indeterminate
  val touch = adaptiveTouch
  val box = when (size) {
    ControlSize.xs -> 12.dp
    ControlSize.sm -> 14.dp
    ControlSize.md -> if (touch) 20.dp else 16.dp
    ControlSize.lg, ControlSize.xl -> 20.dp
  }
  val gap = when (size) {
    ControlSize.xs -> 4.dp
    ControlSize.sm -> 6.dp
    else -> 8.dp
  }
  val (labelType, descriptionType) = when (size) {
    ControlSize.xs -> Font.caption1Medium to Font.caption1Regular
    ControlSize.sm -> Font.body2Medium to Font.body2Regular
    ControlSize.md -> Font.bodyMedium to Font.bodyRegular
    ControlSize.lg, ControlSize.xl -> Font.headlineMedium to Font.bodyRegular
  }
  // `accessibilityName`: what a box with no label of its own is called (a list row's, `ListItem.checkable`), never drawn.
  val name = label.ifEmpty { accessibilityName ?: field?.label ?: "" }
  val state = when {
    indeterminate -> ToggleableState.Indeterminate
    on -> ToggleableState.On
    else -> ToggleableState.Off
  }
  // One node, as a select's: the name, the state and the press are its own (a read-only box is the state and the name, with no
  // press), and a press under a finger reaches Compose's 48 dp target without moving the layout.
  val named: SemanticsPropertyReceiver.() -> Unit = {
    role = Role.Checkbox
    if (name.isNotEmpty()) contentDescription = name
    toggleableState = state
    if (readOnly) stateDescription = if (indeterminate) "mixed" else if (on) "checked" else "unchecked"
    if (off) markDisabled() else if (!readOnly) onClick { isOn.set(!on); true }
  }
  val press = Modifier
    .clearAndSetSemantics(named)
    .then(
      if (readOnly) Modifier else Modifier.clickable(
        enabled = !off,
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        role = Role.Checkbox,
        onClick = { isOn.set(!on) },
      ),
    )
  val hasText = name.isNotEmpty() || description != null
  // The box sits centred on the label's first line.
  val lineHeight = with(androidx.compose.ui.platform.LocalDensity.current) { labelType.lineHeight.toDp() }
  // Reserve the target in the layout so the neighbouring editor and this
  // checkbox have disjoint touch bounds even when the row has no label.
  val target = if (touch) Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp) else Modifier
  Row(
    modifier.then(press).then(target),
    horizontalArrangement = if (touch && !hasText) Arrangement.Center else Arrangement.spacedBy(gap),
    verticalAlignment = if (touch && !hasText) Alignment.CenterVertically else Alignment.Top,
  ) {
    CheckboxBox(box, marked, indeterminate, tint, off, Modifier.padding(top = if (hasText) ((lineHeight - box) / 2).coerceAtLeast(0.dp) else 0.dp))
    if (hasText) {
      Column {
        if (name.isNotEmpty()) BasicText(name, style = rampStyle(labelType, Colors.foreground))
        if (description != null) {
          BasicText(
            description,
            Modifier.padding(top = if (name.isNotEmpty()) 2.dp else 0.dp),
            style = rampStyle(descriptionType, Colors.muted),
          )
        }
      }
    }
  }
}

private const val TICK = "M4 7.7002L6.64645 10.3466C6.84171 10.5419 7.15829 10.5419 7.35355 10.3466L12 5.7002"
private const val BAR = "M4.5 8H8H11.5"

@Composable @androidx.compose.ui.UiComposable
private fun CheckboxBox(box: androidx.compose.ui.unit.Dp, marked: Boolean, indeterminate: Boolean, tint: Tone, disabled: Boolean, modifier: Modifier) {
  val shape = RoundedCornerShape(4.dp)
  val accent = tint.color
  val ink = Colors.onPrimary
  val surface = Colors.card
  val border = Colors.border
  val tick = remember { PathParser().parsePathString(TICK).toPath() }
  val bar = remember { PathParser().parsePathString(BAR).toPath() }
  Box(
    modifier
      .size(box)
      .alpha(if (disabled) 0.5f else 1f)
      .clip(shape)
      .then(if (marked) Modifier else Modifier.border(1.dp, border, shape)),
  ) {
    Canvas(Modifier.size(box)) {
      if (marked) {
        // accent-500 to accent-600, the edge in accent-500, and a white 25% line along the top.
        drawRect(Brush.verticalGradient(listOf(accent, lerp(accent, Color.Black, 0.12f))))
        drawRect(accent, style = Stroke(width = 2.dp.toPx()))
        drawRect(Color.White.copy(alpha = 0.25f), size = Size(size.width, 2.dp.toPx()))
        val s = size.width / 16f
        scale(s, s, pivot = Offset.Zero) {
          drawPath(
            if (indeterminate) bar else tick,
            ink,
            style = Stroke(width = 2f, cap = StrokeCap.Round, join = StrokeJoin.Round),
          )
        }
      } else if (!disabled) {
        drawRect(surface)
      }
    }
  }
}

/**
 * `RadioIndicator(selected)`: the round mark of one choice among several (Bloom's `radio-indicator/RadioIndicator.tsx`), a picture inside
 * the control that chooses it. 16 across (`md`; 14 for `sm`, 20 for `lg`): unselected the card's fill in a border hairline, selected the
 * tone's gradient (500 to 600) with its inset edge and a white 25% line along the top, a dot of 37.5% in the accent's ink. Select and
 * deselect cross-fade the two surfaces over 200 ms on CSS's `ease`, and the dot scales and fades with them.
 */
@Composable @androidx.compose.ui.UiComposable
fun RadioIndicator(
  selected: Boolean,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val side = when (size) {
    ControlSize.xs, ControlSize.sm -> 14.dp
    ControlSize.md -> 16.dp
    ControlSize.lg, ControlSize.xl -> 20.dp
  }
  val progress by androidx.compose.animation.core.animateFloatAsState(
    if (selected) 1f else 0f,
    androidx.compose.animation.core.tween(200, easing = androidx.compose.animation.core.CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)),
    label = "radio",
  )
  val accent = Tone.accent.color
  val surface = Colors.card
  val border = Colors.border
  val ink = Colors.onPrimary
  Box(modifier.size(side).clearAndSetSemantics {}) {
    Canvas(Modifier.size(side)) {
      val box = this.size
      val unit = box.width / 16f
      val radius = box.width / 2f
      // The surface and its hairline, fading out as the accent fades in.
      if (progress < 1f) {
        drawCircle(surface.copy(alpha = surface.alpha * (1f - progress)), radius)
        drawCircle(border.copy(alpha = border.alpha * (1f - progress)), radius - unit / 2f, style = Stroke(width = unit))
      }
      if (progress > 0f) {
        drawCircle(
          Brush.verticalGradient(listOf(accent, lerp(accent, Color.Black, 0.12f))),
          radius,
          alpha = progress,
        )
        drawCircle(accent, radius - unit / 2f, style = Stroke(width = unit), alpha = progress)
        // The top highlight: a white 25% band two units deep, inside the circle.
        clipPath(Path().apply { addOval(androidx.compose.ui.geometry.Rect(0f, 0f, box.width, box.height)) }) {
          drawRect(Color.White.copy(alpha = 0.25f * progress), size = Size(box.width, 2f * unit))
        }
        val dot = box.width * 0.375f / 2f * (0.5f + 0.5f * progress)
        drawCircle(ink, dot, alpha = progress)
      }
    }
  }
}
