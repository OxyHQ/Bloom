package so.oxy.bloom.glassmenu

import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderNode
import android.os.Build
import android.os.SystemClock
import android.os.Trace
import android.view.ViewConfiguration
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import androidx.annotation.RequiresApi
import com.facebook.react.R
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop
import so.oxy.bloom.glassmenu.motion.GlassGroup
import so.oxy.bloom.glassmenu.motion.GlassJelly
import so.oxy.bloom.glassmenu.overlay.GlassDevGuard
import so.oxy.bloom.glassmenu.overlay.GlassMenuOverlay
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassMemberRecord
import so.oxy.bloom.glassmenu.records.GlassMenuItemRecord
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.glassmenu.render.GlassRenderer
import so.oxy.bloom.glassmenu.render.GlassSurfaceState
import so.oxy.bloom.glassmenu.backdrop.SiblingLensBackdrop
import so.oxy.bloom.glassmenu.render.SharedStills
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.min

open class GlassMenuAndroidView(context: Context, appContext: AppContext) : ExpoView(context, appContext), GlassBackdrop.OffPage {
  private val onItemSelect by EventDispatcher<Map<String, Any?>>()
  private val onMenuOpenChange by EventDispatcher<Map<String, Any?>>()
  private val onMenuClosed by EventDispatcher<Map<String, Any?>>()

  // A decorative surface shares the resting material. It never joins a window overlay or takes touches.
  protected open val paintOnly: Boolean get() = false

  private var overlay: GlassMenuOverlay? = null
  private var glassRenderer: Any? = null
  private var contentNode: Any? = null
  private var menuActive = false
  private val density = resources.displayMetrics.density
  internal val jelly = GlassJelly()
  private var pressX = 0f
  private var pressY = 0f
  private var pressTime = 0L
  internal val placement = RectF()
  internal val placementClip = Rect()
  internal var placementAlpha = -1f
  internal var triggerConfig = GlassTriggerConfigRecord()
    set(value) {
      field = value
      refreshDrawing()
    }
  internal var config = GlassMenuConfigRecord()
    set(value) {
      field = value
      refreshDrawing()
    }

  internal val surfaceState = GlassSurfaceState()
  internal var items: List<GlassMenuItemRecord> = emptyList()
    set(value) {
      field = value
      overlay?.menuSession?.takeIf { it.anchor === this }?.refreshItems()
      openWhenReady()
    }
  // An open the owner asks for together with the rows it opens with (rows built by the press that opens it, or rows
  // swapped in for it): while set, the view opens itself, once, as soon as it has rows and is laid out, since a call
  // to `open` could arrive before the rows do. Set false, it opens again the next time it is set.
  internal var openWithItems = false
    set(value) {
      field = value
      if (!value) {
        removeCallbacks(deferredOpen)
        openedWithItems = false
      }
      openWhenReady()
    }
  private var openedWithItems = false
  private val deferredOpen = Runnable { if (openWithItems) open(null, null, null, null) }
  internal var glass = true
    set(value) {
      field = value
      refreshDrawing()
    }
  // Morph from the trigger without glass: a glass trigger always morphs (its glass is the origin); a plain trigger
  // morphs only when this is set. The plain trigger is drawn by the hierarchy at rest and by the session while open.
  internal var morph = true
    set(value) {
      field = value
      overlay?.invalidate()
    }
  // The session takes the trigger as its origin (a lobe with glass, the tint and radius of the trigger) when true.
  internal val morphs get() = glass || morph
  internal var cornerRadius: Float? = null
    set(value) {
      field = value
      refreshDrawing()
    }
  internal var physicalCorners: List<Float>? = null
    set(value) {
      field = value?.takeIf { it.size == 4 }?.map { it.coerceAtLeast(0f) * density }
      refreshDrawing()
    }
  internal var colorScheme = "auto"
    set(value) {
      field = value
      refreshDrawing()
    }
  // The colour the trigger sits on. Set, the view draws its own lens at rest, in its place in the view hierarchy (so
  // a trigger in a scroll is clipped and stacked as the content it belongs to, under the bars), against that colour:
  // at rest the shared still of its look (SharedStills: one texture for every trigger that looks the same, no layer
  // of its own), and while pressed its live lens in a compositing layer. The window overlay draws the
  // lens only while the menu is open: the session starts from the same base. A live lens inside the hierarchy cannot
  // sample the window backdrop (the backdrop records the page, which would hold the lens: a RenderNode cycle).
  internal var restBackdrop: Int? = null
    set(value) {
      field = value
      restRecorded = false
      refreshDrawing()
    }
  internal var backdropTargetId: Int? = null
    set(value) {
      if (field == value) return
      field = value
      if (supportsGlass) updateBackdropTarget()
    }
  internal var backdropUnderlayId: Int? = null
    set(value) {
      if (field == value) return
      field = value
      if (supportsGlass) updateBackdropTarget()
    }
  private var siblingBackdrop: Any? = null
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun updateBackdropTarget() {
    (siblingBackdrop as? SiblingLensBackdrop)?.release()
    restLook?.let { SharedStills.release(it) }
    restLook = null
    siblingBackdrop = backdropTargetId?.takeIf { isAttachedToWindow }?.let { id ->
      SiblingLensBackdrop(this, id, ::refreshDrawing, backdropUnderlayId)
    }
    refreshDrawing()
  }
  internal val inPlace get() = restBackdrop != null
  private var restRenderer: Any? = null
  private var restNode: Any? = null
  private var restRecorded = false
  // The look of the resting lens, the key of its shared still.
  private var restLook: RestLook? = null
  private val restRect = RectF()
  private val restLimits = Rect()
  // A tap on the view opens its menu right there, on the UI thread, with no round trip to JS: the menu is the view's
  // own (not one of several in a group, which their own presses open). Only with rows: a menu whose rows are built
  // by its press is opened by its owner as they arrive (openWithItems). The owner's own press handler may still
  // call `open`, which finds the menu open and does nothing.
  internal var openOnTap = false
  private var tapping = false
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  // A group of glasses on this base (GlassGroup): the base draws each member's glass, not its own rect. Null: one glass.
  internal val group = GlassGroup()
  internal var members: List<GlassMemberRecord>? = null
    set(value) {
      field = value
      group.setRecords(value)
      if (value != null) {
        restLook?.let { SharedStills.release(it) }
        restLook = null
      }
      refreshDrawing()
    }
  // The distance in points within which a group's glasses blend into one another.
  internal var blend = 0f
    set(value) {
      field = value
      group.blend = value
      refreshDrawing()
    }
  internal var menuWidth: Float? = null
  internal var fontFamily: String? = null
  // Vertical extent of the content to keep visible, measured outward from this
  // trigger in dp. Its own bounds remain the source of the Lens animation.
  var anchorClearanceAbove: Float? = null
  var anchorClearanceBelow: Float? = null
  internal var alignment = "auto"

