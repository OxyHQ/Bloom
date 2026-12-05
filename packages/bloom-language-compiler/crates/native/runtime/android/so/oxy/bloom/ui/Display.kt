// The display nodes the language draws in the page's own colours: `Skeleton`, `SkeletonGroup`,
// `Badge`, `Chip` and `EmptyState` (Bloom's `Skeleton`, `Badge`, `Chip` and `EmptyState`), then the
// bars and lines of a profile or an explore row: `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow`.
package so.oxy.bloom.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.State
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import so.oxy.bloom.std.Binding

// ---- Skeleton ------------------------------------------------------------------------------------

/** The shimmer a `SkeletonGroup` shares with its shapes: one opacity, so they pulse together. */
private val LocalShimmer = staticCompositionLocalOf<State<Float>?> { null }

private const val SHIMMER_DURATION = 1500
private const val SHIMMER_MIN = 0.4f

@Composable
private fun rememberShimmer(): State<Float> =
  rememberInfiniteTransition(label = "skeleton").animateFloat(
    initialValue = 1f,
    targetValue = SHIMMER_MIN,
    animationSpec = infiniteRepeatable(tween(SHIMMER_DURATION / 2, easing = LinearEasing), RepeatMode.Reverse),
    label = "skeleton-opacity",
  )

/**
 * `Skeleton("circle")`: a shape of what is loading, `text`, `circle`, `pill` or `box`, sized by its
 * frame (a `text` line by its font's line: `.font(…)` names the font, `.leading(…)` the line's own height).
 * Decorative: a `SkeletonGroup` announces what loads.
 */
@Composable
fun Skeleton(
  shape: String,
  font: androidx.compose.ui.text.TextStyle? = null,
  leading: androidx.compose.ui.unit.TextUnit = androidx.compose.ui.unit.TextUnit.Unspecified,
  modifier: Modifier = Modifier,
) {
  val opacity = (LocalShimmer.current ?: rememberShimmer()).value
  val form = when (shape) {
    "circle" -> CircleShape
    "pill" -> RoundedCornerShape(percent = 50)
    "text" -> RoundedCornerShape(4.dp)
    else -> RoundedCornerShape(8.dp)
  }
  val unspecified = androidx.compose.ui.unit.TextUnit.Unspecified
  val lineHeight = when {
    leading != unspecified -> leading.value
    font?.lineHeight?.let { it != unspecified } == true -> font.lineHeight.value
    // A font that names no line of its own sets one as Text does, a fifth over its size.
    font?.fontSize?.let { it != unspecified } == true -> font.fontSize.value * 1.2f
    else -> Font.body.lineHeight.value
  }
  val line = if (shape == "text") Modifier.height(lineHeight.dp) else Modifier
  Box(modifier.then(line).alpha(opacity).clip(form).background(Colors.mutedFill).clearAndSetSemantics { })
}

/** `SkeletonGroup { … }`: the shapes of what is loading, announced once as `label`, pulsing together. */
@Composable
fun SkeletonGroup(label: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val shimmer = rememberShimmer()
  CompositionLocalProvider(LocalShimmer provides shimmer) {
    Column(modifier.semantics(mergeDescendants = true) { contentDescription = label ?: "Loading" }) { content() }
  }
}

// ---- Tones ---------------------------------------------------------------------------------------

/** The ink on a solid [Tone] fill. */
@Composable
private fun Tone.on(): Color = when (this) {
  Tone.neutral -> Colors.background
  Tone.accent, Tone.vivid, Tone.primary -> Colors.onPrimary
  Tone.support, Tone.secondary -> Colors.onSecondary
  Tone.action, Tone.tertiary -> Colors.onTertiary
  Tone.danger, Tone.error -> Colors.onError
  Tone.success, Tone.warning, Tone.info -> Colors.white
}

/** A [Tone]'s own ink on the page: its text colour where the theme has one. */
@Composable
private fun Tone.text(): Color = when (this) {
  Tone.danger, Tone.error -> Colors.errorText
  Tone.success -> Colors.successText
  Tone.warning -> Colors.warningText
  Tone.info -> Colors.infoText
  Tone.accent, Tone.vivid, Tone.primary -> Colors.primaryText
  else -> color
}

// ---- Badge ---------------------------------------------------------------------------------------

enum class BadgeStyle { solid, subtle, outlined, onMedia }

