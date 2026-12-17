// `Rating(4.9)` on Android, as the DOM's `rating.ts` draws it (the kit's `Rating`): a rating on a 5 scale, a star, the value and an optional
// review count on one line, 4 apart.
//
//             star   value              count
//   sm        14     body 2 semibold    body 2 regular
//   md        16     body semibold      body regular      (the default)
//
// - One element: a single name ("Rated 4.9 out of 5, 128 reviews"), so a screen reader never reads "star, 4.9, open paren, 128".
// - `.style(.stars)` draws five stars, 2 apart, each filled to its share of the value (`.fillValue`, else the value read as a number, a
//   localised string included), from the line's start (the right in a right-to-left layout); the unfilled part in `.emptyTint`.
// - The paints: the value and the stars `.tint` (the foreground by default), the filled stars `.starTint`, the count `.countTint` (the
//   muted foreground), the unfilled part of a star `.emptyTint` (the border).
// - `.countStyle(.reviews)` draws `· 128 reviews` for `(128)`; `.showsValue(false)` hides the number, which the name keeps.
package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

enum class RatingStyle { compact, stars }

enum class RatingCountStyle { parenthesis, reviews }

private const val STAR_COUNT = 5

/** 5 → "5.0", 4.9 → "4.9", 4.923 → "4.92"; a string as given. */
fun formatRatingValue(value: Any): String = when (value) {
  is String -> value
  is Number -> {
    val d = value.toDouble()
    if (d == kotlin.math.floor(d)) String.format(java.util.Locale.ROOT, "%.1f", d)
    else (kotlin.math.round(d * 100) / 100).toString().trimEnd('0').trimEnd('.')
  }
  else -> value.toString()
}

/**
 * The number a drawn value stands for, for the stars' fill: a number is itself; a string is read without its bidi marks, with a comma or the
 * Arabic decimal separator as the point and Arabic-Indic digits as digits (`"4,5"` is 4.5). Anything unreadable is NaN: no fill.
 */
fun parseRatingValue(value: Any): Double {
  if (value is Number) return value.toDouble()
  val text = value.toString()
    .replace(Regex("[⁦-⁩‎‏؜]"), "")
    .trim()
    .map { c ->
      when (c) {
        in '٠'..'٩' -> '0' + (c - '٠')
        in '۰'..'۹' -> '0' + (c - '۰')
        else -> c
      }
    }
    .joinToString("")
    .replaceFirst(Regex("[,٫]"), ".")
  return if (text.isEmpty()) Double.NaN else text.toDoubleOrNull() ?: Double.NaN
}

/** How much of star `index` (0-based) a rating fills, 0…1. */
fun starFill(rating: Double, index: Int): Double =
  if (!rating.isFinite()) 0.0 else (minOf(STAR_COUNT.toDouble(), rating) - index).coerceIn(0.0, 1.0)

/** The row's name: "Rated 4.9 out of 5", ", 128 reviews" with a count; the word for no rating ("New") alone. */
fun ratingName(text: String, rated: Boolean, reviews: String?): String =
  if (!rated) text else if (reviews != null) "Rated $text out of 5, $reviews" else "Rated $text out of 5"

/** `128 reviews`, `1 review`. */
fun ratingReviews(count: String): String = if (count == "1") "$count review" else "$count reviews"

@Composable @androidx.compose.ui.UiComposable
fun Rating(
  value: Any?,
  count: Any? = null,
  countStyle: RatingCountStyle = RatingCountStyle.parenthesis,
  // `.size(.sm)`: the backend writes the rating's size as the runtime's `ControlSize` (`sm`, else `md`).
  size: ControlSize = ControlSize.md,
  style: RatingStyle = RatingStyle.compact,
  showsValue: Boolean = true,
  starSize: Dp? = null,
  tint: Color? = null,
  starTint: Color? = null,
  countTint: Color? = null,
  emptyTint: Color? = null,
  fillValue: Number? = null,
  // The words come from the runtime until a `RatingLabels` exists for an app to give (as on the DOM).
  @Suppress("UNUSED_PARAMETER") labels: Any? = null,
  modifier: Modifier = Modifier,
) {
  val rated = value != null && value != ""
  val text = if (rated) formatRatingValue(value!!) else "New"
  val countText = count?.toString()?.takeIf { it.isNotEmpty() }
  val reviews = if (rated && countText != null) ratingReviews(countText) else null
  val small = size == ControlSize.sm || size == ControlSize.xs
  val edge = starSize ?: if (small) 14.dp else 16.dp
  val ink = tint ?: Colors.foreground
  val starInk = starTint ?: ink
  val empty = emptyTint ?: Colors.border
  val font = if (small) Font.body2 else Font.body
  val name = ratingName(text, rated, reviews)
  Row(
    modifier.clearAndSetSemantics { contentDescription = name },
    horizontalArrangement = Arrangement.spacedBy(4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (style == RatingStyle.stars) {
      if (rated) {
        val rating = fillValue?.toDouble() ?: parseRatingValue(value!!)
        val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
          for (index in 0 until STAR_COUNT) {
            val share = starFill(rating, index).toFloat()
            Box(Modifier.size(edge)) {
              Icon(Icons.starFill, edge, empty)
              Icon(
                Icons.starFill,
                edge,
                starInk,
                Modifier.drawWithContent {
                  // The draw scope's own size (the function's `size` is the rating's rung).
                  val full = this.size.width
                  val width = full * share
                  if (rtl) clipRect(left = full - width) { this@drawWithContent.drawContent() }
                  else clipRect(right = width) { this@drawWithContent.drawContent() }
                },
              )
            }
          }
        }
      }
    } else {
      Icon(Icons.starFill, edge, starInk)
    }
    if (showsValue || !rated) {
      Text(text, font = font, weight = androidx.compose.ui.text.font.FontWeight.SemiBold, foreground = ink, monospacedDigit = true, lines = 1)
    }
    if (reviews != null && countText != null) {
      Text(
        if (countStyle == RatingCountStyle.reviews) "· $reviews" else "($countText)",
        font = font,
        foreground = countTint ?: tint ?: Colors.muted,
        lines = 1,
      )
    }
  }
}
