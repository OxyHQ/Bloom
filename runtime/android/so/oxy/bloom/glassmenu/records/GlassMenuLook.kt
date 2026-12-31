package so.oxy.bloom.glassmenu.records

/**
 * The measures of a menu's panel a host may set where its design is not the lens menu's own (Bloom's web menu: 16 pt titles, rows
 * of 46, a 24 corner). The defaults are the engine's: what React Native's lens menu draws.
 */
class GlassMenuLook(
  /** A row's title, in dp. */
  val titleSize: Float = 17f,
  /** A row without a subtitle, in dp. */
  val rowHeight: Float = 42f,
  /** The panel's corner, in dp. */
  val panelRadius: Float = 34f,
  /** The room a separator takes between two rows, in dp. */
  val separatorBlock: Float = 21f,
  /** A section's heading row, in dp. */
  val headingHeight: Float = 30f,
  /** The diameter of a prominent row's tinted icon background. Zero leaves the glyph unframed. */
  val iconWell: Float = 0f,
)
