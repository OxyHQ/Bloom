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
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.drawscope.clipRect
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

/**
 * A skeleton's entrance: 0 to 1 on [SkeletonMotion.appear] (the `fade` motion) as it first appears, read in its layer (its layout is whole
 * from its first frame, only its opacity moves); 1 at once with the system's animations off.
 */
@Composable @androidx.compose.ui.UiComposable
private fun rememberSkeletonEntrance(): State<Float> {
  val shown = androidx.compose.runtime.remember {
    androidx.compose.animation.core.Animatable(if (android.animation.ValueAnimator.areAnimatorsEnabled()) 0f else 1f)
  }
  androidx.compose.runtime.LaunchedEffect(Unit) { shown.animateTo(1f, SkeletonMotion.appear) }
  return shown.asState()
}

@Composable @androidx.compose.ui.UiComposable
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
 * Decorative: a `SkeletonGroup` announces what loads. It fades in as it first appears (`fade`, [rememberSkeletonEntrance]).
 */
@Composable @androidx.compose.ui.UiComposable
fun Skeleton(
  shape: String,
  font: androidx.compose.ui.text.TextStyle? = null,
  leading: androidx.compose.ui.unit.TextUnit = androidx.compose.ui.unit.TextUnit.Unspecified,
  modifier: Modifier = Modifier,
) {
  // The shimmer's opacity is read in the layer (draw), not here: it changes every frame, and a skeleton must not recompose for that.
  val shimmer = LocalShimmer.current ?: rememberShimmer()
  // In a group the group fades in as one; alone, the shape does.
  val entrance = if (LocalShimmer.current == null) rememberSkeletonEntrance() else null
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
  Box(
    modifier.then(line)
      .graphicsLayer { alpha = shimmer.value * (entrance?.value ?: 1f) }
      .clip(form)
      .background(Colors.mutedFill)
      .clearAndSetSemantics { },
  )
}

/** `SkeletonGroup { … }`: the shapes of what is loading, announced once as `label`, pulsing together and fading in as one. */
@Composable @androidx.compose.ui.UiComposable
fun SkeletonGroup(label: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val shimmer = rememberShimmer()
  val entrance = rememberSkeletonEntrance()
  CompositionLocalProvider(LocalShimmer provides shimmer) {
    Column(
      modifier.graphicsLayer { alpha = entrance.value }.semantics(mergeDescendants = true) { contentDescription = label ?: so.oxy.bloom.std.BloomWords.loading },
    ) { content() }
  }
}

// ---- Tones ---------------------------------------------------------------------------------------

/** The ink on a solid [Tone] fill. */
@Composable @androidx.compose.ui.UiComposable
internal fun Tone.on(): Color = when (this) {
  Tone.neutral -> Colors.background
  Tone.accent, Tone.vivid, Tone.primary -> Colors.onPrimary
  Tone.support, Tone.secondary -> Colors.onSecondary
  Tone.action, Tone.tertiary -> Colors.onTertiary
  Tone.danger, Tone.error -> Colors.onError
  Tone.success, Tone.warning, Tone.info -> Colors.white
}

