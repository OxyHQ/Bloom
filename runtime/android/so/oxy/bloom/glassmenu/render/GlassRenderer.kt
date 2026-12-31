package so.oxy.bloom.glassmenu.render

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Paint
import android.graphics.RecordingCanvas
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.annotation.RequiresApi
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ForkJoinPool
import java.util.concurrent.atomic.AtomicBoolean
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop
import so.oxy.bloom.glassmenu.backdrop.GlassLens
import so.oxy.bloom.glassmenu.field.GlassFieldTexture
import so.oxy.bloom.glassmenu.field.GlassGaussianField
import so.oxy.bloom.glassmenu.field.GlassShapes
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class GlassRenderer(private val density: Float, private val minimumFieldStep: Float) {
  // RuntimeShader compiles AGSL synchronously. Each renderer owns its uniforms
  // and textures. Only pristine, never-bound programs may cross threads.
  private class Programs {
    val material = RuntimeShader(GlassMaterialShader)
    val portal = RuntimeShader(GlassPortalShader)
  }
  private val programs = prepared.poll()?.also {
    ForkJoinPool.commonPool().execute { prepared.offer(Programs()) }
  } ?: Programs()
  private val material = programs.material
  private val materialPaint = Paint().apply { shader = material }
  private var solidColor: Int? = null
  private var solidInput: Shader? = null
  private val glassRect = RectF()
  private val foregroundRect = Rect()
  // Where the last glass drew anything (its shapes and their jelly's reach: the material and the portal draw nothing outside
  // the shape; the glass casts no shadow, ADR 0015), and where its foreground was drawn, in window px.
  val glassBounds: RectF get() = glassRect
  val foregroundBounds: Rect get() = foregroundRect
  private val warmPaint = Paint().apply { color = Color.WHITE }
  private val windowLimits = Rect()
  private val portal = programs.portal
  private val glassNode = RenderNode("GlassMenu.glass")
  private val foregroundNode = RenderNode("GlassMenu.foreground")
  private val field = GlassGaussianField(minimumFieldStep)
  private val texture = GlassFieldTexture()
  private val nodeRect = Rect()
  private val union = RectF()
  private val memberBounds = RectF()
  private val memberShapes = FloatArray(MemberSlots * 4)
  private val memberRadii = FloatArray(MemberSlots)
  // This surface's view of the window page (GlassLens): the page while the region behind it changes, else its still.
  private var lens: GlassLens? = null
  private val signature = FloatArray(SignatureSize)
  private val recorded = FloatArray(SignatureSize)
  private var recordedSource: RenderNode? = null
  private var recordedColor: Int? = null
  private var recordedConfig: Any? = null
  private var recordedTrigger: Any? = null

  init {
    // The warm-ups prime what every renderer shares (the field code, the GPU pipelines), so they run once per
    // process: a lens per feed row would otherwise start a thread and draw the warm-up for every row.
    if (fieldWarmed.compareAndSet(false, true)) warmField()
  }

  private fun warmField() {
    val step = minimumFieldStep
    val unit = density
    Thread({
      repeat(Reserve) { prepared.offer(Programs()) }
      val warm = GlassGaussianField(step)
      val menu = RectF(0f, 0f, 250f * unit, 335f * unit)
      val trigger = RectF(100f * unit, 0f, 250f * unit, 44f * unit)
      repeat(WarmRounds) { round ->
        warm.update(menu, 80f * unit, 80f * unit, trigger, 22f * unit, (2f + round % 18) * unit)
      }
    }, "GlassMenu.warm").apply {
      isDaemon = true
      priority = Thread.MIN_PRIORITY
      start()
    }
  }

  fun warmPipelines(canvas: Canvas): Boolean {
    if (!pipelinesWarmed.compareAndSet(false, true)) return false
    texture.preallocate()
    texture.bindPrepared(material)
    texture.bindPrepared(portal)
    material.setFloatUniform("surfaceOpacity", 0f)
    val clamp = RenderEffect.createBlurEffect(WarmSample, WarmSample, Shader.TileMode.CLAMP)
    val decal = RenderEffect.createBlurEffect(WarmSample, WarmSample, Shader.TileMode.DECAL)
    warm(canvas, RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(material, "content"), clamp))
    warm(canvas, RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(portal, "content"), decal))
    for (radius in WarmBlurRadii) {
      warm(canvas, RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP))
      warm(canvas, RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.DECAL))
    }
    return true
  }

  private fun warm(canvas: Canvas, effect: RenderEffect) {
    val node = RenderNode("GlassMenu.warm")
    node.setPosition(0, 0, WarmSize, WarmSize)
    node.setAlpha(WarmAlpha)
    node.setRenderEffect(effect)
    val recording = node.beginRecording(WarmSize, WarmSize)
    recording.drawRect(0f, 0f, WarmSize.toFloat(), WarmSize.toFloat(), warmPaint)
    node.endRecording()
    canvas.drawRenderNode(node)
  }

  fun prepare(state: GlassSurfaceState) {
    val active = field.update(
      state.incoming, state.radiusX, state.radiusY,
      if (state.hasSource) state.source else null, state.sourceRadius, state.smoothing, state.lockedFieldStep,
      state.members,
    )
    texture.update(if (active) field else null)
    bindField(material, state)
    bindField(portal, state)
  }

  private fun bindField(shader: RuntimeShader, state: GlassSurfaceState) {
    // A trigger of several shapes (a group of glasses) draws them in its place, the source of a morph or else the
    // glass: its first shape takes that place, the others follow in the member uniforms.
    val shapes = state.members
    val inIncoming = shapes.count > 0 && !state.hasSource
    val inSource = shapes.count > 0 && state.hasSource
    val a = if (inIncoming) shapes.rects[0] else state.incoming
    shader.setFloatUniform("center", a.centerX(), a.centerY())
    shader.setFloatUniform("halfSize", a.width() / 2f, a.height() / 2f)
    if (inIncoming) shader.setFloatUniform("cornerRadii", shapes.radii[0], shapes.radii[0])
    else shader.setFloatUniform("cornerRadii", state.radiusX, state.radiusY)
    val corners = state.physicalCorners
    if (corners == null) shader.setFloatUniform("physicalCorners", -1f, 0f, 0f, 0f)
    else shader.setFloatUniform("physicalCorners", corners[0], corners[1], corners[2], corners[3])
    val b = if (inSource) shapes.rects[0] else if (state.hasSource) state.source else a
    val bRadius = if (inSource) shapes.radii[0] else state.sourceRadius
    shader.setFloatUniform("secondaryEnabled", if (state.hasSource) 1f else 0f)
    shader.setFloatUniform("secondaryCenter", b.centerX(), b.centerY())
    shader.setFloatUniform("secondaryHalfSize", b.width() / 2f, b.height() / 2f)
    shader.setFloatUniform("secondaryRadii", bRadius, bRadius)
    shader.setFloatUniform("smoothing", state.smoothing)
    memberShapes.fill(0f)
    memberRadii.fill(0f)
    for (index in 1 until shapes.count) {
      val rect = shapes.rects[index]
      val slot = (index - 1) * 4
      memberShapes[slot] = rect.centerX()
      memberShapes[slot + 1] = rect.centerY()
      memberShapes[slot + 2] = rect.width() / 2f
      memberShapes[slot + 3] = rect.height() / 2f
      memberRadii[index - 1] = shapes.radii[index]
    }
    shader.setFloatUniform("memberCount", max(shapes.count - 1, 0).toFloat())
    shader.setFloatUniform("memberBlend", shapes.blend)
    shader.setFloatUniform("members", memberShapes)
    shader.setFloatUniform("memberRadii", memberRadii)
    texture.bind(shader)
  }

  // The glass over the window page, sampled through this renderer's lens.
  fun drawGlass(canvas: Canvas, page: GlassBackdrop, state: GlassSurfaceState, limits: Rect) =
    drawGlass(canvas, page.node, state, limits, page)

  fun drawGlass(canvas: Canvas, backdrop: RenderNode, state: GlassSurfaceState, limits: Rect, page: GlassBackdrop? = null) =
    draw(canvas, backdrop, state, limits, page, null)

  // The in-page material has a known, uniform backing. A clamped Gaussian and a refracted
  // sample of that color both return the color itself. Keep the same optics and lighting,
  // without rendering an intermediate image of the color or allocating a blur pass.
  fun drawOnColor(canvas: Canvas, color: Int, state: GlassSurfaceState, limits: Rect) =
    draw(canvas, null, state, limits, null, color)

  private fun draw(canvas: Canvas, backdrop: RenderNode?, state: GlassSurfaceState, limits: Rect, page: GlassBackdrop?, color: Int?) {
    union.set(state.incoming)
    if (state.hasSource) union.union(state.source)
    if (state.members.count > 0) {
      state.members.bounds(memberBounds)
      union.union(memberBounds)
    }
    val t = state.materialProgress.coerceIn(0f, 1f)
    val config = state.config
    val trigger = state.trigger
    val clearing = min(t * 6f, 1f)
    val base = trigger.blur + (MorphBlur - trigger.blur) * clearing
    val glassBlur = max(base + (config.blur - base) * t * t * t, .01f) * density
    // Over the scrim, what the glass samples is first the scrim's: blurred by it (two Gaussians in a row are one, their sigmas adding in
    // quadrature), saturated by it and washed by its colour below.
    val scrim = state.scrim.coerceIn(0f, 1f)
    val blurRadius = if (scrim > 0f) {
      val a = sigma(glassBlur)
      val b = sigma(GlassTokens.ScrimBlurDp * density * scrim)
      ((kotlin.math.sqrt(a * a + b * b) - .5f) / .57735f).coerceAtLeast(.01f)
    } else glassBlur

    val reach = 9f * density + state.smoothing
    glassRect.set(union.left - reach, union.top - reach, union.right + reach, union.bottom + reach)

    val guard = max(2f * density, max(config.blur, trigger.blur) * density * BlurReach) + 2f
    windowLimits.set(limits)
    clampedRect(nodeRect, state.captureBounds, guard, limits)
    if (nodeRect.isEmpty) return
    val width = nodeRect.width()
    val height = nodeRect.height()
    // A surface drawn again as it was keeps its recording: its layer is not rendered again (a resting lens while a
    // menu opens beside it). What it samples may still change behind it, through the source node.
    val source = if (page != null) lensOn(page).sample(nodeRect) else backdrop
    if (sameAsRecorded(state, source, color)) {
      canvas.drawRenderNode(glassNode)
      return
    }

    // Bloom's one glass (`GlassTokens`, spec.glass): a control and the menu it opens into are the same body; only their veils differ.
    val recipe = if (state.dark) GlassTokens.Dark else GlassTokens.Light
    fun mix(a: Float, b: Float) = a + (b - a) * t
    material.setFloatUniform("nodeOrigin", nodeRect.left.toFloat(), nodeRect.top.toFloat())
    material.setFloatUniform("sampleExtent", width.toFloat(), height.toFloat())
    material.setFloatUniform("density", density)
    val saturation = recipe.saturation * mix(trigger.saturation, config.saturation) * (1f + (GlassTokens.ScrimSaturation - 1f) * scrim)
    material.setFloatUniform("face", saturation, recipe.black, recipe.white, recipe.rollOff)
    val tintProgress = min(t * 3f, 1f)
    val menuTint = config.tintColor
    val triggerTint = trigger.tintColor
    fun channel(menuValue: Float?, triggerValue: Float?): Float {
      val from = triggerValue ?: menuValue ?: 0f
      val to = menuValue ?: 0f
      return from + (to - from) * tintProgress
    }
    // A veil named without its share is a tinted glass's (`GlassTokens.TintedVeil`).
    val triggerAlpha = trigger.tintOpacity ?: if (triggerTint != null) GlassTokens.TintedVeil else 0f
    val menuAlpha = config.tintOpacity ?: if (menuTint != null) GlassTokens.TintedVeil else 0f
    material.setFloatUniform(
      "tint",
      channel(menuTint?.red(), triggerTint?.red()),
      channel(menuTint?.green(), triggerTint?.green()),
      channel(menuTint?.blue(), triggerTint?.blue()),
      triggerAlpha + (menuAlpha - triggerAlpha) * tintProgress,
    )
    // The glass bends nothing behind it (the web's glass does not): its body is the blur, the face and the veil, its edge the rim.
    material.setFloatUniform("highlightAlpha", 1f)
    material.setFloatUniform("rimAlpha", ((if (state.dark) GlassTokens.RimAlphaDark else GlassTokens.RimAlphaLight) * mix(trigger.rim, config.rim)).coerceIn(0f, 1f))
    material.setFloatUniform("surfaceOpacity", state.surfaceOpacity)
    material.setFloatUniform("press", state.pressX, state.pressY, state.pressRadius, state.poolGain)
    material.setFloatUniform("pressLift", state.pressLift)
    material.setFloatUniform("rimLift", state.rimLift)
    material.setFloatUniform("magnify", state.magnify)

    glassNode.setPosition(nodeRect)
    if (color != null) {
      val input = solidInput?.takeIf { solidColor == color }
        ?: Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).let { pixel ->
          // The original offscreen image stores premultiplied 8-bit color, which matters
          // when an almost-transparent backing is unpremultiplied by the material shader.
          pixel.eraseColor(color)
          BitmapShader(pixel, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        }.also {
          solidInput = it
          solidColor = color
        }
      material.setInputShader("content", input)
      glassNode.setRenderEffect(null)
      glassNode.beginRecording(width, height).drawRect(0f, 0f, width.toFloat(), height.toFloat(), materialPaint)
    } else {
      val blur = RenderEffect.createBlurEffect(blurRadius, blurRadius, Shader.TileMode.CLAMP)
      glassNode.setRenderEffect(
        RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(material, "content"), blur),
      )
      val recording = glassNode.beginRecording(width, height)
      recording.translate(-nodeRect.left.toFloat(), -nodeRect.top.toFloat())
      recording.drawRenderNode(requireNotNull(source))
      if (scrim > 0f) {
        val wash = GlassTokens.ScrimColor.toInt()
        recording.drawColor(Color.argb((GlassTokens.ScrimAlpha * scrim * 255f).toInt(), Color.red(wash), Color.green(wash), Color.blue(wash)))
      }
    }
    glassNode.endRecording()
    canvas.drawRenderNode(glassNode)
  }

  // Every value the glass is recorded from, against the last recording; the field texture follows the same state. A
  // recording hwui dropped (the node left every tree: the window stopped, or the still it was drawn into was released)
  // is never the same: drawn as it is, the glass would be empty.
  private fun sameAsRecorded(state: GlassSurfaceState, source: RenderNode?, color: Int?): Boolean {
    val values = signature
    var index = 0
    fun put(value: Float) {
      values[index++] = value
    }
    fun put(rect: RectF) {
      put(rect.left); put(rect.top); put(rect.right); put(rect.bottom)
    }
    put(state.incoming); put(state.source); put(state.captureBounds)
    put(nodeRect.left.toFloat()); put(nodeRect.top.toFloat()); put(nodeRect.right.toFloat()); put(nodeRect.bottom.toFloat())
    put(if (state.hasSource) 1f else 0f); put(if (state.dark) 1f else 0f)
    for (corner in 0..3) put(state.physicalCorners?.get(corner) ?: -1f)
    put(state.radiusX); put(state.radiusY); put(state.sourceRadius); put(state.smoothing); put(state.lockedFieldStep)
    put(state.lensHeight); put(state.lensAmount); put(state.lensBand); put(state.materialProgress)
    put(state.surfaceOpacity); put(state.refractionScale); put(state.magnify); put(state.scrim)
    put(state.pressX); put(state.pressY); put(state.pressRadius); put(state.poolGain); put(state.pressLift); put(state.rimLift)
    val shapes = state.members
    put(shapes.count.toFloat()); put(shapes.blend)
    for (slot in 0 until GlassShapes.Capacity) {
      if (slot < shapes.count) {
        put(shapes.rects[slot]); put(shapes.radii[slot])
      } else {
        repeat(5) { put(0f) }
      }
    }
    val same = glassNode.hasDisplayList() && recordedSource === source && recordedColor == color && recordedConfig === state.config &&
      recordedTrigger === state.trigger && values.contentEquals(recorded)
    if (!same) {
      values.copyInto(recorded)
      recordedSource = source
      recordedColor = color
      recordedConfig = state.config
      recordedTrigger = state.trigger
    }
    return same
  }

  fun drawForeground(
    canvas: Canvas, state: GlassSurfaceState, warp: Boolean, portalBlur: Float,
    record: (RecordingCanvas) -> Unit,
  ) {
    clampedRect(foregroundRect, state.captureBounds, PortalReach * density + 2f, windowLimits)
    if (foregroundRect.isEmpty) return
    foregroundNode.setPosition(foregroundRect)
    if (warp) {
      portal.setFloatUniform("nodeOrigin", foregroundRect.left.toFloat(), foregroundRect.top.toFloat())
      portal.setFloatUniform("height", state.lensHeight)
      portal.setFloatUniform("amount", state.lensAmount * state.config.refraction)
      val bend = RenderEffect.createRuntimeShaderEffect(portal, "content")
      foregroundNode.setRenderEffect(
        if (portalBlur > .01f) {
          RenderEffect.createChainEffect(bend, RenderEffect.createBlurEffect(portalBlur, portalBlur, Shader.TileMode.DECAL))
        } else bend,
      )
    } else {
      foregroundNode.setRenderEffect(null)
    }
    val recording = foregroundNode.beginRecording(foregroundRect.width(), foregroundRect.height())
    recording.translate(-foregroundRect.left.toFloat(), -foregroundRect.top.toFloat())
    record(recording)
    foregroundNode.endRecording()
    canvas.drawRenderNode(foregroundNode)
  }

  // Android's createBlurEffect(radius) is a Gaussian of this sigma (device px).
  private fun sigma(radius: Float) = .57735f * radius + .5f

  private fun clampedRect(out: Rect, bounds: RectF, guard: Float, limits: Rect) {
    out.set(
      max(floor(bounds.left - guard).toInt(), limits.left),
      max(floor(bounds.top - guard).toInt(), limits.top),
      min(ceil(bounds.right + guard).toInt(), limits.right),
      min(ceil(bounds.bottom + guard).toInt(), limits.bottom),
    )
  }

  private fun lensOn(page: GlassBackdrop): GlassLens =
    lens?.takeIf { it.page === page } ?: page.lens().also {
      lens?.release()
      lens = it
    }

  fun release() {
    lens?.release()
    lens = null
    recordedSource = null
    glassNode.discardDisplayList()
    foregroundNode.discardDisplayList()
  }

  private companion object {
    // Enough for one toolbar, bounded independently of list or album size.
    const val Reserve = 4
    val prepared = ArrayBlockingQueue<Programs>(Reserve)
    val fieldWarmed = AtomicBoolean(false)
    val pipelinesWarmed = AtomicBoolean(false)
    const val MorphBlur = 1.2f
    const val SignatureSize = 43 + GlassShapes.Capacity * 5
    // The shader's member uniforms: a trigger's shapes beyond its first.
    const val MemberSlots = GlassShapes.Capacity - 1
    const val BlurReach = 2f
    const val PortalReach = 28f
    const val WarmRounds = 40
    const val WarmSize = 32
    const val WarmAlpha = .004f
    const val WarmSample = 4f
    val WarmBlurRadii = floatArrayOf(
      1f, 2f, 3f, 4f, 5f, 6f, 7f, 8f, 9f, 10f, 11f, 12f, 13f, 14f, 15f, 16f,
      20f, 24f, 28f, 32f, 36f, 40f, 48f, 56f, 64f,
    )
  }
}
