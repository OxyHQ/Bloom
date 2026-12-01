// Bloom's choice controls on the Kotlin runtime: the checkbox (React Native's `checkbox/Checkbox.tsx`
// and its glyph, `checkbox/shared.tsx`), its colours from Bloom's accent ramp (`HueMath.colorRamp`).
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.triStateToggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** The checkbox's sizes (`CHECKBOX_SIZE_CONFIG`, `CHOICE_CONTROL_SIZES`): its box, gap and type. */
internal object CheckboxGeometry {
  /** `rounded-sm`: 4. */
  val corner = 4.dp

  /** Between the label and the description under it. */
  val descriptionGap = 2.dp

  /** The tick draws itself in over 200ms (React Native's `Animated.timing`, its ease in and out). */
  const val DRAW_MS = 200
  val drawEasing = CubicBezierEasing(0.42f, 0f, 0.58f, 1f)

  fun box(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 12.dp
    ControlSize.sm -> 14.dp
    ControlSize.md -> 16.dp
    ControlSize.lg -> 20.dp
  }

  fun gap(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 4.dp
    ControlSize.sm -> 6.dp
    ControlSize.md, ControlSize.lg -> 8.dp
  }

  fun label(size: ControlSize) = when (size) {
    ControlSize.xs -> Font.caption1Medium
    ControlSize.sm -> Font.body2Medium
    ControlSize.md -> Font.bodyMedium
    ControlSize.lg -> Font.headlineMedium
  }

  fun description(size: ControlSize) = when (size) {
    ControlSize.xs -> Font.caption1Regular
    ControlSize.sm -> Font.body2Regular
    ControlSize.md, ControlSize.lg -> Font.bodyRegular
  }
}

/** The tick and the indeterminate bar, in a 16-unit box. */
private val CHECK_PATH = androidx.compose.ui.graphics.vector.PathParser()
  .parsePathString("M4 7.7002L6.64645 10.3466C6.84171 10.5419 7.15829 10.5419 7.35355 10.3466L12 5.7002")
  .toPath()

/**
 * `Checkbox($isOn, label)`: Bloom's checkbox, its box beside the label (and a `.description` under
 * it) on the label's first line. Unmarked, the box is the card on Bloom's material in a 1px border;
 * marked, the tint's ramp (500 to 600, 400 to 500 while pressed) with a white inner highlight along
 * its top and its tick drawn in over 200ms (`.indeterminate()`: a bar). A press anywhere on the row
 * toggles it, unless `.disabled()` (the box at half, the label at full strength) or `.readOnly()`.
 */
@Composable
fun Checkbox(
  isOn: Binding<Boolean>,
  label: String? = null,
  description: String? = null,
  size: ControlSize = ControlSize.md,
  tint: Tone = Tone.accent,
  disabled: Boolean = false,
  readOnly: Boolean = false,
  indeterminate: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val checked = isOn.get()
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  val box = CheckboxGeometry.box(size)
  val labelType = CheckboxGeometry.label(size)
  val hasLabel = !label.isNullOrEmpty()
  val hasText = hasLabel || !description.isNullOrEmpty()
  val state = when {
    indeterminate -> ToggleableState.Indeterminate
    checked -> ToggleableState.On
    else -> ToggleableState.Off
  }
  Row(
    modifier
      .then(
        if (readOnly) {
          Modifier
        } else {
          // Tri-state, so assistive technology hears an indeterminate box as mixed.
          Modifier.triStateToggleable(
            state = state,
            interactionSource = source,
            indication = null,
            enabled = !disabled,
            role = Role.Checkbox,
          ) { isOn.set(!checked) }
        },
      )
      .semantics { if (label != null && label.isNotEmpty()) contentDescription = label },
    horizontalArrangement = Arrangement.spacedBy(CheckboxGeometry.gap(size)),
    verticalAlignment = Alignment.Top,
  ) {
    // The box centred on the label's first line.
    val lineHeight = labelType.lineHeight.value.dp
    CheckboxGlyph(
      box = box,
      state = state,
      tint = tint,
      disabled = disabled,
      highlighted = pressed && !disabled && !readOnly,
      modifier = if (hasText) Modifier.padding(top = (lineHeight - box) / 2) else Modifier,
    )
    if (hasText) {
      Column(Modifier.weight(1f, fill = false)) {
        if (hasLabel) Text(label ?: "", font = labelType, foreground = Colors.foreground)
        if (!description.isNullOrEmpty()) {
          Text(
            description,
            font = CheckboxGeometry.description(size),
            foreground = Colors.muted,
            modifier = if (hasLabel) Modifier.padding(top = CheckboxGeometry.descriptionGap) else Modifier,
          )
        }
      }
    }
  }
}

