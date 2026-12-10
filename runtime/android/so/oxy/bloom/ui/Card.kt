package so.oxy.bloom.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** `Card.style` (spec `appearance`): the preset; each sets a default border and elevation. */
enum class CardStyle { solid, subtle, outline, plain }

/** `Card.elevation` (spec `cardElevation`): whether the card is raised; a raised card is set off by the hairline, never a shadow. */
enum class CardElevation { none, s, m, floating }

/** `Card.outline` (spec `cardBorder`): the card's border width role. */
enum class CardBorder { none, hairline, thin, medium }

/**
 * `Card(…)`: Bloom's card surface (`src/card/Card.tsx`) as React Native draws it on Android. The
 * fill is the surface layer's (the card colour on the page, the next surface up inside another
 * surface), painted as the material with its rim when it has no border; `plain` is the bare
 * surface (no fill). The style's defaults: `solid` raises it (a hairline edge: Bloom draws no shadow),
 * `outline` gives it a 1 border in the border colour, `subtle` and `plain` neither; `.outline()`
 * and `.elevation()` override them (hairline 0.5, thin 1, medium 2). The corner is `radius` (the card's rung, 20, by default). `contentModifier`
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
  if (fill != null) card = card.bloomMaterial(shape, fill, rim = border == CardBorder.none)
  // An elevated card casts no shadow (ADR 0015, the owner's call): it is set off by the theme's hairline.
  val width = when (border) {
    CardBorder.none -> if (raise != CardElevation.none) Dp.Hairline else null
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
