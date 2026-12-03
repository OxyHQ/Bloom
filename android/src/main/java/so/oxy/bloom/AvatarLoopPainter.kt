package so.oxy.bloom

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path

/** The Android vector renderer shared by the avatar surface and native canvas hosts. Reuse one per drawing thread. */
class AvatarLoopPainter(density: Float) {
  internal class FramePath(val d: Path, val clip: Path?, val fill: Int, val fillAlpha: Int, val stroke: Int?, val strokeAlpha: Int, val strokeWidth: Float)
  internal class Frame(val viewBox: FloatArray, val alpha: Int, val paths: List<FramePath>)

  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  // As react-native-svg draws a stroke: butt caps, miter joins, its miter limit scaled by density.
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.BUTT
    strokeJoin = Paint.Join.MITER
    strokeMiter = 4f * density
  }

  private fun fit(canvas: Canvas, viewBox: FloatArray, width: Float, height: Float) {
    if (viewBox[2] <= 0f || viewBox[3] <= 0f) return
    // xMidYMid meet, as an <Svg viewBox> fills its box.
    val scale = minOf(width / viewBox[2], height / viewBox[3])
    canvas.translate((width - viewBox[2] * scale) / 2f - viewBox[0] * scale, (height - viewBox[3] * scale) / 2f - viewBox[1] * scale)
    canvas.scale(scale, scale)
  }

  private fun drawPath(canvas: Canvas, d: Path, clip: Path?, fill: Int, fillAlpha: Int, stroke: Int?, strokeAlpha: Int, strokeWidth: Float) {
    val saved = canvas.save()
    if (clip != null) canvas.clipPath(clip)
    if (fillAlpha > 0) {
      fillPaint.color = fill
      fillPaint.alpha = fillAlpha
      canvas.drawPath(d, fillPaint)
    }
    if (stroke != null && strokeAlpha > 0 && strokeWidth > 0f) {
      strokePaint.color = stroke
      strokePaint.alpha = strokeAlpha
      strokePaint.strokeWidth = strokeWidth
      canvas.drawPath(d, strokePaint)
    }
    canvas.restoreToCount(saved)
  }

  /** Paints a grid frame inside the given rectangle at the canvas origin, preserving its transform. */
  fun draw(canvas: Canvas, loop: AvatarLoop, frame: Int, width: Float, height: Float) {
    val saved = canvas.save()
    fit(canvas, loop.viewBox, width, height)
    for (track in loop.tracks) {
      val opacity = track.opacity[frame]
      drawPath(
        canvas, track.d[frame], track.clip?.get(frame), track.fill, alpha(opacity * track.fillOpacity),
        track.stroke, alpha(opacity), track.strokeWidth,
      )
    }
    canvas.restoreToCount(saved)
  }

  internal fun draw(canvas: Canvas, shown: Frame, width: Float, height: Float) {
    val saved = canvas.save()
    // A group's opacity is one layer, as react-native-svg draws `<G opacity>`.
    if (shown.alpha < 255) canvas.saveLayerAlpha(0f, 0f, width, height, shown.alpha)
    fit(canvas, shown.viewBox, width, height)
    for (path in shown.paths) drawPath(canvas, path.d, path.clip, path.fill, path.fillAlpha, path.stroke, path.strokeAlpha, path.strokeWidth)
    canvas.restoreToCount(saved)
  }

  companion object {
    internal fun alpha(opacity: Float) = Math.round(255f * opacity).coerceIn(0, 255)
  }
}
