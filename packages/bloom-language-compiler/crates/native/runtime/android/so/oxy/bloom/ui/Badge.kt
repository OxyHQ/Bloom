package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em

/** `Badge.style`: how loudly it is painted (`BadgeVariant`; `onMedia` is not drawn on Kotlin yet). */
enum class BadgeStyle { solid, subtle, outlined }

/** `Badge.size`: the counter rungs (sized to a digit) and the label rungs (sized to a word). */
enum class BadgeSize { xs, sm, md, lg, labelSmall, labelMedium }

/** One rung of `BADGE_GEOMETRY` (`src/badge/shared.ts`). */
private class BadgeGeometry(
  val height: Dp,
  val font: TextStyle,
  val paddingHorizontal: Dp,
  val icon: Dp,
  val gap: Dp,
  val halo: Dp,
  val core: Dp,
  /** A word's rung shrinks and truncates; a counter's keeps a circle (`minWidth` its height). */
  val word: Boolean,
)

private fun badgeGeometry(size: BadgeSize) = when (size) {
  BadgeSize.xs -> BadgeGeometry(14.dp, Font.caption2Semibold, 3.dp, 9.dp, 2.dp, 6.dp, 3.dp, false)
  BadgeSize.sm -> BadgeGeometry(17.dp, Font.caption2Semibold, 4.dp, 10.dp, 2.dp, 8.dp, 4.dp, false)
  BadgeSize.md -> BadgeGeometry(18.dp, Font.caption1Semibold, 4.dp, 11.dp, 2.dp, 12.dp, 6.dp, false)
  BadgeSize.lg -> BadgeGeometry(24.dp, Font.bodySemibold, 6.dp, 14.dp, 4.dp, 16.dp, 8.dp, false)
  BadgeSize.labelSmall -> BadgeGeometry(20.dp, Font.caption1Semibold, 8.dp, 12.dp, 4.dp, 12.dp, 6.dp, true)
  BadgeSize.labelMedium -> BadgeGeometry(24.dp, Font.body2Semibold, 10.dp, 14.dp, 4.dp, 16.dp, 8.dp, true)
}

/**
 * `Badge(content)`: Bloom's standalone badge (`src/badge/Badge.tsx`) as React Native draws it. A
 * full pill of the rung's height (`BADGE_GEOMETRY`: `md` 18, `label-small` 20 …), its label in the
 * rung's semibold type with no tracking, one line, centred; a leading `icon` at the rung's glyph
 * size in the label's colour, hidden from assistive technology, which tucks the leading side in by
 * 2. The paint is the tone's (`tint`, else `color`, else `danger`) at the style's loudness
 * (`resolveBloomColors`: solid the fill, subtle the tint and accent, outlined the accent on a 1
 * border). A counter rung is at least as wide as it is tall; a word's rung truncates. `dot` is a
 * status dot: the tone's fill on its subtle tint's halo. A number above `max` reads `{max}+`.
 */
@Composable
fun Badge(
  content: Any? = null,
  style: BadgeStyle = BadgeStyle.solid,
  tint: Tone? = null,
  color: Tone? = null,
  size: BadgeSize = BadgeSize.md,
  icon: IconData? = null,
  dot: Boolean = false,
  max: Long? = null,
  modifier: Modifier = Modifier,
) {
  val tone = tint ?: color ?: Tone.danger
  val palette = tonePalette(tone)
  val g = badgeGeometry(size)
  if (dot) {
    Box(
      modifier.size(g.halo).background(palette.tint, CircleShape),
      contentAlignment = Alignment.Center,
    ) { Box(Modifier.size(g.core).background(palette.fill, CircleShape)) }
    return
  }
  val (background, foreground, border) = when (style) {
    BadgeStyle.solid -> Triple(palette.fill, palette.fillForeground, palette.fill)
    BadgeStyle.subtle -> Triple(palette.tint, palette.accent, Color.Transparent)
    BadgeStyle.outlined -> Triple(Color.Transparent, palette.accent, palette.accent)
  }
  val text = when {
    content == null -> null
    content is Number && max != null && content.toDouble() > max -> "$max+"
    content is Double && content == Math.floor(content) && !content.isInfinite() -> content.toLong().toString()
    else -> content.toString()
  }
  var pill = modifier.height(g.height)
  if (!g.word) pill = pill.defaultMinSize(minWidth = g.height)
  pill = pill.background(background, CircleShape)
  if (style == BadgeStyle.outlined) pill = pill.border(1.dp, border, CircleShape)
  Row(
    pill.padding(start = if (icon != null) maxOf(0.dp, g.paddingHorizontal - 2.dp) else g.paddingHorizontal, end = g.paddingHorizontal),
    horizontalArrangement = Arrangement.spacedBy(if (icon != null) g.gap else 0.dp, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) {
      Box(Modifier.clearAndSetSemantics {}) { Icon(icon, IconSize.sm, foreground, Modifier.size(g.icon)) }
    }
    if (text != null) {
      BasicText(
        text,
        style = g.font.copy(color = foreground, letterSpacing = 0.em, textAlign = TextAlign.Center, fontFamily = BloomFonts.sans()),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = if (g.word) Modifier.weight(1f, fill = false) else Modifier,
      )
    }
  }
}
