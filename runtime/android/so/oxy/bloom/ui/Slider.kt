// `Slider` for the kotlin-compose backend, as Bloom's React Native component draws it (`src/slider/Slider.tsx`), the DOM's twin
// (`runtime/web/src/slider.ts`):
//
//   label    body-medium, 8 over the track (no node of its own for TalkBack: the slider carries the name)
//   track    32 tall (and 32 more over it for the value bubble), the hit area: a tap sets the value, a horizontal drag moves it (a
//            vertical swipe still scrolls the page), and where it comes to rest is `onCommit`'s
//   rail     6 tall (`thickness`), a capsule in the surface colour; the fill from the start to the thumb, the tone's colour falling to
//            a shade darker (the accent's 500 to 600), or `fillTint`
//   thumb    20 (`thumbSize`), the card's fill in a hairline (dragged: the tone's), a soft shadow, an 8 dot in the fill's paint
//   bubble   the value (`valueFormat`) 8 over the thumb in a 28 tall chip with its arrow, lifted 2 while dragged (`showsValue = false`
//            draws none)
//   disabled half opacity, no gesture, no adjustment
//
// TalkBack reads it as a slider (its range and value, the formatted value as its state) and its increment and decrement move it a
// keyboard step, committing at once.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled as markDisabled
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.roundToLong
import so.oxy.bloom.std.Binding

/** `raw` on the slider's steps from [min] (none when [step] is 0), within its ends, with no floating-point drift. */
internal fun sliderQuantize(raw: Double, min: Double, max: Double, step: Double): Double {
  if (!(step > 0.0)) return raw.coerceIn(min, maxOf(min, max))
  val snapped = min + ((raw - min) / step).roundToLong() * step
  val decimals = step.toBigDecimal().stripTrailingZeros().scale().coerceAtLeast(0)
  val rounded = if (decimals > 0) snapped.toBigDecimal().setScale(decimals, java.math.RoundingMode.HALF_UP).toDouble() else snapped
  return rounded.coerceIn(min, maxOf(min, max))
}

/** `.size`'s rail and thumb (the kit's `geometry`). */
private fun sliderGeometry(size: ControlSize): Pair<Dp, Dp> =
  when (size) {
    ControlSize.xs -> 4.dp to 14.dp
    ControlSize.sm -> 4.dp to 16.dp
    ControlSize.md -> 6.dp to 20.dp
    ControlSize.lg, ControlSize.xl -> 8.dp to 24.dp
  }

private const val TRACK = 32
private const val BUBBLE_SPACE = 32

/**
 * `Slider($value, title)`: the binding's number chosen between [min] and [max] on [step]'s steps, with the value over its thumb. A
 * drag writes the binding as it moves and [onCommit] gets the value where it came to rest; a tap sets it and commits; TalkBack's
 * adjustment moves it [keyboardStep] (a step) and commits.
 */
