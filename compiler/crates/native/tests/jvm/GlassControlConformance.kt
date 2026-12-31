// The real motion engine needs only these RectF arithmetic operations on the JVM.
package android.graphics

import so.oxy.bloom.glassmenu.motion.GlassJelly
import kotlin.math.min

class RectF(var left: Float, var top: Float, var right: Float, var bottom: Float) {
  fun width() = right - left
  fun height() = bottom - top
  fun centerX() = (left + right) / 2f
  fun centerY() = (top + bottom) / 2f
  fun set(x1: Float, y1: Float, x2: Float, y2: Float) {
    left = x1; top = y1; right = x2; bottom = y2
  }
}

fun main() {
  var checked = 0
  for (density in listOf(1f, 2.875f, 4f)) {
    for (width in listOf(1f, 28f, 36f, 44f, 128f, 316f, 842f)) {
      for (rate in listOf(30, 60, 120)) {
        val w = width * density
        val h = min(width, 44f) * density
        val jelly = GlassJelly()
        jelly.down(0f, 0f)
        var moved = false
        repeat(rate * 4) { frame ->
          when (frame) {
            rate / 4 -> jelly.move(3200f, -2500f)
            rate / 2 -> jelly.move(-4800f, 8192f)
            rate -> jelly.release()
          }
          jelly.advance(1f / rate)
          for (amount in listOf(0f, 0.5f, 1f, 8f)) {
            val rect = RectF(10f, 30f, 10f + w, 30f + h)
            jelly.deformControl(rect, density, amount)
            check(rect.left >= 10f && rect.top >= 30f && rect.right <= 10f + w && rect.bottom <= 30f + h)
            check(rect.width() > 0f && rect.height() > 0f)
            check(w - rect.width() <= 3f * density + 0.001f)
            check(h - rect.height() <= 3f * density + 0.001f)
            if (amount == 0f || frame >= 3 * rate) {
              check(rect.width() == w && rect.height() == h)
            }
            if (rect.left > 10f) moved = true
            checked++
          }
        }
        check(moved)
      }
    }
  }
  println("Glass controls: $checked bounded positions")
}
