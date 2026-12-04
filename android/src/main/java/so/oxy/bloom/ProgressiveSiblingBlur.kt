package so.oxy.bloom

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.graphics.RenderNode
import android.graphics.RenderEffect
import android.content.Context
import android.graphics.BlendMode
import android.graphics.Matrix
import android.graphics.RectF
import android.graphics.LinearGradient
import android.graphics.Shader
import android.os.Build
import android.view.View
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import so.oxy.bloom.glassmenu.backdrop.ReadingContent
import so.oxy.bloom.glassmenu.backdrop.SiblingLensBackdrop
import kotlin.math.ceil

/** A clipped blur of screen content, allocated only for a visible optical edge. */
@RequiresApi(Build.VERSION_CODES.S)
internal class ProgressiveSiblingBlur(context: Context) : View(context), ViewTreeObserver.OnPreDrawListener {
  var fromBottom = false
    set(value) {
      if (field == value) return
      forgetEdge()
      field = value
      invalidate()
    }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(this)
    refreshSource()
  }

  override fun onDetachedFromWindow() {
    if (viewTreeObserver.isAlive) viewTreeObserver.removeOnPreDrawListener(this)
    release()
    super.onDetachedFromWindow()
  }

  private var readingHost: View? = null
  private val map = Matrix()
  private val mapArea = RectF()
  private val readingArea = Rect()

  override fun onPreDraw(): Boolean {
    val old = readingHost
    val host = if (old != null && old.id == sourceId && old.rootView === rootView) old
      else rootView.findViewById<View>(sourceId)?.takeIf { it is ReadingContent }
    if (host !== old) { forgetEdge(); readingHost = host }
    if (host is ReadingContent && host.isAttachedToWindow) {
      map.reset()
      transformMatrixToGlobal(map)
      host.transformMatrixToLocal(map)
      mapArea.set(0f, 0f, width.toFloat(), height.toFloat())
      map.mapRect(mapArea)
      mapArea.roundOut(readingArea)
      var shown = if (isShown && radius > 0) 1f else 0f
      var ancestor: View? = this
      while (shown > 0f && ancestor != null) {
        shown *= ancestor.alpha
        ancestor = ancestor.parent as? View
      }
      if (host.readingEdges.set(this, fromBottom, readingArea,
          (ProgressiveEdgeRamp.lengthDp * resources.displayMetrics.density).toInt(), shown)) {
        host.invalidate()
        invalidate()
      }
    }
    return true
  }

  private fun forgetEdge() {
    val host = readingHost
    if (host is ReadingContent && host.readingEdges.remove(this, fromBottom)) host.invalidate()
    readingHost = null
  }


  var sourceId: Int = View.NO_ID
    set(value) {
      if (field == value) return
      field = value
      refreshSource()
    }
  var underlayId: Int = View.NO_ID
    set(value) {
      if (field == value) return
      field = value
      refreshSource()
    }
  var radius: Float = 0f
    set(value) {
      if (field == value) return
      field = value
      invalidate()
    }
  private var source: SiblingLensBackdrop? = null
  private val filtered = RenderNode("Bloom.edge.filter")
  private val recordedBounds = Rect()
  private var recordedSource: RenderNode? = null
  private var recordedScale = 0
  private var filteredRadius = -1f
  private var maskHeight = -1
  private var maskFromBottom = false
  private var maskTransition = false

  private val area = Rect()

  private fun refreshSource() {
    release()
    if ((sourceId != View.NO_ID || underlayId != View.NO_ID) && isAttachedToWindow)
      source = SiblingLensBackdrop(this, sourceId, ::invalidate, underlayId.takeIf { it != View.NO_ID })
    invalidate()
  }

  private fun release() {
    forgetEdge()
    source?.release()
    source = null
    filtered.discardDisplayList()
    recordedSource = null
  }

  override fun onDraw(canvas: Canvas) {
    if (canvas.isHardwareAccelerated && width > 0 && height > 0 && radius > 0f) {
      val sibling = source
      // The convolution reads beyond the band. Crop at the real window edge so CLAMP
      // repeats the scene's edge pixel, including when the band sits in a nested panel.
      val margin = ceil(radius * 3f).toInt()
      // The reading layer already reveals the actual wallpaper under the controls.
      // Filter only its transition. The status/navigation area incurs no convolution.
      val transition = readingHost != null
      val length = minOf(height, kotlin.math.ceil(ProgressiveEdgeRamp.lengthDp * resources.displayMetrics.density).toInt())
      val start = if (transition && !fromBottom) height - length else 0
      val end = if (transition && fromBottom) length else height
      area.set(-margin, start - margin, width + margin, end + margin)
      if (sibling != null && sibling.intersectSource(area)) {
        val node = sibling.sample(area, Color.TRANSPARENT)
        if (node != null) {
          val band = canvas.save()
          canvas.clipRect(0, start, width, end)
          drawFiltered(canvas, node, transition)
          canvas.restoreToCount(band)
        }
      }
    }
  }
  private fun drawFiltered(canvas: Canvas, sourceNode: RenderNode, transition: Boolean) {
    // A blurred signal contains little high-frequency detail. Retain the original
    // scene at its true coordinates, and run the convolution on a smaller target.
    val scale = when {
      radius >= 24f -> 4
      radius >= 12f -> 2
      else -> 1
    }
    val geometryChanged = recordedScale != scale || recordedBounds != area
    if (geometryChanged || recordedSource !== sourceNode || !filtered.hasDisplayList()) {
      recordedScale = scale
      recordedBounds.set(area)
      recordedSource = sourceNode
      val sampleWidth = (area.width() + scale - 1) / scale
      val sampleHeight = (area.height() + scale - 1) / scale
      filtered.setPosition(0, 0, sampleWidth, sampleHeight)
      val sample = filtered.beginRecording(sampleWidth, sampleHeight)
      try {
        sample.scale(1f / scale, 1f / scale)
        sample.translate(-area.left.toFloat(), -area.top.toFloat())
        sample.drawRenderNode(sourceNode)
      } finally { filtered.endRecording() }
    }
    if (geometryChanged || filteredRadius != radius || maskFromBottom != fromBottom || maskHeight != height || maskTransition != transition) {
      filteredRadius = radius
      maskFromBottom = fromBottom
      maskHeight = height
      maskTransition = transition
      val near = -area.top.toFloat() / scale
      val far = (height - area.top).toFloat() / scale
      val length = minOf(height.toFloat(), ProgressiveEdgeRamp.lengthDp * resources.displayMetrics.density) / scale
      val end = if (fromBottom) near else far
      val start = if (fromBottom) end + length else end - length
      val mask = LinearGradient(0f, start, 0f, end,
        if (transition) ProgressiveEdgeRamp.transitionColors else ProgressiveEdgeRamp.colors, ProgressiveEdgeRamp.stops, Shader.TileMode.CLAMP)
      val blur = RenderEffect.createBlurEffect(radius / scale, radius / scale, Shader.TileMode.CLAMP)
      filtered.setRenderEffect(RenderEffect.createBlendModeEffect(blur, RenderEffect.createShaderEffect(mask), BlendMode.DST_IN))
    }
    val restore = canvas.save()
    canvas.translate(area.left.toFloat(), area.top.toFloat())
    canvas.scale(scale.toFloat(), scale.toFloat())
    canvas.drawRenderNode(filtered)
    canvas.restoreToCount(restore)
  }

}