/** The box and its mark (`CheckboxGlyph`). */
@Composable
private fun CheckboxGlyph(box: Dp, state: ToggleableState, tint: Tone, disabled: Boolean, highlighted: Boolean, modifier: Modifier) {
  val shape = RoundedCornerShape(CheckboxGeometry.corner)
  val color = tint.color
  // The mark on the tint: the accent's own foreground, white on another tone's colour.
  val mark = if (tint == Tone.accent || tint == Tone.primary || tint == Tone.vivid) Colors.onPrimary else Color.White
  val marked = state != ToggleableState.Off
  // `colorRamp(color, ACCENT_TABLE)`: its 400, 500 and 600, worked out once per colour.
  val ramp = remember(color) { HueMath.colorRamp(Rgba.of(color), HueMath.ACCENT_TABLE).mapValues { it.value.color } }
  val body = if (marked) {
    val top = ramp.getValue(if (highlighted) 400 else 500)
    val bottom = ramp.getValue(if (highlighted) 500 else 600)
    val edge = ramp.getValue(500)
    Modifier
      .clip(shape)
      .background(Brush.verticalGradient(listOf(top, bottom)))
      // `inset 0 2px 0 0 rgba(255,255,255,0.25), inset 0 0 0 1px accent-500`.
      .drawWithContent {
        drawContent()
        val r = CheckboxGeometry.corner.toPx()
        val ring = 1.dp.toPx()
        drawRoundRect(edge, Offset(ring / 2, ring / 2), Size(size.width - ring, size.height - ring), CornerRadius(r - ring / 2), style = Stroke(ring))
        val rim = Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(0f, 0f, size.width, size.height, CornerRadius(r))) }
        clipPath(rim) { drawRect(Color.White.copy(alpha = 0.25f), size = Size(size.width, 2.dp.toPx())) }
      }
  } else if (disabled) {
    Modifier.clip(shape).background(Colors.card).border(1.dp, Colors.border, shape)
  } else {
    Modifier.bloomMaterial(shape, Colors.card).border(1.dp, Colors.border, shape)
  }
  Box(modifier.size(box).alpha(if (disabled) 0.5f else 1f).then(body), contentAlignment = Alignment.Center) {
    when (state) {
      ToggleableState.Indeterminate -> Canvas(Modifier.size(box)) {
        val s = size.width / 16f
        scale(s, s, pivot = Offset.Zero) {
          drawLine(mark, Offset(4.5f, 8f), Offset(11.5f, 8f), strokeWidth = 2f, cap = StrokeCap.Round)
        }
      }
      ToggleableState.On -> CheckMark(box, mark)
      ToggleableState.Off -> Unit
    }
  }
}

/** The tick, drawn in along its length over 200ms when it appears. */
@Composable
private fun CheckMark(box: Dp, color: Color) {
  // Under reduced motion (Android's animator scale at 0) the tick is drawn whole at once.
  val context = LocalContext.current
  val reduced = remember(context) {
    android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
  }
  val drawn = remember { Animatable(if (reduced) 1f else 0f) }
  LaunchedEffect(Unit) { drawn.animateTo(1f, tween(CheckboxGeometry.DRAW_MS, easing = CheckboxGeometry.drawEasing)) }
  Canvas(Modifier.size(box)) {
    val s = size.width / 16f
    scale(s, s, pivot = Offset.Zero) {
      val measure = PathMeasure().apply { setPath(CHECK_PATH, false) }
      val part = Path()
      measure.getSegment(0f, measure.length * drawn.value, part, true)
      drawPath(part, color, style = Stroke(width = 2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
  }
}
