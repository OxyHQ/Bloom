// Bloom's `CappedChipRow` for the kotlin-compose backend (ADR 0003), as React Native draws it
// (`src/chip/CappedChipRow.tsx`): a wrapping row of pills held to `lines`, a "+N" pill for the rest.
package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp

/**
 * `CappedChipRow { … }.lines(2)`: Bloom's capped pill row. The pills wrap left to right, `spacing`
 * (8) apart on a line and between lines, each line's pills centred on it, a pill no wider than the
 * row; past `lines` (2) lines, the pills that do not fit give way to a "+N" pill (`md`, `subtle`,
 * "Show N more" to a screen reader), kept on the last line ([visibleChipCount]). Pressing it shows
 * every pill, and the row stays open. The pills past the fit are measured but not placed: not drawn,
 * not pressed, not read.
 */
@Composable
fun CappedChipRow(
  spacing: Dp = 8.dp,
  lines: Long = 2L,
  label: String? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  var expanded by remember { mutableStateOf(false) }
  val named = if (label == null) modifier else modifier.semantics { contentDescription = label }
  SubcomposeLayout(named) { constraints ->
    val gap = spacing.roundToPx().coerceAtLeast(0)
    val available = if (constraints.hasBoundedWidth) constraints.maxWidth else Constraints.Infinity
    val loose = Constraints(maxWidth = available)
    val pills = subcompose("pills", content).map { it.measure(loose) }
    val maxLines = lines.coerceAtLeast(1L).toInt()
    var shown = pills.size
    var more: Placeable? = null
    if (!expanded && pills.isNotEmpty()) {
      val widths = pills.map { it.width }
      if (!fitsWithinLines(widths, available, gap, maxLines)) {
        // The "+N" pill's width depends on N: measured for each count it would say, until the count
        // it allows is the one it was measured for.
        var hidden = pills.size
        var tries = 0
        while (true) {
          val n = hidden
          val pill = subcompose("more-$n") {
            Chip(text = "+$n", size = ChipSize.md, style = ChipStyle.subtle, onPress = { expanded = true }, label = "Show $n more")
          }.first().measure(loose)
          val count = visibleChipCount(widths, pill.width, available, gap, maxLines)
          tries += 1
          if (pills.size - count == n || tries > 4) {
            shown = count
            more = pill
            break
          }
          hidden = pills.size - count
        }
      }
    }
    val placed = pills.take(shown) + listOfNotNull(more)
    // Greedy lines, as the fit counted them; each line as tall as its tallest pill.
    val rows = mutableListOf<MutableList<Placeable>>()
    var cursor = 0
    for (p in placed) {
      if (rows.isEmpty() || (cursor > 0 && cursor + gap + p.width > available)) {
        rows.add(mutableListOf(p))
        cursor = p.width
      } else {
        rows.last().add(p)
        cursor += if (rows.last().size == 1) p.width else gap + p.width
      }
    }
    val heights = rows.map { r -> r.maxOf { it.height } }
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth else rows.maxOfOrNull { r -> r.sumOf { it.width } + gap * (r.size - 1) } ?: 0
    val height = heights.sum() + gap * (rows.size - 1).coerceAtLeast(0)
    layout(width, constraints.constrainHeight(height)) {
      var y = 0
      rows.forEachIndexed { i, r ->
        var x = 0
        for (p in r) {
          p.place(x, y + (heights[i] - p.height) / 2)
          x += p.width + gap
        }
        y += heights[i] + gap
      }
    }
  }
}