enum class BadgeSize(val height: Dp, val font: Int, val padding: Dp) {
  xs(14.dp, 10, 4.dp),
  sm(16.dp, 11, 5.dp),
  md(20.dp, 12, 6.dp),
  lg(24.dp, 14, 8.dp),
  labelSmall(20.dp, 12, 8.dp),
  labelMedium(24.dp, 14, 10.dp),
}

/**
 * `Badge("3")`, `Badge(count).max(99)`, `Badge().dot()`: a count or a label, a dot with none. A count
 * above [max] reads `{max}+`. [icon] is a glyph before the label.
 */
@Composable
fun Badge(
  content: Any? = null,
  style: BadgeStyle = BadgeStyle.solid,
  tint: Tone = Tone.accent,
  size: BadgeSize = BadgeSize.md,
  icon: IconData? = null,
  dot: Boolean = false,
  max: Long? = null,
  modifier: Modifier = Modifier,
) {
  val (fill, ink, border) = when (style) {
    BadgeStyle.solid -> Triple(tint.color, tint.on(), Color.Transparent)
    BadgeStyle.subtle -> Triple(tint.color.copy(alpha = 0.16f), tint.text(), Color.Transparent)
    BadgeStyle.outlined -> Triple(Color.Transparent, tint.text(), tint.color)
    BadgeStyle.onMedia -> Triple(Colors.black.copy(alpha = 0.55f), Colors.white, Color.Transparent)
  }
  val text = when (content) {
    null -> null
    is Number -> if (max != null && content.toLong() > max) "$max+" else content.toString()
    else -> content.toString()
  }
  if (dot || (text == null && icon == null)) {
    val edge = size.height / 2
    Box(modifier.size(edge).clip(CircleShape).background(fill).border(1.dp, border, CircleShape))
    return
  }
  val shape = RoundedCornerShape(percent = 50)
  Row(
    modifier
      .heightIn(min = size.height)
      .widthIn(min = size.height)
      .clip(shape)
      .background(fill)
      .border(1.dp, border, shape)
      .padding(horizontal = size.padding),
    horizontalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) Icon(icon, IconSize.xs, ink)
    if (text != null) {
      Text(
        text,
        font = androidx.compose.ui.text.TextStyle(fontSize = size.font.sp, lineHeight = (size.font + 4).sp),
        weight = FontWeight.SemiBold,
        foreground = ink,
        lines = 1,
      )
    }
  }
}

// ---- Chip ----------------------------------------------------------------------------------------

enum class ChipStyle { solid, subtle, outline, plain, inverted }

enum class ChipSize(val height: Dp, val padding: Dp, val font: Int) {
  xs(24.dp, 8.dp, 11),
  sm(28.dp, 10.dp, 12),
  md(32.dp, 12.dp, 14),
  lg(36.dp, 14.dp, 14),
  xl(40.dp, 16.dp, 16),
  _2xl(48.dp, 20.dp, 16),
}

/**
 * `Chip(Text("Swift"))`, `Chip("Swift").toggle($on)`: a pill with a label and glyphs. [toggle] makes it
 * a filter chip (on or off through its binding), [selected] draws it chosen with its state elsewhere,
 * and [onClose] adds a remove button named [closeLabel].
 */
