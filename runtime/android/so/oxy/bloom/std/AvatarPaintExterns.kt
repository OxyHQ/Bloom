// `stdlib/Bloom/AvatarPaint.bloom`'s externs for the kotlin-compose backend: `AgentAvatar`'s own paint (`avatarSkinColor`, the account
// colours `AgentAvatarPresets.accountColors`), so what an editor stores is what the avatar draws. Kotlin's own `Regex`, written out:
// the standard library's `Regex` (Regex.bloom) is this package's.
package so.oxy.bloom.std

import so.oxy.bloom.ui.AgentAvatarPresets
import so.oxy.bloom.ui.avatarSkinColor

private val Hex6 = kotlin.text.Regex("#[0-9a-fA-F]{6}")
private val Hex3 = kotlin.text.Regex("#[0-9a-fA-F]{3}")

private fun rgbOf(text: String): Int? {
  val t = text.trim()
  return when {
    Hex6.matches(t) -> t.substring(1).toInt(16)
    Hex3.matches(t) -> t.substring(1).map { "$it$it" }.joinToString("").toInt(16)
    else -> null
  }
}

private fun hexOf(rgb: Int): String = "#%06x".format(rgb and 0xFFFFFF)

internal fun avatarPaintSkin(hex: String): String {
  if (!Hex6.matches(hex)) return hex
  return hexOf(avatarSkinColor(hex.substring(1).toInt(16)))
}

internal fun avatarPaintAccount(color: String): String? {
  val seed = AgentAvatarPresets.accountColors[color.trim().lowercase()] ?: rgbOf(color) ?: return null
  return hexOf(avatarSkinColor(seed))
}
