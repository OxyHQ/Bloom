// The display nodes the language draws in the page's own colours: `Skeleton`, `SkeletonGroup`,
// `Badge`, `Chip` and `EmptyState` (Bloom's `Skeleton`, `Badge`, `Chip` and `EmptyState`).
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.State
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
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
  // The shimmer's opacity is read in the layer (draw), not here: it changes every frame, and a skeleton must not recompose for that.
  val shimmer = LocalShimmer.current ?: rememberShimmer()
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
  Box(modifier.then(line).graphicsLayer { alpha = shimmer.value }.clip(form).background(Colors.mutedFill).clearAndSetSemantics { })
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