@Composable
fun Chip(
  label: String? = null,
  style: ChipStyle = ChipStyle.subtle,
  tint: Tone? = null,
  size: ChipSize = ChipSize.md,
  toggle: Binding<Boolean>? = null,
  selected: Boolean = false,
  onClose: (() -> Unit)? = null,
  closeLabel: String = "Remove",
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val chosen = toggle?.value ?: selected
  val shape = RoundedCornerShape(percent = 50)
  val accent = tint ?: Tone.accent
  val (fill, ink, border) = when {
    chosen -> Triple(accent.color, accent.on(), Color.Transparent)
    style == ChipStyle.solid -> Triple((tint ?: Tone.neutral).color, (tint ?: Tone.neutral).on(), Color.Transparent)
    style == ChipStyle.inverted -> Triple(Colors.foreground, Colors.background, Color.Transparent)
    style == ChipStyle.outline -> Triple(Color.Transparent, tint?.text() ?: Colors.foreground, tint?.color ?: Colors.border)
    style == ChipStyle.plain -> Triple(Color.Transparent, tint?.text() ?: Colors.foreground, Color.Transparent)
    else -> Triple(tint?.color?.copy(alpha = 0.16f) ?: Colors.mutedFill, tint?.text() ?: Colors.foreground, Color.Transparent)
  }
  val press = if (toggle != null) Modifier.clickable(role = Role.Checkbox) { toggle.set(!toggle.value) } else Modifier
  Row(
    modifier
      .heightIn(min = size.height)
      .clip(shape)
      .background(fill)
      .border(1.dp, border, shape)
      .then(press)
      .semantics { if (toggle != null || selected) this.selected = chosen }
      .padding(horizontal = size.padding),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CompositionLocalProvider(LocalForeground provides ink, LocalLabelType provides (androidx.compose.ui.text.TextStyle(fontSize = size.font.sp, lineHeight = (size.font + 6).sp) to FontWeight.Medium)) {
      if (label != null) Text(label, foreground = ink, lines = 1)
      content?.invoke()
    }
    if (onClose != null) {
      Box(
        Modifier.size(20.dp).clip(CircleShape).clickable(role = Role.Button) { onClose() }.semantics { contentDescription = closeLabel },
        contentAlignment = Alignment.Center,
      ) {
        Icon(Icons.close, IconSize.xs, ink)
      }
    }
  }
}

// ---- EmptyState ----------------------------------------------------------------------------------

enum class EmptyStateStyle { comfortable, compact }

enum class EmptyStateMedia { glyph, circle }

/**
 * `EmptyState("No messages").icon(.chat3).description("Say hello").action(Button("New"))`: a titled
 * explanation with a glyph, its content between the explanation and the actions. [illustration] is a
 * view above the title in place of the icon, [caption] a view under the actions.
 */
@Composable
fun EmptyState(
  title: String? = null,
  icon: IconData? = null,
  description: String? = null,
  style: EmptyStateStyle = EmptyStateStyle.comfortable,
  media: EmptyStateMedia = EmptyStateMedia.glyph,
  action: (@Composable () -> Unit)? = null,
  secondaryAction: (@Composable () -> Unit)? = null,
  illustration: (@Composable () -> Unit)? = null,
  caption: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val compact = style == EmptyStateStyle.compact
  Column(
    modifier.fillMaxWidth().padding(horizontal = if (compact) 16.dp else 24.dp, vertical = if (compact) 16.dp else 32.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 12.dp, Alignment.CenterVertically),
  ) {
    if (illustration != null) {
      illustration()
    } else if (icon != null) {
      if (media == EmptyStateMedia.circle) {
        Box(
          Modifier.size(if (compact) 48.dp else 64.dp).clip(CircleShape).background(Colors.mutedFill),
          contentAlignment = Alignment.Center,
        ) {
          Icon(icon, if (compact) IconSize.md else IconSize.lg, Colors.muted)
        }
      } else {
        Icon(icon, if (compact) IconSize.lg else IconSize.xl, Colors.muted)
      }
    }
    if (title != null) {
      Text(
        title,
        font = if (compact) Font.headline else Font.title3,
        weight = FontWeight.SemiBold,
        textAlign = TextAlignment.center,
      )
    }
    if (description != null) {
      Text(
        description,
        font = Font.body,
        foreground = Colors.muted,
        textAlign = TextAlignment.center,
        modifier = Modifier.widthIn(max = 360.dp),
      )
    }
    content?.invoke()
    if (action != null || secondaryAction != null) {
      Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        action?.invoke()
        secondaryAction?.invoke()
      }
    }
    caption?.invoke()
  }
}

// ---- StatBar ---------------------------------------------------------------------------------------

/** The share of [max] that [value] fills, 0 to 1: a non-finite value or a non-positive max is empty. */
internal fun meterFraction(value: Double, max: Double): Float {
  if (!value.isFinite() || !max.isFinite() || max <= 0.0) return 0f
  return (value.coerceIn(0.0, max) / max).toFloat()
}

/** The bar itself, Bloom's `Meter`: a capsule [track] with the [fill] over its leading [fraction]. */
@Composable
private fun Meter(fraction: Float, thickness: Dp, fill: Color, track: Color, label: String, valueText: String) {
  Box(
    Modifier
      .fillMaxWidth()
      .height(thickness)
      .clip(RoundedCornerShape(thickness / 2))
      .background(track)
      .semantics {
        contentDescription = label
        progressBarRangeInfo = androidx.compose.ui.semantics.ProgressBarRangeInfo(fraction, 0f..1f)
        stateDescription = valueText
      },
  ) {
    Box(Modifier.fillMaxHeight().fillMaxWidth(fraction).background(fill))
  }
}

