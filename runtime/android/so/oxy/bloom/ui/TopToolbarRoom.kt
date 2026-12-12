// The room a top toolbar keeps over its screen's content, with no Compose, so the JVM holds it to its cases
// (tests/jvm/TopToolbarRoomConformance.kt).

package so.oxy.bloom.ui

/**
 * The band, in dp, a top toolbar covers below the status bar: its row's `band` (the row of `control`-tall islands and the room under
 * it), deeper by what a stacked title (`.titleLayout(.stacked)`: a portrait over the name, which hangs below the row) measures past
 * the row's control, so the content's first row rests under the title's foot with the band's own room under it, never under the
 * title. The web measures the toolbar's foot the same way (`measureReadingEdge`). `stackedTitle` is 0 when there is none.
 */
internal fun topToolbarRoom(band: Float, control: Float, stackedTitle: Float): Float = band + maxOf(0f, stackedTitle - control)
