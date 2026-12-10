package so.oxy.bloom.glassmenu.records

/**
 * A row of a glass menu, as the engine reads it: plain data, whatever hands it over (the Expo adapter's `GlassMenuItemRecord`
 * props, a native host's own menu).
 */
class GlassMenuItem(
  val id: String,
  val title: String,
  val subtitle: String? = null,
  val icon: String? = null,
  val iconPath: String? = null,
  val iconSlot: Int? = null,
  val checked: Boolean? = null,
  val destructive: Boolean = false,
  val disabled: Boolean = false,
  val keepOpen: Boolean = false,
  val separator: Boolean = false,
  val heading: Boolean = false,
  // Submenu rows: the child items. Null for plain items.
  val items: List<GlassMenuItem>? = null,
  // Action row: its cells (one icon action each), in order. Null for every other row.
  val actions: List<GlassMenuItem>? = null,
)