private fun percentText(fraction: Float): String = "${Math.round(fraction * 100)}%"

private val StatLabelFont = androidx.compose.ui.text.TextStyle(fontSize = 13.sp, lineHeight = 15.6.sp)
private val StatFooterFont = androidx.compose.ui.text.TextStyle(fontSize = 12.sp, lineHeight = 14.4.sp)
private val StatPercentFont = androidx.compose.ui.text.TextStyle(fontSize = 14.sp, lineHeight = 16.8.sp)

@Composable
private fun StatFooter(start: String, end: String) {
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(start, font = StatFooterFont, foreground = Colors.textTertiary, lines = 1, monospacedDigit = true, modifier = Modifier.weight(1f, fill = false))
    Spacer(Modifier.weight(1f))
    Text(end, font = StatFooterFont, foreground = Colors.textTertiary, lines = 1, monospacedDigit = true, modifier = Modifier.weight(1f, fill = false))
  }
}

/**
 * `StatBar("Storage", used, 100.0)`: a labelled bar, [label] over a capsule filled [value] of [max]
 * (the accent over a neutral rail by default: [tint] and [trackTint]), [thickness] high. [trailing] sits
 * at the end of the label row (a trophy), [minLabel] and [maxLabel] under the ends of the range.
 */
@Composable
fun StatBar(
  label: String,
  value: Double,
  max: Double,
  tint: Color? = null,
  trackTint: Color? = null,
  thickness: Dp = 6.dp,
  trailing: (@Composable () -> Unit)? = null,
  minLabel: String? = null,
  maxLabel: String? = null,
  modifier: Modifier = Modifier,
) {
  val fraction = meterFraction(value, max)
  Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
      Text(label, font = StatLabelFont, weight = FontWeight.Medium, foreground = Colors.muted, lines = 1, modifier = Modifier.weight(1f, fill = false))
      if (trailing != null) Box(Modifier.padding(start = 16.dp)) { trailing() }
    }
    Meter(fraction, thickness, tint ?: Colors.primary, trackTint ?: Colors.popover, label, percentText(fraction))
    if (minLabel != null || maxLabel != null) StatFooter(minLabel ?: "", maxLabel ?: "")
  }
}

/**
 * `SplitBar("Flow", 62.0, "In 620", "Out 380")`: a capsule split at [percent] (0 to 100): the leading side
 * [tint], the rest [trackTint], the whole percentage bold at the end of the label row, the two values under the ends.
 */
@Composable
fun SplitBar(
  label: String,
  percent: Double,
  leftValue: String,
  rightValue: String,
  tint: Color? = null,
  trackTint: Color? = null,
  thickness: Dp = 6.dp,
  modifier: Modifier = Modifier,
) {
  val fraction = meterFraction(percent, 100.0)
  Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      Text(label, font = StatLabelFont, weight = FontWeight.Medium, foreground = Colors.muted, lines = 1, modifier = Modifier.weight(1f, fill = false))
      Spacer(Modifier.weight(1f))
      Text(percentText(fraction), font = StatPercentFont, weight = FontWeight.Bold, foreground = Colors.foreground, lines = 1, monospacedDigit = true, tracking = -0.2 / 14)
    }
    Meter(fraction, thickness, tint ?: Colors.primary, trackTint ?: Colors.popover, label, percentText(fraction))
    StatFooter(leftValue, rightValue)
  }
}

// ---- Sparkline -------------------------------------------------------------------------------------

/** The colour a sparkline's line takes: status tones for a trend, the chart blue for plain data. */
enum class SparklineTone { accent, positive, negative, neutral }

/** `curved` (a monotone cubic through the points) or `sharp` (straight segments). */
enum class ChartShape { curved, sharp }

/** The sparkline's points in a [width] by [height] box, inset so the stroke is never clipped. */
internal fun sparklinePoints(data: List<Double>, width: Float, height: Float, inset: Float): List<androidx.compose.ui.geometry.Offset> {
  if (data.size < 2) return emptyList()
  val min = data.min()
  val span = data.max() - min
  val usableW = Math.max(0f, width - inset * 2)
  val usableH = Math.max(0f, height - inset * 2)
  return data.mapIndexed { i, v ->
    androidx.compose.ui.geometry.Offset(
      inset + usableW * i / (data.size - 1),
      // A flat series sits on the middle line rather than the floor.
      if (span == 0.0) height / 2 else (inset + usableH * (1 - (v - min) / span)).toFloat(),
    )
  }
}

