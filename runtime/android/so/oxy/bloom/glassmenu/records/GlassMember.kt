package so.oxy.bloom.glassmenu.records

/** A glass of a group on one base (`GlassGroup`), as the engine reads it. */
class GlassMember(
  /** The key of the member's views; several views with one key are one shape around them all (a union). */
  val key: String,
  /** The corner radius in points; null is a capsule. */
  val cornerRadius: Float? = null,
  /** How it arrives and leaves: "matchedGeometry" out of and into the nearest glass, "materialize" where it is. */
  val transition: String = "matchedGeometry",
)
