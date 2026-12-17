// Bloom's map markers on Android (`MapPriceMarker`, `MapClusterMarker`), the DOM's `map-markers.ts`: what a `MapView` draws for a
// marker and for a cluster of them. A full pill with a hairline and no shadow, its figures tabular, never truncated; it positions
// nothing (the map centres it on its point). At rest the popover's surface and hairline; active inverted (the text's colour as its
// fill, the page's as its label); a visited price muted.
//
//   price marker   default 28 tall, 10 at its sides, 14/20 semibold; compact 22 tall, 8 at its sides, 12/16 semibold
//   cluster        36 round (wider for "99+"), 8 at its sides, 14/20 semibold
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** A map marker's state (spec `mapMarkerState`): the selected one is `active`, one pressed before `visited`. */
enum class MapMarkerState { default, active, visited }

/** A price marker's size (spec `mapPriceMarkerSize`). */
enum class MapPriceMarkerSize(val height: Dp, val side: Dp, val font: Int, val line: Int) {
  default(28.dp, 10.dp, 14, 20),
  compact(22.dp, 8.dp, 12, 16),
}

@Composable @androidx.compose.ui.UiComposable
private fun MapMarkerPill(
  label: String,
  state: MapMarkerState,
  height: Dp,
  side: Dp,
  font: Int,
  line: Int,
  modifier: Modifier,
) {
  val (fill, ink, edge) = when (state) {
    MapMarkerState.active -> Triple(Colors.foreground, Colors.background, Colors.foreground)
    MapMarkerState.visited -> Triple(Colors.mutedFill, Colors.muted, Colors.border)
    MapMarkerState.default -> Triple(Colors.popover, BloomTheme.palette.popoverForeground, Colors.border)
  }
  val shape = RoundedCornerShape(percent = 50)
  Box(
    modifier
      .semantics { selected = state == MapMarkerState.active }
      .height(height)
      .widthIn(min = height)
      .clip(shape)
      .background(fill)
      .border(1.dp, edge, shape)
      .padding(horizontal = side),
    contentAlignment = Alignment.Center,
  ) {
    Text(
      label,
      font = androidx.compose.ui.text.TextStyle(fontSize = font.sp, lineHeight = line.sp, fontFeatureSettings = "tnum"),
      weight = FontWeight.SemiBold,
      foreground = ink,
      lines = 1,
    )
  }
}

/** `MapPriceMarker(price)`: a price pill. */
@Composable @androidx.compose.ui.UiComposable
fun MapPriceMarker(
  price: String,
  style: MapMarkerState = MapMarkerState.default,
  size: MapPriceMarkerSize = MapPriceMarkerSize.default,
  modifier: Modifier = Modifier,
) {
  MapMarkerPill(price, style, size.height, size.side, size.font, size.line, modifier)
}

/** `MapClusterMarker(count)`: a round bubble with how many markers it stands for. */
@Composable @androidx.compose.ui.UiComposable
fun MapClusterMarker(
  count: Any?,
  style: MapMarkerState = MapMarkerState.default,
  modifier: Modifier = Modifier,
) {
  val label = when (count) {
    is Double -> if (count % 1.0 == 0.0) count.toLong().toString() else count.toString()
    else -> count.toString()
  }
  MapMarkerPill(label, style, 36.dp, 8.dp, 14, 20, modifier)
}
