// An avatar's disc with no picture on Kotlin (runtime/android/so/oxy/bloom/ui/AvatarFallback.kt and
// CssColor.kt): the app's own fill (`placeholderColor`) read as React Native reads a colour's text
// (normalize-color: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()`, alpha rounded to a byte), an
// empty one leaving the tint's (Avatar.tsx's `placeholderColor || tint.background`), and the white
// letter on it. Run by scripts/avatar-fallback-conformance.sh.
import so.oxy.bloom.ui.AVATAR_PLACEHOLDER_LETTER
import so.oxy.bloom.ui.avatarPlaceholderArgb

fun main() {
  val cases: List<Pair<String?, Long?>> = listOf(
    "#1877f2" to 0xFF1877F2L,
    "#1877F2" to 0xFF1877F2L,
    "#fff" to 0xFFFFFFFFL,
    "#11223380" to 0x80112233L,
    " #000000 " to 0xFF000000L,
    "rgb(10, 20, 30)" to 0xFF0A141EL,
    "rgb(10 20 30 / 0.5)" to 0x800A141EL,
    "rgba(255,255,255,0.5)" to 0x80FFFFFFL,
    "rgba(255, 0, 0, 1)" to 0xFFFF0000L,
    "" to null,
    null to null,
    "#12345" to null,
    "not a colour" to null,
  )
  var failed = 0
  for ((text, want) in cases) {
    val got = avatarPlaceholderArgb(text)
    if (got != want) {
      failed++
      println("avatar-fallback-conformance: ${text ?: "null"}: got ${got?.toString(16)}, React Native draws ${want?.toString(16)}")
    }
  }
  if (AVATAR_PLACEHOLDER_LETTER != 0xFFFFFFFFL) {
    failed++
    println("avatar-fallback-conformance: the letter on an app's fill is not white")
  }
  println("avatar-fallback-conformance: ${cases.size - failed} of ${cases.size} colours as React Native")
  kotlin.system.exitProcess(if (failed > 0) 1 else 0)
}
