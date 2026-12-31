// The room a top toolbar keeps below its band over its screen's content, with no Compose, so the JVM holds it to its cases
// (tests/jvm/TopToolbarRoomConformance.kt).

package so.oxy.bloom.ui

/**
 * What a top toolbar keeps below its band, in px: what a stacked title (`.titleLayout(.stacked)`: a portrait over the name, hanging from
 * the row's top) measures past the row's `control`, and its accessory's row (`.accessory { … }`: a page's tabs) under the band; 0 for
 * either it does not have. The screen measures its toolbar before its content and the content reads this as it is laid out
 * ([ChromeInsets.topReserve]), so its first row rests under the title and the tabs in the first frame, never behind them.
 */
internal fun topToolbarReserve(control: Int, stackedTitle: Int, accessory: Int): Int = maxOf(0, stackedTitle - control) + maxOf(0, accessory)

/** The sides include their outer insets and their gaps. Keep a short title centred on the page,
 * then allow it to move towards the shorter side before it needs to truncate. Coordinates are logical. */
internal class ToolbarTitleRoom(private val row: Int, start: Int, end: Int) {
  private val left = minOf(start, row)
  val width = (row - left - end).coerceAtLeast(0)

  fun position(title: Int): Int = ((row - title) / 2).coerceIn(left, left + (width - title).coerceAtLeast(0))
}
