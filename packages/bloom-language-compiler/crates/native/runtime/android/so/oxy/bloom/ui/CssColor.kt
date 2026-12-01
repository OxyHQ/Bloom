// A CSS colour's text as ARGB, with no Compose: the theme a React Native host hands over
// (`parseThemeColors`) and an app's own colour given as text (an avatar's `placeholderColor`) are
// read by it, and the JVM holds it to its cases (tests/jvm/AvatarFallbackConformance.kt).

package so.oxy.bloom.ui

/** `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(r g b)`, `rgb(r g b / a)`, `rgb(r, g, b)` and `rgba(r, g, b, a)`. */
internal fun parseCssColor(text: String): Long? {
  val t = text.trim().lowercase()
  if (t.startsWith("#")) {
    val hex = t.substring(1)
    val full = when (hex.length) {
      3 -> hex.map { "$it$it" }.joinToString("") + "ff"
      6 -> hex + "ff"
      8 -> hex
      else -> return null
    }
    val v = full.toLongOrNull(16) ?: return null
    val rgb = v ushr 8
    val a = v and 0xff
    return (a shl 24) or rgb
  }
  val open = t.indexOf('(')
  if (open < 0 || !t.endsWith(")") || !t.startsWith("rgb")) return null
  val parts = t.substring(open + 1, t.length - 1).replace("/", " ").replace(",", " ").split(' ').filter { it.isNotEmpty() }
  if (parts.size < 3) return null
  fun channel(p: String): Long? =
    if (p.endsWith("%")) p.dropLast(1).toDoubleOrNull()?.let { Math.round(it * 2.55).toLong() } else p.toDoubleOrNull()?.let { Math.round(it).toLong() }
  val r = channel(parts[0]) ?: return null
  val g = channel(parts[1]) ?: return null
  val b = channel(parts[2]) ?: return null
  val a = parts.getOrNull(3)?.let { p ->
    if (p.endsWith("%")) p.dropLast(1).toDoubleOrNull()?.div(100.0) else p.toDoubleOrNull()
  } ?: 1.0
  val alpha = Math.round(a.coerceIn(0.0, 1.0) * 255).toLong()
  return (alpha shl 24) or (r.coerceIn(0, 255) shl 16) or (g.coerceIn(0, 255) shl 8) or b.coerceIn(0, 255)
}