/** A [Tone]'s own ink on the page: its text colour where the theme has one. */
@Composable @androidx.compose.ui.UiComposable
internal fun Tone.text(): Color = when (this) {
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

/** Where an attached badge sits on its view (`.badge(Badge(…).placement(.bottomRight))`): a corner, the top right by default. */
enum class BadgePlacement { topRight, topLeft, bottomRight, bottomLeft }

/** How far an attached badge's edges reach past its view's corner, as the kit's (`top: -4, right: -4`). */
private val BADGE_OUTSET = 4.dp

/** A badge's placement, read by the view it is attached to (`BloomBadged`) from the badge's own node. */
private class BadgePlacementData(val placement: BadgePlacement) : androidx.compose.ui.layout.ParentDataModifier {
  override fun androidx.compose.ui.unit.Density.modifyParentData(parentData: Any?): Any = this@BadgePlacementData
}

/**
 * `view.badge(Badge(…))`: the badge on a corner of the view, as the DOM's `.bl-badged` and SwiftUI's `bloomBadge` draw it: the view keeps
 * its size and its place, and the badge (at its own size) sits on the corner its `.placement` names (the top right by default), its edges
 * 4 past the view's, physical corners whatever the layout direction, as the kit's. It hangs past the view and takes no room; it is drawn
 * over the view and takes no press of its own beyond what it draws.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomBadged(modifier: Modifier = Modifier, badge: @Composable () -> Unit, content: @Composable () -> Unit) {
  androidx.compose.ui.layout.Layout(
    contents = listOf(content, badge),
    modifier = modifier,
  ) { (views, badges), constraints ->
    val drawn = views.map { it.measure(constraints) }
    val width = drawn.maxOfOrNull { it.width } ?: constraints.minWidth
    val height = drawn.maxOfOrNull { it.height } ?: constraints.minHeight
    val outset = BADGE_OUTSET.roundToPx()
    val marks = badges.map { (it.parentData as? BadgePlacementData)?.placement to it.measure(androidx.compose.ui.unit.Constraints()) }
    layout(width, height) {
      drawn.forEach { it.place(0, 0) }
      for ((placement, mark) in marks) {
        val right = width - mark.width + outset
        val bottom = height - mark.height + outset
        when (placement ?: BadgePlacement.topRight) {
          BadgePlacement.topRight -> mark.place(right, -outset)
          BadgePlacement.topLeft -> mark.place(-outset, -outset)
          BadgePlacement.bottomRight -> mark.place(right, bottom)
          BadgePlacement.bottomLeft -> mark.place(-outset, bottom)
        }
      }
    }
  }
}

/**
 * `Badge("3")`, `Badge(count).max(99)`, `Badge().dot()`: a count or a label, a dot with none. A count
 * above [max] reads `{max}+`. [icon] is a glyph before the label. [placement] is where it sits when it is attached to a view
 * (`.badge(…)`, `BloomBadged`); alone it changes nothing.
 */
@Composable @androidx.compose.ui.UiComposable
fun Badge(
  content: Any? = null,
  style: BadgeStyle = BadgeStyle.solid,
  tint: Tone = Tone.accent,
  size: BadgeSize = BadgeSize.md,
  icon: IconData? = null,
  dot: Boolean = false,
  max: Long? = null,
  placement: BadgePlacement? = null,
  modifier: Modifier = Modifier,
) {
  @Suppress("NAME_SHADOWING")
  val modifier = if (placement != null) Modifier.then(BadgePlacementData(placement)).then(modifier) else modifier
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

/**
 * A chip's rung, the kit's names (ADR 0015): `sm` the small chip, the Button's `xs` (24 tall, 12 on a 16 line) with its label at medium
 * (`caption-1-medium`); `xs`, `md` to `xl` a compact Button; `_2xl` a regular one.
 */
enum class ChipSize(val button: ButtonSize) { xs(ButtonSize.compact), sm(ButtonSize.xs), md(ButtonSize.compact), lg(ButtonSize.compact), xl(ButtonSize.compact), _2xl(ButtonSize.regular) }

/**
 * `Chip(Text("Swift"))`, `Chip("Swift").toggle($on)`: Bloom's Button as a chip (ADR 0015), a compact pill, `subtle` unless it says;
 * chosen ([selected], or on through [toggle]) it is the solid pill of its tint. [onClose] adds a second Button, a compact circle named
 * [closeLabel]. [onPress] and [onLongPress] are its Button's: the Button takes every tap on the pill, so a press on the row around it
 * never ran (a profile's link pills opened nothing). The chip draws nothing of its own: its sizes, palettes and states are the Button's
 * (`inverted` is an outlined one).
 */
@Composable @androidx.compose.ui.UiComposable
fun Chip(
  label: String? = null,
  style: ChipStyle = ChipStyle.subtle,
  tint: Tone? = null,
  size: ChipSize = ChipSize.md,
  toggle: Binding<Boolean>? = null,
  selected: Boolean = false,
  onClose: (() -> Unit)? = null,
  closeLabel: String = so.oxy.bloom.std.BloomWords.remove,
  onPress: (() -> Unit)? = null,
  onLongPress: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val chosen = toggle?.value ?: selected
  val buttonStyle = when {
    chosen -> ButtonStyle.solid
    style == ChipStyle.solid -> ButtonStyle.solid
    style == ChipStyle.outline || style == ChipStyle.inverted -> ButtonStyle.outline
    style == ChipStyle.plain -> ButtonStyle.plain
    else -> ButtonStyle.subtle
  }
  Row(modifier, horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
    Button(
      content = {
        ButtonRow {
          if (label != null) Text(label, lines = 1)
          content?.invoke()
        }
      },
      onPress = if (toggle == null) onPress else {
        {
          toggle.set(!toggle.value)
          if (onPress != null) onPress()
        }
      },
      onLongPress = onLongPress,
      size = size.button,
      style = buttonStyle,
      tint = tint ?: Tone.primary,
      pressed = if (toggle != null || selected) chosen else null,
      shape = ButtonShape.pill,
      weight = if (size == ChipSize.sm) androidx.compose.ui.text.font.FontWeight.Medium else null,
    )
    if (onClose != null) {
      Button(
        content = { Icon(Icons.close, IconSize.sm) },
        onPress = onClose,
        size = ButtonSize.compact,
        style = ButtonStyle.plain,
        label = closeLabel,
        iconOnly = true,
        shape = ButtonShape.circle,
      )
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
@Composable @androidx.compose.ui.UiComposable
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

/** The bar itself, Bloom's `Meter`: a capsule [track] with the [fill] over its leading [fraction] (a weight, no measuring). */
@Composable @androidx.compose.ui.UiComposable
private fun MeterTrack(
  fraction: Float,
  thickness: Dp,
  fill: Color,
  track: Color,
  label: String,
  valueText: String,
  decorative: Boolean = false,
  modifier: Modifier = Modifier,
  corner: Dp? = null,
  segments: List<Double>? = null,
  segmentTints: List<ColorRole?>? = null,
  total: Double = 1.0,
) {
  // The track's and the fill's corner (`.barCorner`): half the thickness, a capsule, by default; the fill rounds its end as the DOM's.
  val radius = RoundedCornerShape(corner ?: (thickness / 2))
  val shape = modifier
    .fillMaxWidth()
    .height(thickness)
    .clip(radius)
    .background(track)
  Row(
    if (decorative) {
      shape.clearAndSetSemantics {}
    } else {
      shape.semantics {
        if (label.isNotEmpty()) contentDescription = label
        progressBarRangeInfo = androidx.compose.ui.semantics.ProgressBarRangeInfo(fraction, 0f..1f)
        stateDescription = valueText
      }
    },
  ) {
    if (segments != null) {
      // `.segments(values, tints)`: the fill as shares of [total], one after another from the leading end, each square in its tint (the
      // fill's without one), as wide as its share of the track; the track's corner (it clips) rounds the bar's ends, and what is left of
      // the track is its own.
      val shares = meterShares(segments, total)
      val colors = shares.indices.map { segmentTints?.getOrNull(it)?.color ?: fill }
      androidx.compose.ui.layout.Layout(
        content = { shares.forEachIndexed { i, share -> if (share > 0f) Box(Modifier.background(colors[i])) } },
        modifier = Modifier.fillMaxWidth().fillMaxHeight(),
      ) { measurables, constraints ->
        val width = constraints.fillWidth()
        val height = constraints.fillHeight()
        val drawn = shares.filter { it > 0f }
        var x = 0
        var reached = 0f
        val placed = measurables.mapIndexed { i, m ->
          reached += drawn[i]
          val end = Math.round(reached * width).coerceAtMost(width)
          val p = m.measure(androidx.compose.ui.unit.Constraints.fixed(maxOf(0, end - x), height))
          val at = x
          x = end
          at to p
        }
        layout(width, height) { placed.forEach { (at, p) -> p.placeRelative(at, 0) } }
      }
      return@Row
    }
    if (fraction > 0f) Box(Modifier.weight(fraction).fillMaxHeight().clip(radius).background(fill))
    if (fraction < 1f) Spacer(Modifier.weight(1f - fraction))
  }
}

/** Each of [values]' share of [total], one after another: none runs past the track's end, and an empty or negative one is none. */
internal fun meterShares(values: List<Double>, total: Double): List<Float> {
  if (!total.isFinite() || total <= 0.0) return values.map { 0f }
  var reached = 0.0
  return values.map { value ->
    val start = minOf(total, reached)
    reached += if (value.isFinite()) maxOf(0.0, value) else 0.0
    ((minOf(total, reached) - start) / total).toFloat()
  }
}

/**
 * A bar a finger moves (`.onScrub { value in … }`, Clips' progress, TikTok's), the DOM's `bl-meter-scrub`: a touch on it (or near it, in
 * Compose's minimum touch target) grows it two and a half times in its layer (nothing around it moves) and shows its knob, a drag
 * moves the value under the finger, and on release [onScrub] is given the value where it came to rest. A slider to the semantics.
 */
@Composable @androidx.compose.ui.UiComposable
private fun ScrubbableMeter(
  value: Double,
  total: Double,
  fill: Color,
  track: Color,
  thickness: Dp,
  onScrub: (Double) -> Unit,
  modifier: Modifier,
) {
  var preview by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<Double?>(null) }
  val scrub by androidx.compose.runtime.rememberUpdatedState(onScrub)
  val grow by androidx.compose.animation.core.animateFloatAsState(if (preview != null) 2.5f else 1f, label = "scrub")
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  val fraction = meterFraction(preview ?: value, total)
  fun at(x: Float, width: Int): Double {
    val f = if (width > 0) (x / width).coerceIn(0f, 1f) else 0f
    return (if (rtl) 1f - f else f) * total
  }
  Box(
    modifier
      .fillMaxWidth()
      .height(thickness)
      .semantics {
        progressBarRangeInfo = androidx.compose.ui.semantics.ProgressBarRangeInfo(fraction, 0f..1f)
        setProgress { target ->
          scrub((target.toDouble() * total).coerceIn(0.0, total))
          true
        }
      }
      .pointerInput(total) {
        if (total <= 0.0) return@pointerInput
        awaitEachGesture {
          val down = awaitFirstDown()
          down.consume()
          preview = at(down.position.x, size.width)
          while (true) {
            val event = awaitPointerEvent()
            val change = event.changes.firstOrNull { it.id == down.id } ?: break
            if (!change.pressed) break
            change.consume()
            preview = at(change.position.x, size.width)
          }
          preview?.let { scrub(it) }
          preview = null
        }
      },
  ) {
    Box(
      Modifier.fillMaxSize().graphicsLayer {
        scaleY = grow
        transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.5f, 1f)
      }.clip(RoundedCornerShape(thickness / 2)).background(track),
    ) {
      Box(Modifier.fillMaxHeight().fillMaxWidth(fraction.coerceIn(0f, 1f)).align(if (rtl) Alignment.CenterEnd else Alignment.CenterStart).background(fill))
    }
    if (preview != null) {
      // The knob at the value, round, over the grown bar's middle.
      androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
        val x = maxWidth * (if (rtl) 1f - fraction else fraction) - 6.dp
        Box(
          Modifier
            .offset(x = x, y = -(thickness * (grow - 1f) / 2f) + thickness / 2 - 6.dp)
            .size(12.dp)
            .background(fill, androidx.compose.foundation.shape.CircleShape),
        )
      }
    }
  }
}

/**
 * `Meter(value, total)`, `ProgressBar(value, total)`: the bar alone, [value] of [total] (1 by default), as wide as its room: the accent
 * over a neutral rail by default ([tint], [trackTint]), [thickness] high. [valueText] is what a screen reader says (the share by default);
 * [decorative] takes the bar out of the semantics, for one inside a control that names itself (a video's progress). [barCorner] is the
 * track's and the fill's corner (`.barCorner`), half the thickness by default.
 */
@Composable @androidx.compose.ui.UiComposable
fun Meter(
  value: Double,
  total: Double = 1.0,
  tint: Color? = null,
  trackTint: Color? = null,
  thickness: Dp = 6.dp,
  valueText: String? = null,
  decorative: Boolean = false,
  barCorner: Dp? = null,
  modifier: Modifier = Modifier,
  onScrub: ((Double) -> Unit)? = null,
  segments: List<Double>? = null,
  segmentTints: List<ColorRole?>? = null,
) {
  if (onScrub != null) {
    ScrubbableMeter(value, total, tint ?: Colors.primary, trackTint ?: Colors.popover, thickness, onScrub, modifier)
    return
  }
  val fraction = meterFraction(value, total)
  MeterTrack(
    fraction,
    thickness,
    tint ?: Colors.primary,
    trackTint ?: Colors.popover,
    "",
    valueText ?: "${Math.round(fraction * 100)}%",
    decorative,
    modifier,
    barCorner,
    segments,
    segmentTints,
    total,
  )
}

/**
 * `ProgressBar(value, total)`: [Meter] as a progress bar (how far a task, or a video, has got).
 *
 * With [timer] (`.timer(ms)`) it fills from empty to full over that many milliseconds at an even pace (its value is not read): a
 * scale of the fill drawn in its layer, so nothing recomposes while it runs. [paused] holds it where it is, and [onComplete] runs once
 * it is full. A length of 0 or less keeps it empty, waiting (a video whose length is not known yet). A new bar starts from empty.
 */
@Composable @androidx.compose.ui.UiComposable
fun ProgressBar(
  value: Double,
  total: Double = 1.0,
  tint: Color? = null,
  trackTint: Color? = null,
  thickness: Dp = 6.dp,
  valueText: String? = null,
  decorative: Boolean = false,
  timer: Double? = null,
  paused: Boolean = false,
  onComplete: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  onScrub: ((Double) -> Unit)? = null,
  segments: List<Double>? = null,
  segmentTints: List<ColorRole?>? = null,
) {
  if (timer == null) {
    Meter(
      value, total, tint, trackTint, thickness, valueText, decorative, modifier = modifier, onScrub = onScrub,
      segments = segments, segmentTints = segmentTints,
    )
    return
  }
  val fill = androidx.compose.runtime.remember { androidx.compose.animation.core.Animatable(0f) }
  val done = androidx.compose.runtime.rememberUpdatedState(onComplete)
  androidx.compose.runtime.LaunchedEffect(timer, paused) {
    if (paused || timer <= 0.0) return@LaunchedEffect
    val left = ((1f - fill.value) * timer).toInt().coerceAtLeast(0)
    fill.animateTo(1f, tween(left, easing = LinearEasing))
    done.value?.invoke()
  }
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  val shape = RoundedCornerShape(thickness / 2)
  Box(
    modifier.fillMaxWidth().height(thickness).clip(shape).background(trackTint ?: Colors.popover).then(
      if (decorative) Modifier.clearAndSetSemantics {} else Modifier.semantics { progressBarRangeInfo = androidx.compose.ui.semantics.ProgressBarRangeInfo(fill.value, 0f..1f) },
    ),
  ) {
    Box(
      Modifier.fillMaxWidth().fillMaxHeight().graphicsLayer {
        scaleX = fill.value
        transformOrigin = androidx.compose.ui.graphics.TransformOrigin(if (rtl) 1f else 0f, 0.5f)
      }.background(tint ?: Colors.primary),
    )
  }
}

/**
 * `MeterRing(value, total)`, `ProgressRing(value, total)`: the share as an arc of a circle, the DOM's `bl-meter-ring`: [size] across
 * (56 by default), [thickness] its stroke (5), the accent's arc from the top, clockwise, round capped, over the neutral ring ([tint],
 * [trackTint]), on [backdrop] when it has one. A progress bar to the semantics, read as a share unless [valueText] says it otherwise;
 * [decorative] takes it out of them.
 */
@Composable @androidx.compose.ui.UiComposable
fun MeterRing(
  value: Double,
  total: Double = 1.0,
  tint: Color? = null,
  trackTint: Color? = null,
  backdrop: Color? = null,
  size: Dp = 56.dp,
  thickness: Dp = 5.dp,
  valueText: String? = null,
  decorative: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val fraction = meterFraction(value, total)
  val fill = tint ?: Colors.primary
  val rail = trackTint ?: Colors.popover
  val ring = modifier
    .size(size)
    .then(if (backdrop != null) Modifier.background(backdrop, CircleShape) else Modifier)
    .then(
      if (decorative) {
        Modifier.clearAndSetSemantics {}
      } else {
        Modifier.semantics {
          progressBarRangeInfo = androidx.compose.ui.semantics.ProgressBarRangeInfo(fraction, 0f..1f)
          stateDescription = valueText ?: "${Math.round(fraction * 100)}%"
        }
      },
    )
    .drawWithCache {
      val stroke = thickness.toPx()
      val diameter = (this.size.minDimension - stroke).coerceAtLeast(0f)
      val topLeft = androidx.compose.ui.geometry.Offset((this.size.width - diameter) / 2f, (this.size.height - diameter) / 2f)
      val arcSize = androidx.compose.ui.geometry.Size(diameter, diameter)
      val style = androidx.compose.ui.graphics.drawscope.Stroke(width = stroke, cap = androidx.compose.ui.graphics.StrokeCap.Round)
      onDrawBehind {
        drawArc(rail, 0f, 360f, false, topLeft, arcSize, style = style)
        if (fraction > 0f) drawArc(fill, -90f, 360f * fraction, false, topLeft, arcSize, style = style)
      }
    }
  Box(ring)
}

/** `ProgressRing(value, total)`: [MeterRing] as a task's progress. */
@Composable @androidx.compose.ui.UiComposable
fun ProgressRing(
  value: Double,
  total: Double = 1.0,
  tint: Color? = null,
  trackTint: Color? = null,
  backdrop: Color? = null,
  size: Dp = 56.dp,
  thickness: Dp = 5.dp,
  valueText: String? = null,
  decorative: Boolean = false,
  modifier: Modifier = Modifier,
) = MeterRing(value, total, tint, trackTint, backdrop, size, thickness, valueText, decorative, modifier)

/**
 * The outline [ProgressOutline] strokes in a box of [size]: a rounded rectangle [inset] in from its edges, its corners [radius] round
 * (kept inside a box too small for them), from the top centre clockwise. The DOM's `progressOutlinePath`.
 */
internal fun progressOutlinePath(size: androidx.compose.ui.geometry.Size, inset: Float, radius: Float): androidx.compose.ui.graphics.Path {
  val x0 = inset
  val y0 = inset
  val x1 = maxOf(x0, size.width - inset)
  val y1 = maxOf(y0, size.height - inset)
  val r = radius.coerceAtMost((x1 - x0) / 2f).coerceAtMost((y1 - y0) / 2f).coerceAtLeast(0f)
  val corner = { left: Float, top: Float -> androidx.compose.ui.geometry.Rect(left, top, left + 2 * r, top + 2 * r) }
  return androidx.compose.ui.graphics.Path().apply {
    moveTo(size.width / 2f, y0)
    lineTo(x1 - r, y0)
    arcTo(corner(x1 - 2 * r, y0), -90f, 90f, false)
    lineTo(x1, y1 - r)
    arcTo(corner(x1 - 2 * r, y1 - 2 * r), 0f, 90f, false)
    lineTo(x0 + r, y1)
    arcTo(corner(x0, y1 - 2 * r), 90f, 90f, false)
    lineTo(x0, y0 + r)
    arcTo(corner(x0, y0), 180f, 90f, false)
    close()
  }
}

/**
 * `ProgressOutline(value, total)`: a task's progress as a stroke round the outline of the box it covers (the kit's drop zone's upload
 * outline), drawn over the box with `.overlay(ProgressOutline(progress, 100))`; the DOM's `bl-progress-outline`. As big as its room: the
 * line runs [thickness] wide (2) inside its edges, its corners [cornerRadius] round (16, the box's; the line's own is that less half its
 * width), from the top centre clockwise, round capped, in [tint] (the primary); at the whole total it closes. Its growth eases over
 * 200 ms, linear. Decorative: the box it outlines says the value in words.
 */
@Composable @androidx.compose.ui.UiComposable
fun ProgressOutline(
  value: Double,
  total: Double = 1.0,
  tint: Color? = null,
  thickness: Dp = 2.dp,
  cornerRadius: Dp = 16.dp,
  modifier: Modifier = Modifier,
) {
  val fraction by androidx.compose.animation.core.animateFloatAsState(
    meterFraction(value, total),
    tween(200, easing = LinearEasing),
    label = "progress-outline",
  )
  val fill = tint ?: Colors.primary
  Box(
    modifier
      .fillMaxSize()
      .clearAndSetSemantics {}
      .drawWithCache {
        val stroke = thickness.toPx()
        val outline = progressOutlinePath(size, stroke / 2f, cornerRadius.toPx() - stroke / 2f)
        val measure = androidx.compose.ui.graphics.PathMeasure().apply { setPath(outline, false) }
        val style = androidx.compose.ui.graphics.drawscope.Stroke(width = stroke, cap = androidx.compose.ui.graphics.StrokeCap.Round)
        val drawn = androidx.compose.ui.graphics.Path()
        onDrawBehind {
          if (fraction <= 0f) return@onDrawBehind
          if (fraction >= 1f) {
            drawPath(outline, fill, style = style)
          } else {
            drawn.reset()
            measure.getSegment(0f, measure.length * fraction, drawn, true)
            drawPath(drawn, fill, style = style)
          }
        }
      },
  )
}

private val StatLabelFont =androidx.compose.ui.text.TextStyle(fontSize = 13.sp, lineHeight = 15.6.sp)
private val StatFooterFont = androidx.compose.ui.text.TextStyle(fontSize = 12.sp, lineHeight = 14.4.sp)
private val StatPercentFont = androidx.compose.ui.text.TextStyle(fontSize = 14.sp, lineHeight = 16.8.sp)

/** The two values under a bar's ends: a weight each, the second aligned to the end. */
@Composable @androidx.compose.ui.UiComposable
private fun StatFooter(start: String, end: String) {
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Text(start, font = StatFooterFont, foreground = Colors.textTertiary, lines = 1, monospacedDigit = true, modifier = Modifier.weight(1f))
    Text(end, font = StatFooterFont, foreground = Colors.textTertiary, lines = 1, monospacedDigit = true, textAlign = TextAlignment.end, modifier = Modifier.weight(1f))
  }
}

/**
 * `StatBar("Storage", used, 100.0)`: a labelled bar, [label] over a capsule filled [value] of [max]
 * (the accent over a neutral rail by default: [tint] and [trackTint]), [thickness] high. [trailing] sits
 * at the end of the label row (a trophy), [minLabel] and [maxLabel] under the ends of the range.
 */
@Composable @androidx.compose.ui.UiComposable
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
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
      Text(label, font = StatLabelFont, weight = FontWeight.Medium, foreground = Colors.muted, lines = 1, modifier = Modifier.weight(1f))
      if (trailing != null) Box(Modifier.padding(start = 16.dp)) { trailing() }
    }
    MeterTrack(fraction, thickness, tint ?: Colors.primary, trackTint ?: Colors.popover, label, "${Math.round(fraction * 100)}%")
    if (minLabel != null || maxLabel != null) StatFooter(minLabel ?: "", maxLabel ?: "")
  }
}