  private val supportsGlass get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

  internal val drawsGlass get() = glass && supportsGlass

  private val overlayDrawsChildren get() = supportsGlass && overlay != null && ((glass && !inPlace) || menuActive)

  // Drawn by the overlay, the view's lens and content are not part of the page the glass samples.
  override val offPage get() = overlayDrawsChildren

  // The lens this view draws in its own place: at rest, when it sits in the hierarchy (restBackdrop).
  private val drawsRestInPlace get() = inPlace && drawsGlass && !menuActive

  init {
    setWillNotDraw(false)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (supportsGlass && backdropTargetId != null) updateBackdropTarget()
    if (paintOnly) return
    val root = rootView as? ViewGroup ?: return
    overlay = GlassMenuOverlay.obtain(root).also { it.register(this) }
    if (drawsGlass && !inPlace) GlassDevGuard.warnIfInOverscrollScroll(this)
    refreshDrawing()
    openWhenReady()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    restRecorded = false
    openWhenReady()
  }

  private fun openWhenReady() {
    if (!openWithItems || openedWithItems || overlay == null || items.isEmpty() || width == 0 || height == 0) return
    openedWithItems = true
    // After the rest of this layout pass, so the anchor is measured where it ends up.
    post(deferredOpen)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(deferredOpen)
    overlay?.unregister(this)
    overlay = null
    openedWithItems = false
    menuActive = false
    if (supportsGlass) releaseGraphics()
    super.onDetachedFromWindow()
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun releaseGraphics() {
    (siblingBackdrop as? SiblingLensBackdrop)?.release()
    siblingBackdrop = null
    (glassRenderer as? GlassRenderer)?.release()
    glassRenderer = null
    (restRenderer as? GlassRenderer)?.release()
    restRenderer = null
    (restNode as? RenderNode)?.discardDisplayList()
    restNode = null
    restLook?.let { SharedStills.release(it) }
    restLook = null
    restRecorded = false
    (contentNode as? RenderNode)?.discardDisplayList()
    contentNode = null
  }

  private fun refreshDrawing() {
    restRecorded = false
    invalidate()
    overlay?.invalidate()
  }

  // The window measures members and advances their springs and the press animation on the same frame.
  internal fun redrawInPlace() {
    if (!drawsRestInPlace) return
    restRecorded = false
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (supportsGlass && drawsRestInPlace && canvas.isHardwareAccelerated) drawRestInPlace(canvas)
  }

  // The resting lens, as the overlay draws a resting trigger (drawRestingAnchor), in this view's coordinates and
  // against the colour it sits on. At rest the shared still of its look; pressed, recorded into a compositing layer,
  // again only when its shape, colour or press changes.
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun drawRestInPlace(canvas: Canvas) {
    if (width == 0 || height == 0) return
    // A shared still is keyed by one shape. A group records its measured member shapes locally.
    if (siblingBackdrop == null && !group.isGroup && jelly.isSettled && drawRestStill(canvas)) return
    val renderer = restingRenderer()
    val node = restNode as? RenderNode ?: RenderNode("GlassMenu.restInPlace").also {
      it.setUseCompositingLayer(true, null)
      restNode = it
    }
    // Recorded again when hwui dropped its display list (the window stopped while it was pressed).
    if (!restRecorded || !node.hasDisplayList()) {
      prepareRest()
      node.setPosition(restLimits)
      val recording = node.beginRecording(restLimits.width(), restLimits.height())
      recording.translate(-restLimits.left.toFloat(), -restLimits.top.toFloat())
      if (group.place(surfaceState.members, surfaceState.incoming, width, height, density)) {
        renderer.prepare(surfaceState)
        val fill = restBackdrop ?: 0
        val sample = (siblingBackdrop as? SiblingLensBackdrop)?.sample(restLimits, fill)
        if (sample != null) renderer.drawGlass(recording, sample, surfaceState, restLimits)
        else renderer.drawOnColor(recording, fill, surfaceState, restLimits)
      }
      node.endRecording()
      restRecorded = !renderer.warmPipelines(canvas)
      if (!restRecorded) postInvalidateOnAnimation()
    }
    canvas.drawRenderNode(node)
  }

  // The settled lens: the still of its look, shared with every trigger that looks the same. False until it has
  // arrived (the view is invalidated then); the live lens is drawn meanwhile.
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun drawRestStill(canvas: Canvas): Boolean {
    prepareRest()
    val state = surfaceState
    val look = RestLook(
      restLimits.width(), restLimits.height(), state.radiusX, physicalCorners, restBackdrop ?: 0, state.dark, density,
      config.blur, config.tintColor?.toArgb(), config.tintOpacity, config.saturation, config.refraction, config.rim,
      triggerConfig.blur, triggerConfig.tintColor?.toArgb(), triggerConfig.tintOpacity, triggerConfig.saturation,
      triggerConfig.refraction, triggerConfig.rim,
    )
    if (look != restLook) {
      restLook?.let { SharedStills.release(it) }
      restLook = look
      val limits = Rect(restLimits)
      SharedStills.acquire(look, limits.width(), limits.height()) { recording ->
        recording.translate(-limits.left.toFloat(), -limits.top.toFloat())
        val renderer = restingRenderer()
        renderer.prepare(state)
        renderer.drawOnColor(recording, look.fill, state, limits)
      }
    }
    val still = SharedStills.bitmap(look, this) ?: return false
    if (restNode != null) {
      (restNode as RenderNode).discardDisplayList()
      restNode = null
      restRecorded = false
    }
    canvas.drawBitmap(still, restLimits.left.toFloat(), restLimits.top.toFloat(), null)
    if (paintOnly) {
      // Once the still is ready, a card owns only its share of the texture, not three RuntimeShaders.
      (restRenderer as? GlassRenderer)?.release()
      restRenderer = null
    } else if (restingRenderer().warmPipelines(canvas)) postInvalidateOnAnimation()
    return true
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun restingRenderer(): GlassRenderer =
    restRenderer as? GlassRenderer ?: newRenderer(density).also { restRenderer = it }

  // The resting lens's limits and state, in this view's coordinates, and the fill it samples.
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun prepareRest() {
    val pad = (RestCaptureMargin + RestGuard) * density
    restLimits.set(-pad.toInt(), -pad.toInt(), width + pad.toInt(), height + pad.toInt())
    val state = surfaceState
    restRect.set(0f, 0f, width.toFloat(), height.toFloat())
    state.incoming.set(restRect)
    state.captureBounds.set(restRect)
    state.captureBounds.inset(-RestCaptureMargin * density, -RestCaptureMargin * density)
    state.lockedFieldStep = 0f
    jelly.deformControl(state.incoming, density, triggerConfig.jelly)
    val radius = cornerRadiusPx(state.incoming)
    state.radiusX = radius
    state.radiusY = radius
    state.physicalCorners = physicalCorners
    state.hasSource = false
    state.members.clear()
    state.smoothing = 0f
    state.lensHeight = 0f
    state.lensAmount = 0f
    state.materialProgress = 0f
    state.surfaceOpacity = 1f
    state.dark = isDark()
    state.config = config
    state.trigger = triggerConfig
    applyLight(state, restRect, 1f)
  }

  // What the resting lens drawn in place looks like: its size, shape, fill, scheme and material. Triggers that agree
  // on all of it draw the same pixels, so they share one still.
  private data class RestLook(
    val width: Int, val height: Int, val radius: Float, val corners: List<Float>?, val fill: Int, val dark: Boolean, val density: Float,
    val blur: Float, val tint: Int?, val tintOpacity: Float?, val saturation: Float, val refraction: Float, val rim: Float,
    val triggerBlur: Float, val triggerTint: Int?, val triggerTintOpacity: Float?, val triggerSaturation: Float,
    val triggerRefraction: Float, val triggerRim: Float,
  )

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (paintOnly) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        pressX = event.x
        pressY = event.y
        pressTime = SystemClock.uptimeMillis()
        tapping = openOnTap && items.isNotEmpty()
      }
      MotionEvent.ACTION_MOVE ->
        if (abs(event.x - pressX) > touchSlop || abs(event.y - pressY) > touchSlop) tapping = false
      MotionEvent.ACTION_CANCEL -> tapping = false
      MotionEvent.ACTION_UP -> if (tapping) {
        tapping = false
        val inside = event.x >= 0f && event.y >= 0f && event.x <= width && event.y <= height
        if (inside && SystemClock.uptimeMillis() - pressTime < ViewConfiguration.getLongPressTimeout()) {
          open(null, null, null, null)
        }
      }
    }
    if (drawsGlass) {
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          jelly.down(event.x, event.y)
          overlay?.requestFrame()
        }
        MotionEvent.ACTION_MOVE -> {
          jelly.move(event.x, event.y)
          overlay?.requestFrame()
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          jelly.release()
          overlay?.requestFrame()
        }
      }
    }
    return super.dispatchTouchEvent(event)
  }

  internal fun applyLight(state: GlassSurfaceState, origin: RectF, opacity: Float) {
    val glow = jelly.glowValue * opacity * triggerConfig.shine
    state.pressX = origin.left + jelly.lightPositionX
    state.pressY = origin.top + jelly.lightPositionY
    state.pressRadius = LightRadius * density
    state.poolGain = LightPool * glow
    state.pressLift = LightLift * glow
    state.rimLift = LightRimLift * glow
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit

  private fun iconHost(): ViewGroup? {
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      if (child.getTag(R.id.view_tag_native_id) == IconHostId) return child as? ViewGroup
    }
    return null
  }

  internal fun iconView(slot: Int): View? = iconHost()?.getChildAt(slot)

  // Set when a view inside redrew while the overlay draws this view's content: the overlay records the content again
  // before the next frame (refreshContent).
  internal var contentStale = false

  // Content the overlay draws is not in the page, so a view inside that redraws (an animated avatar in a header
  // trigger) marks nothing in the page: the overlay records the content again and the window draws a frame. Marked up
  // the page, every view above it took the change as its own, and a parent that redraws itself for a child that did
  // (Compose's interop holder: the pager's page) drew its whole page again, a damage of the whole window, on every
  // frame of the child.
  override fun onDescendantInvalidated(child: View, target: View) {
    if (overlayDrawsChildren && overlay?.takeContent(this, target) == true) {
      contentStale = true
      return
    }
    super.onDescendantInvalidated(child, target)
  }

  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    if (child.getTag(R.id.view_tag_native_id) == IconHostId) return false
    return super.drawChild(canvas, child, drawingTime)
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (overlayDrawsChildren) return
    if (!drawsRestInPlace || jelly.isSettled) {
      super.dispatchDraw(canvas)
      return
    }
    // Pressed, the content follows the lens's jelly, as the overlay scales a resting trigger's content.
    val shape = surfaceState.incoming
    val save = canvas.save()
    canvas.translate(shape.left, shape.top)
    canvas.scale(shape.width() / width, shape.height() / height)
    super.dispatchDraw(canvas)
    canvas.restoreToCount(save)
  }

  // The content again, into the node the overlay already draws, with the node's placement kept: content that redrew
  // (a trigger drawn by the overlay keeps it out of the page, dispatchDraw) reaches the screen without the overlay
  // recording anything else.
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  internal fun refreshContent() {
    contentStale = false
    val node = contentNode as? RenderNode ?: return
    val recording = node.beginRecording(width, height)
    super.dispatchDraw(recording)
    node.endRecording()
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  internal fun recordContent(): RenderNode {
    val node = contentNode as? RenderNode ?: RenderNode("GlassMenu.trigger").also { contentNode = it }
    node.setPosition(0, 0, width, height)
    node.setPivotX(0f)
    node.setPivotY(0f)
    node.setScaleX(1f)
    node.setScaleY(1f)
    node.setTranslationX(0f)
    node.setTranslationY(0f)
    node.setRenderEffect(null)
    contentStale = false
    val recording = node.beginRecording(width, height)
    super.dispatchDraw(recording)
    node.endRecording()
    return node
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  internal fun renderer(pixelDensity: Float): GlassRenderer =
    glassRenderer as? GlassRenderer ?: GlassRenderer(pixelDensity, pixelDensity * FieldStep).also { glassRenderer = it }

  // A separate renderer for each stacked panel: a renderer records into its own shared RenderNodes, so two
  // panels drawn from one renderer in the same frame would overwrite each other's recordings.
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  internal fun newRenderer(pixelDensity: Float): GlassRenderer = GlassRenderer(pixelDensity, pixelDensity * FieldStep)

  internal fun isDark(): Boolean = when (colorScheme) {
    "dark" -> true
    "light" -> false
    else -> resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
  }

  internal fun cornerRadiusPx(bounds: RectF): Float {
    val capsule = min(bounds.width(), bounds.height()) / 2f
    return min(cornerRadius?.times(density) ?: capsule, capsule)
  }

  internal fun effectiveAlpha(): Float {
    var result = 1f
    var current: View? = this
    while (current != null) {
      result *= current.alpha
      current = current.parent as? View
    }
    return result
  }

  fun open(x: Double?, y: Double?, width: Double?, height: Double?) {
    val target = overlay ?: return
    if (items.isEmpty() || this.width == 0 || this.height == 0) return
    if (menuActive && target.menuSession?.expanded == true) return
    // Marks the open in a system trace (atrace `view`), for tap-to-first-frame measurements.
    Trace.beginSection("BloomLens.open")
    try {
      openNow(x, y, width, height, target)
    } finally {
      Trace.endSection()
    }
  }

  private fun openNow(x: Double?, y: Double?, width: Double?, height: Double?, target: GlassMenuOverlay) {
    val pressed = if (followsPress) pressedRect(target) else null
    val through = pressed ?: if (x != null && y != null && width != null && height != null) {
      RectF(
        (x * density).toFloat(), (y * density).toFloat(),
        ((x + width) * density).toFloat(), ((y + height) * density).toFloat(),
      )
    } else null
    menuActive = true
    target.open(this, through)
    invalidate()
  }

  internal val followsPress get() = triggerConfig.morphOrigin == MorphFromPress

  private fun pressedRect(target: GlassMenuOverlay): RectF? {
    if (SystemClock.uptimeMillis() - pressTime > PressMemory) return null
    val bounds = RectF()
    target.anchorRect(this, bounds)
    val half = min(bounds.height() / 2f, PressRadius * density)
    val centerX = (bounds.left + pressX).coerceIn(bounds.left + half, bounds.right - half)
    val centerY = (bounds.top + pressY).coerceIn(bounds.top + half, bounds.bottom - half)
    return RectF(centerX - half, centerY - half, centerX + half, centerY + half)
  }

  fun close() {
    overlay?.takeIf { it.menuSession?.anchor === this }?.requestClose()
  }

  internal fun notifySelect(item: GlassMenuItemRecord, index: Int) {
    onItemSelect(mapOf("id" to item.id, "index" to index, "title" to item.title))
  }

  internal fun notifyOpenChange(open: Boolean) {
    onMenuOpenChange(mapOf("open" to open))
  }

  internal fun onSessionFinished() {
    menuActive = false
    invalidate()
    onMenuClosed(mapOf())
  }

  internal companion object {
    const val FieldStep = 4f
    const val IconHostId = "lens-icons"
    const val PressMemory = 1000L
    const val MorphFromPress = "press"
    const val PressRadius = 22f
    const val LightRadius = 38f
    const val LightLift = .055f
    const val LightPool = .07f
    const val LightRimLift = .3f
    // The resting capture margin around a trigger (the overlay's RestCaptureMargin) and the blur's guard beyond it.
    const val RestCaptureMargin = 16f
    const val RestGuard = 24f
  }
}
