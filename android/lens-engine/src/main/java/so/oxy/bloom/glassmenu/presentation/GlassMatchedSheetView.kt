package so.oxy.bloom.glassmenu.presentation

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderNode
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import androidx.annotation.RequiresApi
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop
import so.oxy.bloom.glassmenu.motion.GlassMorphTuning
import so.oxy.bloom.glassmenu.motion.GlassMotion
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.glassmenu.render.GlassRenderer
import so.oxy.bloom.glassmenu.render.GlassSurfaceState
import kotlin.math.max
import kotlin.math.min

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class GlassMatchedSheetView(context: Context) : View(context), Choreographer.FrameCallback {
  private var sourceView: View? = null
  private var destinationView: View? = null

  private val endpointListener = object : OnAttachStateChangeListener {
    override fun onViewAttachedToWindow(v: View) = Unit
    override fun onViewDetachedFromWindow(v: View) {
      if (isAttachedToWindow) fail()
    }
  }

  fun setEndpoints(source: View, destination: View) {
    if (sourceView === source && destinationView === destination) return
    releasePresentation()
    sourceView = source
    destinationView = destination
    source.addOnAttachStateChangeListener(endpointListener)
    destination.addOnAttachStateChangeListener(endpointListener)
    failed = false
  }
  var expanded = true
  var dark = false
  var radius = 24f
  var originTint: Color = Color.valueOf(Color.BLACK)
  var sheetTint: Color = Color.valueOf(Color.BLACK)
  var onCaptured: () -> Unit = {}
  var onProgress: (Float) -> Unit = {}
  var onSettled: (Boolean) -> Unit = {}
  var onUnavailable: () -> Unit = {}
  private val density = resources.displayMetrics.density
  private val motion = GlassMotion()
  private val renderer by lazy { GlassRenderer(density, 2f * density) }
  private val surface = GlassSurfaceState()
  private val sourceRect = RectF()
  private val targetRect = RectF()
  private val limits = Rect()
  private val xy = IntArray(2)
  private val base = IntArray(2)
  private val offset = IntArray(2)
  private val sourceOutline = Path()
  private val sourceNode = RenderNode("BloomSheet.source").apply { clipToBounds = false }
  private val targetNode = RenderNode("BloomSheet.destination")
  private var source: View? = null
  private var target: View? = null
  private var sourceTransitionAlpha = 1f
  private var targetTransitionAlpha = 1f
  // The backdrop records its decor's ordinary children by reference. A material drawn inside
  // one of those children would make the display list sample itself on RenderThread. Only
  // this non-interactive direct decor child draws; the bound view owns the presentation.
  private val paintLayer = object : View(context) {
    init {
      isClickable = false
      isFocusable = false
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    override fun onDraw(canvas: Canvas) = drawPresentation(canvas)
  }
  private var page: GlassBackdrop? = null
  private val main = Handler(Looper.getMainLooper())
  // Back owns the optical frame until the caller accepts or cancels its close request.
  // The live sheet stays mounted for the complete interactive gesture on either host.
  private enum class BackPreview { Idle, Tracking, Committed }
  private var backPreview = BackPreview.Idle
  private var backProgress = 0f
  private var running = false
  private var captured = false
  private var awaitingFirstPaint = false
  private val notifyCaptured = Runnable { if (captured && isAttachedToWindow) onCaptured() }
  private var pending = false
  private var preparingSince = 0L
  private var failed = false
  private var lastFrame = 0L
  private var progress = -1f

  init {
    setWillNotDraw(true)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    prepare()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (running) retarget() else prepare()
  }

  fun beginBackProgress() {
    if (backPreview != BackPreview.Idle || !expanded || failed || !isAttachedToWindow) return
    backPreview = BackPreview.Tracking
    backProgress = 0f
    if (sourceView == null || destinationView == null) return
    removeCallbacks(prepareFrame)
    prepareFrame.run()
  }

  fun updateBackProgress(progress: Float) {
    if (backPreview != BackPreview.Tracking) return
    backProgress = progress.coerceIn(0f, 1f)
    if (motion.scrubbing) renderBackProgress()
  }

  fun commitBackProgress() {
    if (backPreview == BackPreview.Tracking) backPreview = BackPreview.Committed
  }

  fun cancelBackProgress() {
    if (backPreview == BackPreview.Idle) return
    releaseBackProgress(false)
  }

  private fun releaseBackProgress(commit: Boolean) {
    backPreview = BackPreview.Idle
    if (motion.scrubbing) {
      motion.endScrub(commit)
      lastFrame = 0L
      scheduleFrame()
    } else prepare()
  }

  private fun renderBackProgress() {
    motion.scrubTo(backProgress)
    reportProgress(motion.frame.contentProgress.coerceIn(0f, 1f))
    paintLayer.invalidate()
  }

  fun prepare() {
    if (!isAttachedToWindow || failed || pending || sourceView == null || destinationView == null) return
    if (backPreview != BackPreview.Idle) {
      if (!expanded) {
        releaseBackProgress(true)
        return
      }
      if (motion.scrubbing) return
    } else if (captured && expanded == motion.expanded) return
    pending = true
    postOnAnimation(prepareFrame)
  }

  private val prepareFrame = Runnable {
    pending = false
    if (!isAttachedToWindow || failed) return@Runnable
    val root = rootView as? ViewGroup ?: return@Runnable fail()
    val button = sourceView
    val sheet = destinationView
    if (button == null || sheet == null || button.width <= 0 || sheet.width <= 0 || sheet.height <= 0 || width <= 0 || !isHardwareAccelerated) {
      val now = android.os.SystemClock.uptimeMillis()
      if (preparingSince == 0L) preparingSince = now
      if (now - preparingSince < 250L) prepare() else fail()
      return@Runnable
    }
    preparingSince = 0L
    if (!button.isAttachedToWindow || !sheet.isAttachedToWindow) return@Runnable fail()
    if (!captured) {
      sourceTransitionAlpha = button.transitionAlpha
      targetTransitionAlpha = sheet.transitionAlpha
    }
    source = button
    target = sheet
    val pageRoot = (button.rootView as? ViewGroup) ?: root
    pageRoot.getLocationOnScreen(base)
    limits.set(0, 0, pageRoot.width, pageRoot.height)
    boundsOf(button, sourceRect)
    boundsOf(sheet, targetRect)
    if (!captured) {
      motion.initialize(sourceRect, targetRect, radius * density, density, sourceRect, false, GlassMorphTuning(null, null))
    } else {
      motion.updateSource(sourceRect, sourceRect)
      motion.updateTarget(targetRect, radius * density)
    }
    record(sourceNode, button)
    record(targetNode, sheet)
    surface.dark = dark
    surface.config = GlassMenuConfigRecord(tintColor = sheetTint)
    surface.trigger = GlassTriggerConfigRecord(tintColor = originTint)
    surface.captureBounds.set(sourceRect)
    surface.captureBounds.union(targetRect)
    surface.captureBounds.inset(-48f * density, -48f * density)
    surface.lockedFieldStep = max(5f * density, max(surface.captureBounds.width(), surface.captureBounds.height()) / 64f)
    if (page == null) {
      if (paintLayer.parent !== root) {
        (paintLayer.parent as? ViewGroup)?.removeView(paintLayer)
        root.addView(paintLayer, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      }
      page = GlassBackdrop.forRoot(pageRoot).also { backdrop ->
        backdrop.register(paintLayer) { if (dark) Color.BLACK else Color.WHITE }
      }
    }
    // Handoff in the same UI traversal. Both living layouts remain available to Fabric, IME and TalkBack.
    val initial = !captured
    captured = true
    running = true
    if (initial && expanded && backPreview == BackPreview.Idle) awaitingFirstPaint = true
    if (!awaitingFirstPaint) {
      button.transitionAlpha = 0f
      sheet.transitionAlpha = 0f
      if (initial) onCaptured()
    }
    if (!running || !isAttachedToWindow) return@Runnable
    if (backPreview != BackPreview.Idle) {
      Choreographer.getInstance().removeFrameCallback(this)
      motion.retarget(false)
      motion.beginScrub()
      renderBackProgress()
      return@Runnable
    }
    motion.retarget(expanded)
    lastFrame = 0L
    scheduleFrame()
    paintLayer.invalidate()
  }

  private fun retarget() {
    if (!captured) return
    target?.let { boundsOf(it, targetRect) }
    source?.let { boundsOf(it, sourceRect) }
    motion.updateTarget(targetRect, radius * density)
    motion.updateSource(sourceRect, sourceRect)
  }

  private fun boundsOf(view: View, out: RectF) {
    view.getLocationOnScreen(xy)
    val x = (xy[0] - base[0]).toFloat()
    val y = (xy[1] - base[1]).toFloat()
    out.set(x, y, x + view.width, y + view.height)
  }

  private fun record(node: RenderNode, view: View) {
    node.setPosition(0, 0, view.width, view.height)
    val canvas = node.beginRecording(view.width, view.height)
    try { view.draw(canvas) } finally { node.endRecording() }
    node.pivotX = 0f
    node.pivotY = 0f
  }

  private fun scheduleFrame() {
    Choreographer.getInstance().removeFrameCallback(this)
    Choreographer.getInstance().postFrameCallback(this)
  }

  private fun reportProgress(next: Float) {
    if (next != progress) {
      progress = next
      onProgress(next)
    }
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running || motion.scrubbing) return
    // Layout/measurement of a modal window can precede its first drawn buffer.
    // Keep the spring at its source pose until the replacement can actually paint it.
    if (awaitingFirstPaint) { paintLayer.invalidate(); return }
    val elapsed = if (lastFrame == 0L) 0f else (frameTimeNanos - lastFrame) / 1_000_000_000f
    lastFrame = frameTimeNanos
    val done = motion.advanceBy(elapsed)
    val next = if (done) { if (expanded) 1f else 0f } else motion.frame.contentProgress.coerceIn(0f, 1f)
    reportProgress(next)
    if (done) {
      running = false
      if (expanded) {
        target?.alpha = 1f
        target?.transitionAlpha = targetTransitionAlpha
      } else source?.transitionAlpha = sourceTransitionAlpha
      clearPaint()
      onSettled(expanded)
    } else scheduleFrame()
    paintLayer.invalidate()
  }

  private fun drawPresentation(canvas: Canvas) {
    val backdrop = page ?: return
    if (!running || GlassBackdrop.recording || !canvas.isHardwareAccelerated) return
    if (awaitingFirstPaint) {
      // Hand both display lists to RenderThread in the traversal that records the
      // replacement. Hiding the live origin when scheduling that traversal leaves a gap.
      awaitingFirstPaint = false
      source?.transitionAlpha = 0f
      target?.transitionAlpha = 0f
      main.post(notifyCaptured)
      lastFrame = 0L
      if (!motion.scrubbing) scheduleFrame()
    }
    val frame = motion.frame
    surface.incoming.set(frame.bounds)
    surface.radiusX = frame.radiusX
    surface.radiusY = frame.radiusY
    surface.hasSource = true
    surface.source.set(frame.sourceLobe)
    surface.sourceRadius = min(surface.source.width(), surface.source.height()) * .5f
    surface.smoothing = frame.smoothing
    surface.lensAmount = frame.lensAmount
    surface.lensHeight = frame.lensHeight
    surface.materialProgress = frame.contentProgress
    val save = canvas.save()
    paintLayer.getLocationOnScreen(offset)
    canvas.translate((base[0] - offset[0]).toFloat(), (base[1] - offset[1]).toFloat())
    try {
      renderer.prepare(surface)
      place(sourceNode, surface.source, frame.sourceZoom, frame.sourceOpacity)
      if (sourceNode.alpha > 0f) {
        // A source can draw beyond its measured control (for example an animated light).
        // Only its exterior belongs behind the glass. Its label and face stay in the
        // refracted foreground and the incoming sheet still clips its own contents.
        val exterior = canvas.save()
        sourceOutline.rewind()
        sourceOutline.addRoundRect(surface.source, surface.sourceRadius, surface.sourceRadius, Path.Direction.CW)
        canvas.clipOutPath(sourceOutline)
        canvas.drawRenderNode(sourceNode)
        canvas.restoreToCount(exterior)
      }
      renderer.drawGlass(canvas, backdrop, surface, limits)
      place(targetNode, surface.incoming, frame.contentZoom, min(frame.rowsOpacity, frame.contentProgress))
      renderer.drawForeground(canvas, surface, true, frame.portalBlur) { c ->
        if (sourceNode.alpha > 0f) c.drawRenderNode(sourceNode)
        if (targetNode.alpha > 0f) c.drawRenderNode(targetNode)
      }
    } finally { canvas.restoreToCount(save) }
  }

  private fun place(node: RenderNode, rect: RectF, zoom: Float, alpha: Float) {
    node.scaleX = rect.width() / node.width.coerceAtLeast(1) * zoom
    node.scaleY = rect.height() / node.height.coerceAtLeast(1) * zoom
    node.translationX = rect.left + rect.width() * .5f * (1f - zoom)
    node.translationY = rect.top + rect.height() * .5f * (1f - zoom)
    node.alpha = alpha.coerceIn(0f, 1f)
  }

  private fun clearPaint() {
    page?.let {
      it.unregister(paintLayer)
      renderer.release()
    }
    page = null
    // Detaching an endpoint can release a transition while DecorView is iterating its
    // children in dispatchDetachedFromWindow. Remove the inert painter after that walk.
    (paintLayer.parent as? ViewGroup)?.let { parent ->
      paintLayer.invalidate()
      main.post { if (page == null && paintLayer.parent === parent) parent.removeView(paintLayer) }
    }
    sourceNode.discardDisplayList()
    targetNode.discardDisplayList()
  }

  private fun releasePresentation() {
    removeCallbacks(prepareFrame)
    main.removeCallbacks(notifyCaptured)
    awaitingFirstPaint = false
    Choreographer.getInstance().removeFrameCallback(this)
    sourceView?.removeOnAttachStateChangeListener(endpointListener)
    destinationView?.removeOnAttachStateChangeListener(endpointListener)
    source?.transitionAlpha = sourceTransitionAlpha
    target?.transitionAlpha = targetTransitionAlpha
    // The destination starts hidden while its representation is being captured.
    target?.alpha = 1f
    clearPaint()
    source = null
    target = null
    sourceView = null
    destinationView = null
    captured = false
    pending = false
    running = false
    backPreview = BackPreview.Idle
    if (motion.scrubbing) motion.endScrub(false)
    preparingSince = 0L
    lastFrame = 0L
    progress = -1f
    paintLayer.invalidate()
  }

  private fun fail() {
    if (failed) return
    failed = true
    releasePresentation()
    onUnavailable()
  }

  override fun onDetachedFromWindow() {
    releasePresentation()
    super.onDetachedFromWindow()
  }
}