/**
 * `SplitBar("Flow", 62.0, "In 620", "Out 380")`: a capsule split at [percent] (0 to 100): the leading side
 * [tint], the rest [trackTint], the whole percentage bold at the end of the label row, the two values under the ends.
 */
@Composable @androidx.compose.ui.UiComposable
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
  val text = "${Math.round(fraction * 100)}%"
  Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      Text(label, font = StatLabelFont, weight = FontWeight.Medium, foreground = Colors.muted, lines = 1, modifier = Modifier.weight(1f))
      Text(text, font = StatPercentFont, weight = FontWeight.Bold, foreground = Colors.foreground, lines = 1, monospacedDigit = true, tracking = -0.2 / 14)
    }
    MeterTrack(fraction, thickness, tint ?: Colors.primary, trackTint ?: Colors.popover, label, text)
    StatFooter(leftValue, rightValue)
  }
}

// ---- Sparkline -------------------------------------------------------------------------------------

/** The colour a sparkline's line takes: status tones for a trend, the chart blue for plain data. */
enum class SparklineTone { accent, positive, negative, neutral }

/** `curved` (a monotone cubic through the points) or `sharp` (straight segments). */
enum class ChartShape { curved, sharp }

/** The tangents of d3's `curveMonotoneX` (Fritsch-Carlson), at each point. */
internal fun monotoneTangents(p: List<androidx.compose.ui.geometry.Offset>): FloatArray {
  val n = p.size
  fun sign(x: Float) = if (x < 0f) -1f else 1f
  val t = FloatArray(n)
  for (i in 1 until n - 1) {
    val h0 = p[i].x - p[i - 1].x
    val h1 = p[i + 1].x - p[i].x
    val s0 = (p[i].y - p[i - 1].y) / h0
    val s1 = (p[i + 1].y - p[i].y) / h1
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

/** A sparkline's values as fractions of their own span (0 the lowest, 1 the highest; a flat series on the middle line). */
internal fun sparklineFractions(data: List<Double>): List<Double> {
  if (data.size < 2) return emptyList()
  val min = data.min()
  val span = data.max() - min
  return data.map { if (span == 0.0) 0.5 else (it - min) / span }
}

/**
 * `Sparkline(series, { width: 50, height: 24 })`: a tiny axis-less trend line scaled to its own minimum
 * and maximum, [width] by [height] (72 by 28 by default), with a soft fill under it when [filled].
 * [foreground] is the line's own colour (`.foreground(…)`, as on every view), over [tint]'s tone.
 * Decorative unless [label] names it as an image. It moves as a chart plot does (`PlotMotion.kt`): drawn in from its leading
 * edge the first time it has data, morphed from the line it shows when the data changes, neither with the system's animations
 * off; a frame only redraws, nothing recomposes. `.activeIndex($index)` makes it scrub (opt in, `plotScrub`): the point a
 * finger is drawn across (a haptic tick on each) or a mouse is over, the arrow keys when it is focused; none when it lifts.
 */
@Composable @androidx.compose.ui.UiComposable
fun Sparkline(
  data: List<Double>,
  width: Dp = 72.dp,
  height: Dp = 28.dp,
  tint: SparklineTone = SparklineTone.accent,
  shape: ChartShape = ChartShape.curved,
  filled: Boolean = true,
  foreground: Color? = null,
  label: String? = null,
  // `.activeIndex($index)`: the point a finger scrubs across, marked with a hairline and a dot; none when it lifts.
  activeIndex: Binding<Long?>? = null,
  modifier: Modifier = Modifier,
) {
  val stroke = foreground ?: sparklineToneColor(tint)
  val named = if (label != null) {
    Modifier.semantics {
      contentDescription = label
      if (activeIndex == null) role = Role.Image
    }
  } else if (activeIndex == null) {
    Modifier.clearAndSetSemantics { }
  } else {
    Modifier
  }
  val page = Colors.background
  val curved = shape == ChartShape.curved
  val fractions = sparklineFractions(data)
  val count = fractions.size
  val motion = rememberPlotMotion(if (count < 2) emptyList() else listOf(plotSeries(fractions)), curved)
  val active = activeIndex?.value?.toInt()
  val density = androidx.compose.ui.platform.LocalDensity.current
  val inset = with(density) { 1.5.dp.toPx() + 1.dp.toPx() }
  val scrub = if (activeIndex == null) {
    Modifier
  } else {
    // A Bloom `Int` is a Kotlin `Long`: the index the binding holds is one.
    Modifier.plotScrub(
      count = count,
      current = active,
      choose = { activeIndex.set(it?.toLong()) },
      pick = { p, size -> if (count < 2) null else chartNearestIndex(p.x, count, inset, size.width - inset) },
    )
  }
  Box(
    modifier.size(width, height).then(named).then(scrub).drawBehind {
      val now = motion.read()
      val shown = now.shown.firstOrNull() ?: return@drawBehind
      if (shown.size < 2) return@drawBehind
      val strokeWidth = 1.5.dp.toPx()
      val usableW = maxOf(0f, size.width - inset * 2)
      val usableH = maxOf(0f, size.height - inset * 2)
      val xAt = { f: Double -> (inset + usableW * f).toFloat() }
      val yAt = { f: Double -> (inset + usableH * (1 - f)).toFloat() }
      val points = List(shown.size) { i -> androidx.compose.ui.geometry.Offset(xAt(shown.xs[i]), yAt(shown.ys[i])) }
      val line = sparklineLine(points, curved)
      val outline = androidx.compose.ui.graphics.drawscope.Stroke(
        width = strokeWidth,
        cap = androidx.compose.ui.graphics.StrokeCap.Round,
        join = androidx.compose.ui.graphics.StrokeJoin.Round,
      )
      val body = {
        if (filled) {
          val area = androidx.compose.ui.graphics.Path().apply {
            addPath(line)
            lineTo(points.last().x, size.height)
            lineTo(points.first().x, size.height)
            close()
          }
          val fill = androidx.compose.ui.graphics.Brush.verticalGradient(
            listOf(stroke.copy(alpha = 0.24f), stroke.copy(alpha = 0f)),
            startY = points.minOf { it.y },
            endY = size.height,
          )
          drawPath(area, fill)
        }
        drawPath(line, stroke, style = outline)
      }
      if (now.reveal < 1.0) {
        clipRect(left = -2f, top = -2f, right = (now.reveal * size.width).toFloat(), bottom = size.height + 2f) { body() }
      } else {
        body()
      }
      val at = active?.takeIf { it in 0 until count }
      if (at != null) {
        val f = plotCategoryX(at, count)
        val p = androidx.compose.ui.geometry.Offset(xAt(f), yAt(seriesAt(shown, f, curved)))
        drawLine(stroke.copy(alpha = 0.35f), androidx.compose.ui.geometry.Offset(p.x, 0f), androidx.compose.ui.geometry.Offset(p.x, size.height), 1.dp.toPx())
        drawCircle(page, 3.5.dp.toPx() + 1.5.dp.toPx(), p)
        drawCircle(stroke, 3.5.dp.toPx(), p)
      }
    },
  )
}

// ---- CappedChipRow ---------------------------------------------------------------------------------

/**
 * True when the first [count] of [widths], then [extra] when it is not negative, wrapped greedily, stay within
 * [maxLines] (`wrap-layout.ts`'s `fitsWithinLines`). No allocation: it walks the arrays it is given.
 */
internal fun fitsWithinLines(widths: IntArray, count: Int, extra: Int, available: Int, gap: Int, maxLines: Int): Boolean {
  var lines = 1
  var cursor = 0
  val total = if (extra >= 0) count + 1 else count
  for (i in 0 until total) {
    val width = if (i < count) widths[i] else extra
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
 * How many leading pills of [widths] to show: all when they fit on [maxLines], else the most that fit with the
 * "+N" pill ([moreWidth]) after them, so the expander never lands on a line it cannot have.
 */
internal fun visibleChipCount(widths: IntArray, count: Int, moreWidth: Int, available: Int, gap: Int, maxLines: Int): Int {
  if (fitsWithinLines(widths, count, -1, available, gap, maxLines)) return count
  for (shown in count - 1 downTo 0) {
    if (fitsWithinLines(widths, shown, moreWidth, available, gap, maxLines)) return shown
  }
  return 0
}

/** What a layout pass of the row works in, kept between passes and grown only when the row gains pills. */
private class ChipRowScratch {
  var widths = IntArray(0)
  var rowOf = IntArray(0)
  var rowHeights = IntArray(0)
  var placeables = arrayOfNulls<androidx.compose.ui.layout.Placeable>(0)

  fun ensure(n: Int) {
    if (widths.size >= n) return
    widths = IntArray(n)
    rowOf = IntArray(n)
    rowHeights = IntArray(n)
    placeables = arrayOfNulls(n)
  }
}

/**
 * `CappedChipRow { Chip(…) … }`: a wrapping row of pills that holds to [lines] (two by default), a trailing
 * "+N" pill for what does not fit; pressing it shows the rest, for good. [spacing] is the gap between pills
 * across and down. One layout pass measures each pill (never wider than the row) and places the leading ones
 * that fit with the "+N" pill after them; the others are not placed, so they take no room, no touch and no
 * reading. The pass works in arrays kept between passes and writes the hidden count only when it changes: the
 * "+N" pill's label is the one recomposition a change of width costs, and none comes of a frame.
 */
@Composable @androidx.compose.ui.UiComposable
fun CappedChipRow(
  lines: Long = 2,
  spacing: Dp = 8.dp,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val expanded = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
  val hidden = androidx.compose.runtime.remember { androidx.compose.runtime.mutableIntStateOf(0) }
  val scratch = androidx.compose.runtime.remember { ChipRowScratch() }
  androidx.compose.ui.layout.Layout(
    content = {
      content()
      val more = hidden.intValue
      Chip(
        label = "+$more",
        style = ChipStyle.subtle,
        size = ChipSize.md,
        modifier = Modifier
          .semantics { contentDescription = so.oxy.bloom.std.BloomWords.showCountMore(more) }
          .clickable(role = Role.Button) { expanded.value = true },
      )
    },
    modifier = modifier,
  ) { measurables, constraints ->
    val gap = spacing.roundToPx()
    val available = constraints.maxWidth
    val loose = androidx.compose.ui.unit.Constraints(maxWidth = available)
    val n = measurables.size - 1
    scratch.ensure(n + 1)
    val widths = scratch.widths
    val placeables = scratch.placeables
    for (i in 0..n) {
      val p = measurables[i].measure(loose)
      placeables[i] = p
      widths[i] = p.width
    }
    val moreWidth = widths[n]
    val shown = if (expanded.value) n else visibleChipCount(widths, n, moreWidth, available, gap, lines.toInt())
    val rest = n - shown
    // The "+N" pill follows the shown ones, and is placed once its label has caught up with the count.
    if (hidden.intValue != rest) hidden.intValue = rest
    val withMore = rest > 0 && hidden.intValue == rest
    val placed = if (withMore) shown + 1 else shown
    if (withMore) {
      placeables[shown] = placeables[n]
      widths[shown] = moreWidth
    }
    // Greedy flex-wrap, each line centred on its tallest pill: rows first, then positions.
    val rowOf = scratch.rowOf
    val rowHeights = scratch.rowHeights
    var rows = 0
    var cursor = 0
    for (i in 0 until placed) {
      val p = placeables[i]!!
      if (rows == 0 || cursor + gap + p.width > available) {
        rowHeights[rows] = 0
        rows += 1
        cursor = p.width
      } else {
        cursor += gap + p.width
      }
      rowOf[i] = rows - 1
      if (p.height > rowHeights[rows - 1]) rowHeights[rows - 1] = p.height
    }
    var total = 0
    for (r in 0 until rows) total += rowHeights[r]
    if (rows > 1) total += gap * (rows - 1)
    val width = if (constraints.hasBoundedWidth) available else {
      var widest = 0
      var line = 0
      var row = -1
      for (i in 0 until placed) {
        if (rowOf[i] != row) { row = rowOf[i]; line = 0 } else line += gap
        line += widths[i]
        if (line > widest) widest = line
      }
      widest
    }
    layout(width, total.coerceIn(constraints.minHeight, constraints.maxHeight)) {
      var y = 0
      var x = 0
      var row = -1
      for (i in 0 until placed) {
        val p = placeables[i]!!
        if (rowOf[i] != row) {
          if (row >= 0) y += rowHeights[row] + gap
          row = rowOf[i]
          x = 0
        }
        p.placeRelative(x, y + (rowHeights[row] - p.height) / 2)
        x += p.width + gap
      }
    }
  }
}

/**
 * `ChipRow { … }` (the kit's `ChipRow`), as the DOM draws it: its chips in a row that scrolls sideways, `spacing` apart (8), centred across
 * it, with `ringInset` of room on every side for a chip's focus ring (4) and `contentInset` more at both ends, inside the scroll. Its ends
 * do not fade here: a phone's scroll shows its own edge, as the kit's native row did.
 */
@Composable @androidx.compose.ui.UiComposable
fun ChipRow(
  spacing: Dp = 8.dp,
  contentInset: Dp = 0.dp,
  ringInset: Dp = 4.dp,
  modifier: Modifier = Modifier,
  // `.keyboardTaps(.handled)`: what a tap in the row does to the keyboard ([KeyboardTaps]).
  keyboardTaps: KeyboardTaps? = null,
  content: @Composable () -> Unit,
) {
  androidx.compose.foundation.layout.Row(
    modifier
      .keyboardTaps(keyboardTaps)
      .horizontalScroll(androidx.compose.foundation.rememberScrollState())
      .padding(horizontal = ringInset + contentInset, vertical = ringInset),
    horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(spacing),
    verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
  ) { content() }
}
