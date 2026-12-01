// CappedChipRow's line fitting with no Compose (`src/chip/wrap-layout.ts`), so the JVM holds it to
// the TypeScript cases (tests/jvm/ChipWrapConformance.kt).

package so.oxy.bloom.ui

/**
 * Whether `widths`, wrapped greedily (left to right, `gap` apart, a pill that does not fit
 * starting a new line), stays within `maxLines` lines of `available` (`fitsWithinLines`).
 */
internal fun fitsWithinLines(widths: List<Int>, available: Int, gap: Int, maxLines: Int): Boolean {
  var lines = 1
  var cursor = 0
  for (width in widths) {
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
 * How many leading pills to show (`visibleChipCount`): all of them when they fit on the allowed
 * lines, else the most whose run followed by the "+N" pill (`moreWidth`) still fits, so the
 * expander never lands on a line the row does not have.
 */
internal fun visibleChipCount(widths: List<Int>, moreWidth: Int, available: Int, gap: Int, maxLines: Int): Int {
  if (fitsWithinLines(widths, available, gap, maxLines)) return widths.size
  for (count in widths.size - 1 downTo 0) {
    if (fitsWithinLines(widths.subList(0, count) + moreWidth, available, gap, maxLines)) return count
  }
  return 0
}
