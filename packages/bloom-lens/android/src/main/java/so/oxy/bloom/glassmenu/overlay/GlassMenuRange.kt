package so.oxy.bloom.glassmenu.overlay

/** One safe interval for the root, a resized list and every submenu. All distances are window px. */
internal class GlassMenuRange(start: Float, end: Float, margin: Float) {
  private val padding = margin.coerceIn(0f, ((end - start - 1f) / 2f).coerceAtLeast(0f))
  private val min = start + padding
  private val max = end - padding
  val size = (max - min).coerceAtLeast(1f)

  fun fit(origin: Float, extent: Float) = origin.coerceIn(min, (max - extent).coerceAtLeast(min))

  fun opensAbove(top: Float, bottom: Float, height: Float): Boolean {
    val below = max - top
    val above = bottom - min
    return height > below && above > below
  }
}