/** The tangents of d3's `curveMonotoneX` (Fritsch-Carlson), at each point. */
private fun monotoneTangents(p: List<androidx.compose.ui.geometry.Offset>): FloatArray {
  val n = p.size
  fun sign(x: Float) = if (x < 0f) -1f else 1f
  val t = FloatArray(n)
  for (i in 1 until n - 1) {
    val h0 = p[i].x - p[i - 1].x
    val h1 = p[i + 1].x - p[i].x
    val s0 = (p[i].y - p[i - 1].y) / (if (h0 != 0f) h0 else 0f)
    val s1 = (p[i + 1].y - p[i].y) / (if (h1 != 0f) h1 else 0f)
    val q = (s0 * h1 + s1 * h0) / (h0 + h1)
    val v = (sign(s0) + sign(s1)) * minOf(Math.abs(s0), Math.abs(s1), 0.5f * Math.abs(q))
    t[i] = if (v.isNaN()) 0f else v
  }
  fun slope2(a: androidx.compose.ui.geometry.Offset, b: androidx.compose.ui.geometry.Offset, tangent: Float): Float {
    val h = b.x - a.x
    return if (h != 0f) ((3 * (b.y - a.y)) / h - tangent) / 2 else tangent
  }
  t[0] = slope2(p[0], p[1], t[1])
  t[n - 1] = slope2(p[n - 2], p[n - 1], t[n - 2])
  return t
}

/** The line through [p]: monotone cubic segments, or straight ones. */
internal fun sparklineLine(p: List<androidx.compose.ui.geometry.Offset>, curved: Boolean): androidx.compose.ui.graphics.Path {
  val path = androidx.compose.ui.graphics.Path()
  if (p.isEmpty()) return path
  path.moveTo(p[0].x, p[0].y)
  if (!curved || p.size == 2) {
    for (i in 1 until p.size) path.lineTo(p[i].x, p[i].y)
    return path
  }
  val t = monotoneTangents(p)
  for (i in 1 until p.size) {
    val a = p[i - 1]
    val b = p[i]
    val dx = (b.x - a.x) / 3
    path.cubicTo(a.x + dx, a.y + dx * t[i - 1], b.x - dx, b.y - dx * t[i], b.x, b.y)
  }
  return path
}

/**
 * `Sparkline(series, { width: 50, height: 24 })`: a tiny axis-less trend line scaled to its own minimum
 * and maximum, [width] by [height] (72 by 28 by default), with a soft fill under it when [filled].
 * Decorative unless [label] names it as an image.
 */
@Composable
fun Sparkline(
  data: List<Double>,
  width: Dp = 72.dp,
  height: Dp = 28.dp,
  tint: SparklineTone = SparklineTone.accent,
  shape: ChartShape = ChartShape.curved,
  filled: Boolean = true,
  label: String? = null,
  modifier: Modifier = Modifier,
) {
  val stroke = when (tint) {
    SparklineTone.positive -> Colors.successText
    SparklineTone.negative -> Colors.errorText
    SparklineTone.neutral -> Colors.textTertiary
    SparklineTone.accent -> BloomTheme.palette.chart6Active
  }
  val named = if (label != null) {
    Modifier.semantics { contentDescription = label; role = Role.Image }
  } else {
    Modifier.clearAndSetSemantics { }
  }
  androidx.compose.foundation.Canvas(modifier.size(width, height).then(named)) {
    val strokeWidth = 1.5.dp.toPx()
    val points = sparklinePoints(data, size.width, size.height, strokeWidth + 1.dp.toPx())
    if (points.size < 2) return@Canvas
    val line = sparklineLine(points, shape == ChartShape.curved)
    if (filled) {
      val area = androidx.compose.ui.graphics.Path().apply {
        addPath(line)
        lineTo(points.last().x, size.height)
        lineTo(points.first().x, size.height)
        close()
      }
      val top = points.minOf { it.y }
      drawPath(
        area,
        androidx.compose.ui.graphics.Brush.verticalGradient(
          listOf(stroke.copy(alpha = 0.24f), stroke.copy(alpha = 0f)),
          startY = top,
          endY = size.height,
        ),
      )
    }
    drawPath(
      line,
      stroke,
      style = androidx.compose.ui.graphics.drawscope.Stroke(
        width = strokeWidth,
        cap = androidx.compose.ui.graphics.StrokeCap.Round,
        join = androidx.compose.ui.graphics.StrokeJoin.Round,
      ),
    )
  }
}

