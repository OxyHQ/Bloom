// A menu grows out of its trigger on Android (GlassMenuPlacement.kt): its corner on the trigger's matching corner, kept inside the
// window, the trigger's own edge allowed. Run by scripts/glass-menu-placement-conformance.sh.
import so.oxy.bloom.glassmenu.overlay.glassMenuLeft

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
}
