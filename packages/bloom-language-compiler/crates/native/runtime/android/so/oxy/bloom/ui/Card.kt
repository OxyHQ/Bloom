package so.oxy.bloom.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp

/** `Card.style` (spec `appearance`): the preset; each sets a default border and elevation. */
enum class CardStyle { solid, subtle, outline, plain }

/** `Card.elevation` (spec `cardElevation`): the card's shadow role. */
enum class CardElevation { none, s, m, floating }

/** `Card.outline` (spec `cardBorder`): the card's border width role. */
enum class CardBorder { none, hairline, thin, medium }

/**
 * `Card(…)`: Bloom's card surface (`src/card/Card.tsx`) as React Native draws it on Android. The
 * fill is the surface layer's (the card colour on the page, the next surface up inside another
 * surface), painted as the material with its rim when it has no border; `plain` is the bare
 * surface (no fill). The style's defaults: `solid` raises it (shadow-s: Android elevation 2),
 * `outline` gives it a 1 border in the border colour, `subtle` and `plain` neither; `.outline()`
 * and `.elevation()` override them (hairline 0.5, thin 1, medium 2; `m` elevation 6, `floating`
 * its two soft shadows). The corner is `radius` (the card's rung, 20, by default). `contentModifier`
 * is the caller's padding, inside the card as React Native's style puts it. `.clipped()` clips the
 * content to the corner. The content is a column (stretched, as a React Native view's children
 * are) or, with `.axis(.horizontal)`, a row, `spacing` apart. Only the neutral tone is drawn.
 */
@Composable
fun Card(
  style: CardStyle = CardStyle.solid,
  radius: Dp = 20.dp,
  elevation: CardElevation? = null,
  outline: CardBorder? = null,
  clipped: Boolean = false,
  axis: Axis = Axis.vertical,
  spacing: Dp = 0.dp,
  modifier: Modifier = Modifier,
  contentModifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val border = outline ?: if (style == CardStyle.outline) CardBorder.thin else CardBorder.none
  val raise = elevation ?: if (style == CardStyle.solid) CardElevation.s else CardElevation.none
  val shape = RoundedCornerShape(radius)
  val parent = Colors.surfaceFill
  val fill = if (style == CardStyle.plain) null else if (parent == Colors.background) Colors.card else surfaceFillOn(parent)
  var card = modifier
  card = when (raise) {
    CardElevation.none -> card
    CardElevation.s -> card.shadow(2.dp, shape, clip = false)
    CardElevation.m -> card.shadow(6.dp, shape, clip = false)
    CardElevation.floating -> card
      .dropShadow(shape, Shadow(radius = 1.dp, color = Color.Black.copy(alpha = 0.12f)))
      .dropShadow(shape, Shadow(radius = 8.dp, color = Color.Black.copy(alpha = 0.12f), offset = DpOffset(0.dp, 4.dp)))
  }
  if (fill != null) card = card.bloomMaterial(shape, fill, rim = border == CardBorder.none)
  val width = when (border) {
    CardBorder.none -> null
    CardBorder.hairline -> Dp.Hairline
    CardBorder.thin -> 1.dp
    CardBorder.medium -> 2.dp
  }
  if (width != null) card = card.border(width, Colors.border, shape)
  if (clipped) card = card.clip(shape)
  val inner = card.then(contentModifier)
  CompositionLocalProvider(LocalBacking provides (fill ?: parent)) {
    if (axis == Axis.horizontal) {
      HStack(alignment = VAlign.top, spacing = spacing, modifier = inner) { content() }
    } else {
      VStack(alignment = HAlign.stretch, spacing = spacing, modifier = inner) { content() }
    }
  }
}
