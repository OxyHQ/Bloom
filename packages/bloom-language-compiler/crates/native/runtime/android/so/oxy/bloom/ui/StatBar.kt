package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Bloom's `StatBar(label, value, max)` in its progress variant, as `src/stat-bar/StatBar.tsx`
 * draws it on a phone. It is a column 8 apart:
 * - The label row: the label (13, medium, the muted text) shrinks, and the `.trailing` view sits
 *   after it, at least 16 apart (React Native's gap 8 and the view's margin 8).
 * - The bar ([StatMeter]).
 * - With `.rangeLabels(min, max)`, a footer of the two ends (12, the faint text, tabular digits).
 *
 * `.tint` is the fill (the primary by default). `.trackTint` is the track (`backgroundTertiary`, the
 * theme's popover). `.thickness` is the bar's height (6), rounded at half of it. `.label(…)` is what a
 * screen reader calls the stat bar (React Native's `accessibilityLabel`), its visible `title` otherwise.
 */
@Composable
fun StatBar(
  title: String,
  value: Number,
  max: Number,
  trailing: (@Composable () -> Unit)? = null,
  tint: Color? = null,
  trackTint: Color? = null,
  thickness: Dp = 6.dp,
  rangeLabels: Pair<String, String>? = null,
  label: String? = null,
  modifier: Modifier = Modifier,
) {
  val palette = BloomTheme.palette
  val named = if (label != null) modifier.semantics { contentDescription = label } else modifier
  Column(named, verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
      Text(
        title,
        font = TextStyle(fontSize = 13.sp),
        weight = FontWeight(500),
        foreground = palette.mutedForeground,
        lines = 1,
        modifier = Modifier.weight(1f),
      )
      if (trailing != null) Box(Modifier.padding(start = 16.dp)) { trailing() }
    }
    StatMeter(
      value = value.toDouble(),
      max = max.toDouble(),
      fill = tint ?: palette.primary,
      track = trackTint ?: palette.popover,
      thickness = thickness,
      label = label ?: title,
    )
    if (rangeLabels != null) {
      Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        val faint = palette.faintForeground
        val end = TextStyle(fontSize = 12.sp)
        Text(rangeLabels.first, font = end, foreground = faint, lines = 1, monospacedDigit = true, modifier = Modifier.weight(1f))
        Text(rangeLabels.second, font = end, foreground = faint, lines = 1, monospacedDigit = true, modifier = Modifier.padding(start = 8.dp))
      }
    }
  }
}

/**
 * Bloom's `Meter` as a stat bar draws it (`src/stat-bar/Meter.tsx`): a track `thickness` tall,
 * rounded at half of it, and a fill of `value / max` of its width over it, clipped by the track.
 * A value that is not finite, or a `max` that is not positive, draws an empty track (`meterFraction`).
 * A screen reader reads it as a progress bar named by its label.
 */
@Composable
internal fun StatMeter(value: Double, max: Double, fill: Color, track: Color, thickness: Dp, label: String) {
  val fraction = statFraction(value, max)
  val shape = RoundedCornerShape(thickness / 2)
  Box(
    Modifier
      .fillMaxWidth()
      .height(thickness)
      .clip(shape)
      .background(track)
      .semantics {
        contentDescription = label
        progressBarRangeInfo = ProgressBarRangeInfo(fraction.toFloat(), 0f..1f)
      },
  ) {
    if (fraction > 0.0) Box(Modifier.fillMaxWidth(fraction.toFloat()).fillMaxHeight().clip(shape).background(fill))
  }
}

/** The filled share, 0..1 (`meterFraction`): a non-finite value or a non-positive `max` is empty. */
internal fun statFraction(value: Double, max: Double): Double {
  if (!value.isFinite() || !max.isFinite() || max <= 0.0) return 0.0
  return value.coerceIn(0.0, max) / max
}