// ---- CappedChipRow ---------------------------------------------------------------------------------

/** True when [widths], wrapped greedily, stay within [maxLines] (`wrap-layout.ts`'s `fitsWithinLines`). */
internal fun fitsWithinLines(widths: List<Int>, available: Int, gap: Int, maxLines: Int): Boolean {
  var lines = 1
  var cursor = 0
  for (width in widths) {
    if (cursor == 0) {
      cursor = width
    } else if (cursor + gap + width <= available) {
      cursor += gap + width
    } else {
      lines += 1
      if (lines > maxLines) return false
      cursor = width
    }
  }
  return true
}

/**
 * How many leading pills to show: all when they fit on [maxLines], else the most that fit with the
 * "+N" pill after them, so the expander never lands on a line it cannot have (`visibleChipCount`).
 */
internal fun visibleChipCount(widths: List<Int>, moreWidth: Int, available: Int, gap: Int, maxLines: Int): Int {
  if (fitsWithinLines(widths, available, gap, maxLines)) return widths.size
  for (count in widths.size - 1 downTo 0) {
    if (fitsWithinLines(widths.take(count) + moreWidth, available, gap, maxLines)) return count
  }
  return 0
}

/**
 * `CappedChipRow { Chip(…) … }`: a wrapping row of pills that holds to [lines] (two by default), a trailing
 * "+N" pill for what does not fit; pressing it shows the rest, for good. [spacing] is the gap between
 * pills across and down. Each pill is measured once, as the row wraps them (a pill is never wider
 * than the row); the ones past the fit are not placed, so they take no room, no touch and no reading.
 */
@Composable
fun CappedChipRow(
  lines: Long = 2,
  spacing: Dp = 8.dp,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val expanded = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
  androidx.compose.ui.layout.SubcomposeLayout(modifier) { constraints ->
    val gap = spacing.roundToPx()
    val available = constraints.maxWidth
    val loose = androidx.compose.ui.unit.Constraints(maxWidth = available)
    val items = subcompose("items", content).map { it.measure(loose) }
    val widths = items.map { it.width }
    fun more(hidden: Int) = subcompose("more$hidden") {
      Chip(
        label = "+$hidden",
        style = ChipStyle.subtle,
        size = ChipSize.md,
        modifier = Modifier
          .semantics { contentDescription = "Show $hidden more" }
          .clickable(role = Role.Button) { expanded.value = true },
      )
    }.map { it.measure(loose) }
    val widest = if (items.isEmpty()) emptyList() else more(items.size)
    val visible = if (expanded.value || items.isEmpty()) items.size else
      visibleChipCount(widths, widest.firstOrNull()?.width ?: 0, available, gap, lines.toInt())
    val hidden = items.size - visible
    val shown = items.take(visible) + (if (hidden > 0) more(hidden) else emptyList())
    // Greedy flex-wrap, each line centred on its tallest pill.
    val rows = mutableListOf<MutableList<androidx.compose.ui.layout.Placeable>>()
    var cursor = 0
    for (p in shown) {
      if (rows.isEmpty() || cursor + gap + p.width > available) {
        rows.add(mutableListOf(p))
        cursor = p.width
      } else {
        rows.last().add(p)
        cursor += gap + p.width
      }
    }
    val heights = rows.map { row -> row.maxOf { it.height } }
    val total = heights.sum() + gap * Math.max(0, rows.size - 1)
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth else rows.maxOfOrNull { row -> row.sumOf { it.width } + gap * (row.size - 1) } ?: 0
    layout(width, total.coerceIn(constraints.minHeight, constraints.maxHeight)) {
      var y = 0
      rows.forEachIndexed { index, row ->
        var x = 0
        for (p in row) {
          p.placeRelative(x, y + (heights[index] - p.height) / 2)
          x += p.width + gap
        }
        y += heights[index] + gap
      }
    }
  }
}
