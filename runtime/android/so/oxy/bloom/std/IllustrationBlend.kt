// `stdlib/Bloom/Illustration.bloom`'s colours on the kotlin-compose backend, Compose-free so the JVM
// programs check them (tests/jvm/IllustrationBlendConformance.kt): a colour with a role is drawn
// `hex * (1 - w) + role * w` per RGB channel, `w` its strength / 100, rounded (a tie up), as
// the web's `paintColor` (`illustration-canvas.ts`, `color-mix` in sRGB) blends it.
package so.oxy.bloom.std

/** `#rgb`, `#rrggbb` or `#rrggbbaa` as `0xRRGGBB` (alpha dropped, as `parseRgb`); null for anything else. */
internal fun illustrationRgb(hex: String): Int? {
  val t = hex.trim()
  if (!t.startsWith("#")) return null
  val digits = t.substring(1)
  val full = when (digits.length) {
    3 -> digits.map { "$it$it" }.joinToString("")
    6 -> digits
    8 -> digits.substring(0, 6)
    else -> return null
  }
  return full.toIntOrNull(16)
}

/**
 * The drawn colour, opaque ARGB: `hex` itself without a `role` (`roleRgb` null) or with
 * strength 0; else blended `strength` percent towards `roleRgb` (`0xRRGGBB`). Null when `hex`
 * does not parse.
 */
internal fun illustrationBlend(hex: String, roleRgb: Int?, strength: Long): Int? {
  val base = illustrationRgb(hex) ?: return null
  if (roleRgb == null) return base or OPAQUE
  val w = strength / 100.0
  fun channel(shift: Int): Int {
    val b = (base shr shift) and 0xff
    val r = (roleRgb shr shift) and 0xff
    // Java's Math.round, as JavaScript's: the nearest integer, a tie towards +∞.
    return Math.round(b * (1 - w) + r * w).toInt().coerceIn(0, 255)
  }
  return OPAQUE or (channel(16) shl 16) or (channel(8) shl 8) or channel(0)
}

private const val OPAQUE = 0xff shl 24
