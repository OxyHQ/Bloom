package so.oxy.bloom

import android.animation.ValueAnimator
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.AnimatedVectorDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.view.View
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import kotlin.math.abs

/** The three dots share one vector and one RenderThread timeline. */
internal class TypingWave(context: Context) : View(context) {
  private var ink = Color.TRANSPARENT
  private var diameterPx = 0f
  private var running = false
  private var visibleOnScreen = false
  internal var artwork: Drawable = load(R.drawable.bloom_typing_wave_rest)
    private set

  init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

  private fun load(resource: Int): Drawable = context.getDrawable(resource)!!.mutate().also {
    it.callback = this
    it.setBounds(0, 0, TypingWaveFrames.width, TypingWaveFrames.height)
    it.setTintList(ColorStateList.valueOf(ink))
  }

  fun setInk(color: Int) {
    ink = color
    artwork.setTintList(ColorStateList.valueOf(color))
    invalidate()
  }

  fun setDiameter(diameter: Float) {
    diameterPx = diameter * resources.displayMetrics.density
    invalidate()
  }

  fun setRunning(value: Boolean) {
    running = value
    updateArtwork()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    visibleOnScreen = isVisible
    updateArtwork()
  }

  override fun onDetachedFromWindow() {
    visibleOnScreen = false
    updateArtwork()
    super.onDetachedFromWindow()
  }

  override fun verifyDrawable(who: Drawable): Boolean = who === artwork || super.verifyDrawable(who)

  private fun updateArtwork() {
    val animated = artwork as? AnimatedVectorDrawable
    val systemMotion = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled()
    val playing = running && visibleOnScreen && systemMotion
    if (playing == (animated != null)) return
    animated?.stop()
    artwork.callback = null
    artwork = load(if (playing) R.drawable.bloom_typing_wave_animated else R.drawable.bloom_typing_wave_rest)
    (artwork as? AnimatedVectorDrawable)?.start()
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (diameterPx <= 0f) return
    val save = canvas.save()
    if (layoutDirection == LAYOUT_DIRECTION_RTL) {
      canvas.translate(width.toFloat(), 0f)
      canvas.scale(-1f, 1f)
    }
    val scale = diameterPx / TypingWaveFrames.diameter
    canvas.translate(0f, (height - TypingWaveFrames.height * scale) / 2f)
    canvas.scale(scale, scale)
    if (abs(width - TypingWaveFrames.width * scale) <= 1f) {
      artwork.draw(canvas)
    } else {
      // For an odd diameter the rounded gap changes independently. Position each dot in
      // its physical clip; drawing the same vector keeps the clock and the circles intact.
      val stride = (width / scale - TypingWaveFrames.diameter) / (TypingWaveFrames.count - 1)
      for (index in 0 until TypingWaveFrames.count) {
        val slice = canvas.save()
        val x = index * stride
        canvas.clipRect(x, 0f, x + TypingWaveFrames.diameter, TypingWaveFrames.height.toFloat())
        canvas.translate(x - index * TypingWaveFrames.stride, 0f)
        artwork.draw(canvas)
        canvas.restoreToCount(slice)
      }
    }
    canvas.restoreToCount(save)
  }
}

internal class TypingWaveManager : SimpleViewManager<TypingWave>() {
  override fun getName() = "BloomTypingWaveV1"
  override fun createViewInstance(context: ThemedReactContext) = TypingWave(context)

  @ReactProp(name = "ink", customType = "Color")
  fun setInk(view: TypingWave, color: Int?) = view.setInk(color ?: Color.TRANSPARENT)

  @ReactProp(name = "diameter")
  fun setDiameter(view: TypingWave, value: Float) = view.setDiameter(value)

  @ReactProp(name = "running")
  fun setRunning(view: TypingWave, value: Boolean) = view.setRunning(value)
}
