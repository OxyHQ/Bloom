// A menu grows out of its trigger on Android (GlassMenuPlacement.kt): its corner on the trigger's matching corner, kept inside the
// window, the trigger's own edge allowed. Run by scripts/glass-menu-placement-conformance.sh.
import so.oxy.bloom.glassmenu.overlay.glassMenuLeft
import so.oxy.bloom.glassmenu.overlay.glassMenuOpensAbove
import so.oxy.bloom.glassmenu.overlay.glassMenuTop

fun check(name: String, actual: Boolean, expected: Boolean) {
  if (actual != expected) error("$name: $actual, expected $expected")
  println("ok $name")
}

fun check(name: String, actual: Float, expected: Float) {
  if (kotlin.math.abs(actual - expected) > 0.001f) error("$name: $actual, expected $expected")
  println("ok $name")
}

fun main() {
  // 412 dp wide window at 1 px a dp, a 220 wide menu, the 16 margin.
  check("trailing toolbar button: the menu's right edge is the button's", glassMenuLeft(356f, 400f, 220f, 412f, 16f, true), 180f)
  check("leading toolbar button: the menu's left edge is the button's", glassMenuLeft(12f, 56f, 220f, 412f, 16f, false), 12f)
  check("a trigger far from the edge keeps the 16 margin rule", glassMenuLeft(300f, 344f, 220f, 412f, 16f, false), 176f)
  check("too wide for the window: clamped at the margin", glassMenuLeft(356f, 400f, 500f, 412f, 16f, true), 16f)
  check("centred under the trigger", glassMenuLeft(180f, 232f, 100f, 412f, 16f, false, 206f), 156f)
  // A 915 tall window (0..915), a trigger near its foot at 821..865 (an own post's ⋯ on the Pixel): a 220 menu grows up from its bottom.
  check("near the foot: it opens up", glassMenuOpensAbove(865f, 821f, 220f, 0f, 915f), true)
  check("near the foot: its foot on the trigger's bottom", glassMenuTop(865f, 821f, 220f, true, 0f, 915f), 645f)
  // Its submenu's rows in place, 462 tall: still up from the trigger's bottom, inside the window.
  check("a taller level: still up", glassMenuOpensAbove(865f, 821f, 462f, 0f, 915f), true)
  check("a taller level: its foot on the trigger's bottom", glassMenuTop(865f, 821f, 462f, true, 0f, 915f), 403f)
  // A trigger near the top: down from its top.
  check("near the top: it opens down", glassMenuOpensAbove(215f, 171f, 300f, 0f, 915f), false)
  check("near the top: its top on the trigger's", glassMenuTop(215f, 171f, 300f, false, 0f, 915f), 171f)
  // Taller than the room on either side: the side with more room, clamped inside the window.
  check("taller than either side: the side with more room (below)", glassMenuOpensAbove(444f, 400f, 899f, 0f, 915f), false)
  check("taller than either side: clamped inside the window", glassMenuTop(444f, 400f, 899f, false, 8f, 907f), 8f)
}