@Composable
fun Slider(
  value: Binding<Double>,
  title: String = "",
  min: Double = 0.0,
  max: Double = 100.0,
  step: Double = 1.0,
  keyboardStep: Double? = null,
  size: ControlSize = ControlSize.md,
  tint: Tone = Tone.accent,
  disabled: Boolean = false,
  thickness: Dp? = null,
  thumbSize: Dp? = null,
  fillTint: Color? = null,
  trackTint: Color? = null,
  thumbTint: Color? = null,
  showsValue: Boolean = true,
  onCommit: ((Double) -> Unit)? = null,
  valueFormat: ((Double) -> String)? = null,
  label: String? = null,
  modifier: Modifier = Modifier,
) {
  val field = LocalFieldControl.current
  val off = disabled || field?.disabled == true
  val current = value.get()
  val (railDefault, knobDefault) = sliderGeometry(size)
  val rail = thickness ?: railDefault
  val knob = thumbSize ?: knobDefault
  val share = if (max > min) ((current - min) / (max - min)).coerceIn(0.0, 1.0).toFloat() else 0f
  val tone = tint.color
  val fill = fillTint ?: tone
  val dot = thumbTint ?: tone
  val text = valueFormat?.invoke(current) ?: current.toString().removeSuffix(".0")
  val name = label ?: title.ifEmpty { field?.label ?: "" }
  var dragging by remember { mutableStateOf(false) }
  var width by remember { mutableStateOf(0) }
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  // What the gestures read when they run, not when they were set up.
  val live by rememberUpdatedState(Triple(min, max, step))
  val now by rememberUpdatedState(current)
  val commit by rememberUpdatedState(onCommit)
  val write: (Double) -> Unit = { next -> if (next != now) value.set(next) }
  val valueAt = { x: Float ->
    val (lo, hi, by) = live
    val f = if (width > 0) (x / width).coerceIn(0f, 1f) else 0f
    sliderQuantize(lo + (if (rtl) 1f - f else f) * (hi - lo), lo, hi, by)
  }
  val adjust = keyboardStep ?: step
  val range = maxOf(max - min, 0.0)
  val stepCount = if (step > 0.0 && range / step <= 1000.0) ((range / step).roundToLong() - 1).coerceAtLeast(0).toInt() else 0

  Column(
    modifier
      .fillMaxWidth()
      .alpha(if (off) 0.5f else 1f)
      .clearAndSetSemantics {
        if (name.isNotEmpty()) contentDescription = name
        progressBarRangeInfo = ProgressBarRangeInfo(current.toFloat(), min.toFloat()..maxOf(min, max).toFloat(), stepCount)
        if (valueFormat != null) stateDescription = text
        if (off) {
          markDisabled()
        } else {
          setProgress { target ->
            // TalkBack's increment and decrement land a step either side: a keyboard step on the slider's own steps.
            val toward = if (target > current) current + adjust else current - adjust
            val next = sliderQuantize(if (abs(target - current) < adjust) toward else target.toDouble(), min, max, step)
            if (next != current) {
              value.set(next)
              onCommit?.invoke(next)
            }
            true
          }
        }
      },
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    if (title.isNotEmpty()) BasicText(title, style = rampStyle(Font.bodyMedium, Colors.foreground))
    BoxWithConstraints(
      Modifier
        .fillMaxWidth()
        .height((TRACK + if (showsValue) BUBBLE_SPACE else 0).dp)
        .onSizeChanged { width = it.width }
        .then(
          if (off) {
            Modifier
          } else {
            Modifier
              .pointerInput(Unit) {
                detectTapGestures { at ->
                  val next = valueAt(at.x)
                  write(next)
                  commit?.invoke(next)
                }
              }
              .pointerInput(Unit) {
                detectHorizontalDragGestures(
                  onDragStart = { at ->
                    dragging = true
                    write(valueAt(at.x))
                  },
                  onDragEnd = {
                    dragging = false
                    commit?.invoke(now)
                  },
                  onDragCancel = {
                    dragging = false
                    commit?.invoke(now)
                  },
                ) { change, _ ->
                  change.consume()
                  write(valueAt(change.position.x))
                }
              }
          },
        ),
    ) {
      val full = maxWidth
      val railTop = (if (showsValue) BUBBLE_SPACE.dp else 0.dp) + (TRACK.dp - rail) / 2
      val thumbTop = (if (showsValue) BUBBLE_SPACE.dp else 0.dp) + (TRACK.dp - knob) / 2
      val centre = full * share
      // The rail, and the fill from the start to the thumb.
      Box(
        Modifier
          .offset(y = railTop)
          .fillMaxWidth()
          .height(rail)
          .clip(CircleShape)
          .background(trackTint ?: Colors.surface),
      ) {
        Box(
          Modifier
            .width(full * share)
            .height(rail)
            .clip(CircleShape)
            .background(
              if (fillTint != null) {
                Brush.horizontalGradient(listOf(fill, fill))
              } else {
                Brush.horizontalGradient(listOf(fill, lerp(fill, Color.Black, 0.12f)))
              },
            ),
        )
      }
      // The value's chip and its arrow, 8 over the thumb, centred on it.
      if (showsValue) {
        SliderBubble(
          text,
          lifted = dragging,
          modifier = Modifier
            .align(Alignment.TopStart)
            .offset(x = centre - 100.dp, y = thumbTop - 36.dp - if (dragging) 2.dp else 0.dp)
            .width(200.dp),
        )
      }
      Box(
        Modifier
          .offset(x = centre - knob / 2, y = thumbTop)
          .size(knob)
          .shadow(if (dragging) 4.dp else 2.dp, CircleShape)
          .clip(CircleShape)
          .background(Colors.card)
          .border(1.dp, if (dragging) tone else Colors.input, CircleShape),
        contentAlignment = Alignment.Center,
      ) {
        Box(
          Modifier
            .size(8.dp)
            .clip(CircleShape)
            .background(
              if (thumbTint != null) {
                Brush.verticalGradient(listOf(dot, dot))
              } else {
                Brush.verticalGradient(listOf(dot, lerp(dot, Color.Black, 0.12f)))
              },
            ),
        )
      }
    }
  }
}

/** The value over the thumb: a 28 tall chip (at least 32 wide, 8 in), its arrow a bordered square turned under it, centred in [modifier]'s width. */
@Composable
private fun SliderBubble(text: String, lifted: Boolean, modifier: Modifier) {
  Box(modifier, contentAlignment = Alignment.TopCenter) {
    Box(contentAlignment = Alignment.BottomCenter) {
      Box(
        Modifier
          .height(28.dp)
          .widthIn(min = 32.dp)
          .shadow(if (lifted) 3.dp else 1.dp, RoundedCornerShape(8.dp))
          .clip(RoundedCornerShape(8.dp))
          .background(Colors.card)
          .border(1.dp, Colors.input, RoundedCornerShape(8.dp))
          .padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
      ) {
        BasicText(text, style = rampStyle(Font.caption1Medium, Colors.foreground), maxLines = 1, overflow = TextOverflow.Clip)
      }
      Box(
        Modifier
          .offset(y = 4.5.dp)
          .size(8.dp)
          .rotate(45f)
          .background(Colors.card),
      )
    }
  }
}
