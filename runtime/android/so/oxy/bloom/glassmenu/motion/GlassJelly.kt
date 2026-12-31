package so.oxy.bloom.glassmenu.motion

import android.graphics.RectF
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.tanh

class GlassJelly {
  private val press = GlassSpring(.002f, .02f)
  private val glow = GlassSpring(.002f, .02f)
  private val dragX = GlassSpring(.3f, 6f)
  private val dragY = GlassSpring(.3f, 6f)
  private val lightX = GlassSpring(.3f, 6f)
  private val lightY = GlassSpring(.3f, 6f)
  private var startX = 0f
  private var startY = 0f

  val glowValue get() = glow.value.coerceIn(0f, 1f)
  val lightPositionX get() = lightX.value
  val lightPositionY get() = lightY.value
  val isSettled
    get() = press.isSettled && glow.isSettled && dragX.isSettled && dragY.isSettled &&
      lightX.isSettled && lightY.isSettled

  fun down(x: Float, y: Float) {
    startX = x
    startY = y
    if (glow.value < .02f) {
      lightX.reset(x)
      lightY.reset(y)
    } else {
      lightX.target(x, LightFollow)
      lightY.target(y, LightFollow)
    }
    press.target(1f, JellySpring)
    glow.target(1f, GlowIn)
  }

  fun move(x: Float, y: Float) {
    dragX.target(x - startX, DragFollow)
    dragY.target(y - startY, DragFollow)
    lightX.target(x, LightFollow)
    lightY.target(y, LightFollow)
  }

  fun release() {
    press.target(0f, JellySpring)
    glow.target(0f, GlowOut)
    dragX.target(0f, JellySpring)
    dragY.target(0f, JellySpring)
  }

  fun advance(seconds: Float) {
    press.advance(seconds)
    glow.advance(seconds)
    dragX.advance(seconds)
    dragY.advance(seconds)
    lightX.advance(seconds)
    lightY.advance(seconds)
  }

  fun deformMenu(out: RectF, awayX: Float, awayY: Float, density: Float, amount: Float) {
    val reach = MenuReach * density
    val dx = dragX.value
    val dy = dragY.value
    val pullX = tanh(dx * awayX / reach)
    val pullY = tanh(dy * awayY / reach)
    val width = out.width() + (MenuStretch * pullX - MenuSquash * pullY) * density * amount
    val height = out.height() + (MenuStretch * pullY - MenuSquash * pullX) * density * amount
    val centerX = out.centerX() + MenuShift * tanh(dx / reach) * density * amount
    val centerY = out.centerY() + MenuShift * tanh(dy / reach) * density * amount
    out.set(centerX - width / 2f, centerY - height / 2f, centerX + width / 2f, centerY + height / 2f)
  }

  /** Optical pressure lives inside the measured shape. Its travel is in dp,
   * independent of field width, drag length and spring overshoot. */
  fun controlInset(shortSide: Float, density: Float, amount: Float): Float =
    min(shortSide.coerceAtLeast(0f) * .04f, ControlInset * density) *
      press.value.coerceIn(0f, 1f) * amount.coerceIn(0f, 1f)

  fun deformControl(out: RectF, density: Float, amount: Float) {
    val shortSide = min(out.width(), out.height())
    val inset = controlInset(shortSide, density, amount)
    if (inset <= 0f) return
    // A drag redistributes the inset between opposing edges. Neither edge
    // can cross the resting boundary, even during a very fast reversal.
    val reach = (shortSide * .55f).coerceAtLeast(1f)
    val x = tanh(dragX.value / reach)
    val y = tanh(dragY.value / reach)
    val sx = inset * (1f - .35f * abs(x))
    val sy = inset * (1f - .35f * abs(y))
    out.set(
      out.left + sx * (1f + x), out.top + sy * (1f + y),
      out.right - sx * (1f - x), out.bottom - sy * (1f - y),
    )
  }

  fun releaseDrag() {
    dragX.target(0f, JellySpring)
    dragY.target(0f, JellySpring)
  }

  private companion object {
    const val MenuReach = 260f
    const val MenuStretch = 16f
    const val MenuSquash = 21f
    const val MenuShift = 21f
    const val ControlInset = 1.5f
    val JellySpring = GlassSpringSpec(.5f, .45f)
    val DragFollow = GlassSpringSpec(.65f, .18f)
    val LightFollow = GlassSpringSpec(.8f, .16f)
    val GlowIn = GlassSpringSpec(1f, .1f)
    val GlowOut = GlassSpringSpec(1f, .5f)
  }
}
