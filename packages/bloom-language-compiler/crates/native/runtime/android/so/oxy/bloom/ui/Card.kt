package so.oxy.bloom.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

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
 * and `.elevation()` override them (hairline 0.5, thin 1, medium 2; `m` elevation 6). The corner is `radius` (the card's rung, 20, by default). `contentModifier`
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
    // React Native draws `floating` as its two box shadows; Kotlin's emitter reports it, and the
    // runtime raises the card at elevation 4 in the meantime.
    CardElevation.floating -> card.shadow(4.dp, shape, clip = false)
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

// ---- a card's parts (CardHeader, CardBody, CardFooter, CardTitle, CardDescription) ----------------

/** `CardHeader { … }`: the card's top part, 16 at the sides and the top, 8 below; its views stretched. */
@Composable
fun CardHeader(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  VStack(alignment = HAlign.stretch, modifier = modifier.padding(start = Space.lg, end = Space.lg, top = Space.lg, bottom = Space.sm)) {
    content()
  }
}

/** `CardBody { … }`: the card's middle part, 16 at the sides, 8 above and below; its views stretched. */
@Composable
fun CardBody(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  VStack(alignment = HAlign.stretch, modifier = modifier.padding(horizontal = Space.lg, vertical = Space.sm)) {
    content()
  }
}

/** `CardFooter { … }`: the card's bottom part, a row at the end (8 apart, centred), 16 at the sides and below, 8 above. */
@Composable
fun CardFooter(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  HStack(
    alignment = VAlign.center,
    spacing = Space.sm,
    justify = Justify.end,
    modifier = modifier.padding(start = Space.lg, end = Space.lg, top = Space.sm, bottom = Space.lg),
  ) {
    content()
  }
}

/**
 * `CardTitle(text)`: 17 on a 22 line, semibold (no ramp of the theme's is 17/22), in the text
 * colour; `.lines(n)` caps its lines. A tinted card's paint foreground is not drawn yet: the card
 * itself draws only the neutral tone, whose title takes the text colour.
 */
@Composable
fun CardTitle(text: String, lines: Long? = null, modifier: Modifier = Modifier) {
  Text(text, font = TextStyle(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold), foreground = Colors.foreground, lines = lines, modifier = modifier)
}

/** `CardDescription(text)`: 14 on a 20 line in the secondary text colour (a neutral card's); `.lines(n)` caps its lines. */
@Composable
fun CardDescription(text: String, lines: Long? = null, modifier: Modifier = Modifier) {
  Text(text, font = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Normal), foreground = BloomTheme.palette.mutedForeground, lines = lines, modifier = modifier)
}
