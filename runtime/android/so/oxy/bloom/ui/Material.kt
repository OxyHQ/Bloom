package so.oxy.bloom.ui

import android.graphics.RectF
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.RenderNode
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.Window
import androidx.compose.runtime.Composable
import androidx.core.view.doOnPreDraw
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop
import androidx.annotation.RequiresApi
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import so.oxy.bloom.glassmenu.records.GlassAbsorbRecord
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.glassmenu.render.GlassRenderer
import so.oxy.bloom.glassmenu.render.GlassTokens
import so.oxy.bloom.glassmenu.render.GlassSurfaceState
import so.oxy.bloom.glassmenu.render.SharedStills
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.overscroll
import androidx.compose.foundation.OverscrollEffect
import androidx.compose.foundation.rememberOverscrollEffect
import androidx.compose.foundation.withoutVisualEffect
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.glassmenu.motion.GlassJelly
import so.oxy.bloom.glassmenu.overlay.GlassFeedback

/**
 * `.glass(value)`: Bloom's one glass (`regular`; there is no clear glass, ADR 0015), a tint (a colour role at a glass opacity) and
 * interactive (it answers a press). The language's `GlassValue` (spec `glassValue`).
 */
@Immutable
data class GlassValue(
  val tint: Color? = null,
  val tintOpacity: GlassOpacity? = null,
  val interactive: Boolean = false,
  val opaqueTint: Boolean = false,
) {
  // The lens and the non-shader surface resolve a translucent color identically.
  val veilOpacity: Float get() = if (opaqueTint) 1f else tintOpacity?.value ?: tint?.alpha?.takeIf { it < 1f } ?: GlassTokens.TintedVeil

  fun tint(color: Color, opacity: GlassOpacity? = null): GlassValue = copy(tint = color, tintOpacity = opacity)

  fun interactive(on: Boolean = true): GlassValue = copy(interactive = on)

  companion object {
    /** Bloom's one glass (ADR 0015: there is no clear glass). */
    val regular = GlassValue()
  }
}

/**
 * BloomMaterial's solid surface (ADR 0015's `solid`: a card, a toast, a field, a solid, subtle or outline button): its fill, as the web's
 * `.bl-material` paints `--bl-fill`, and nothing more. It carries no rim, sheen or lens: those are the glass's ([bloomGlass]). An
 * elevation is the surface's hairline, drawn by the surface that asks for it ([Card]), never a shadow. [pressable] gives it the material's
 * press. No other file of the runtime blurs, stretches or vibrates (`tests/material_gate.rs`).
 */
fun Modifier.bloomMaterial(
  shape: Shape,
  fill: Color?,
  pressable: Boolean = false,
): Modifier = composed {
  val press = if (pressable) rememberMaterialPress().modifier else Modifier
  this.then(press).background(fill ?: Colors.surface, shape)
}

/**
 * `.glass(value)`: Bloom's one glass. Where the device has the lens engine (Android 13+, a hardware canvas), [bloomLens] draws the
 * shared Lens material; in a screen's chrome its source is the actual sibling content. Elsewhere the surface in scope paints its body
 * (a tinted glass's own colour at its veil) under the edge's sheen.
 */
fun Modifier.bloomGlass(value: GlassValue = GlassValue.regular, corner: Dp = Dp.Infinity): Modifier = composed {
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    return@composed if (LocalScreenBackdrop.current == null && LocalFloatingRegion.current && !LocalSheetContent.current)
      bloomWindowLens(value, corner) else bloomLens(value, corner)
  }
  bloomGlassBody(value, corner)
}

private fun Modifier.bloomGlassBody(value: GlassValue, corner: Dp): Modifier {
  val body = value.tint?.let { it.copy(alpha = value.veilOpacity) }
  return bloomMaterial(materialShape(corner), body, pressable = value.interactive)
}

/** A dialog owns its drawing layer. Its glass samples the presenting window, which never
 * contains this dialog; its content and controls remain together in the dialog's normal draw. */
internal fun sheetShape(corner: Dp, detached: Boolean): Shape = panelShape(corner, if (detached) PanelEdge.none else PanelEdge.bottom)

/**
 * The window edge a floating panel is flush with: none (a card or a detached sheet, every corner round), the bottom (a sheet: its top
 * corners), or a side (a side sheet: the corners away from it). The edge's own corners are the window's: none.
 */
internal enum class PanelEdge { none, bottom, left, right }

internal fun panelShape(corner: Dp, edge: PanelEdge): Shape = when (edge) {
  PanelEdge.none -> RoundedCornerShape(corner)
  PanelEdge.bottom -> RoundedCornerShape(topStart = corner, topEnd = corner)
  PanelEdge.left -> androidx.compose.foundation.shape.AbsoluteRoundedCornerShape(topRight = corner, bottomRight = corner)
  PanelEdge.right -> androidx.compose.foundation.shape.AbsoluteRoundedCornerShape(topLeft = corner, bottomLeft = corner)
}

/**
 * A floating panel's glass (a sheet, a dialog, a popover, an anchored menu): the overlay's glass over the presenting window. [scrim] is how far
 * the modal scrim under the panel has faded in (0 to 1; none under a popover or a menu): the panel's glass reads the window through it, as the
 * web's panel reads the page through `.bl-backdrop`.
 */
internal fun Modifier.bloomSheetGlass(
  presenter: View,
  corner: Dp,
  detached: Boolean,
  scrim: () -> Float = { 0f },
  origin: () -> Offset?,
): Modifier = bloomPanelGlass(presenter, corner, if (detached) PanelEdge.none else PanelEdge.bottom, scrim, origin)

/** [bloomSheetGlass] for a panel flush with [edge] of the window (a side sheet's: its corners away from the edge). */
internal fun Modifier.bloomPanelGlass(
  presenter: View,
  corner: Dp,
  edge: PanelEdge,
  scrim: () -> Float = { 0f },
  origin: () -> Offset?,
): Modifier = composed {
  val root = presenter.rootView as? ViewGroup
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || root == null) {
    return@composed background(Colors.background, panelShape(corner, edge))
  }
  bloomDialogGlass(root, corner, edge, scrim, origin)
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun Modifier.bloomDialogGlass(
  root: ViewGroup,
  corner: Dp,
  edge: PanelEdge,
  scrim: () -> Float,
  origin: () -> Offset?,
): Modifier = composed {
  val view = LocalView.current
  val dark = LocalDark.current
  val base = Colors.page
  val currentBase by rememberUpdatedState(base)
  val density = LocalDensity.current.density
  // A dialog, a sheet, a popover or an anchored menu: a floating panel, at the overlay's veil.
  val trigger = rememberLensTrigger(GlassValue.regular, overlay = true)
  val radius = corner.value * density
  // Physical corners, top-left, top-right, bottom-left, bottom-right (the shader's order); a card's are all the radius.
  val corners = remember(edge, radius) {
    when (edge) {
      PanelEdge.none -> null
      PanelEdge.bottom -> listOf(radius, radius, 0f, 0f)
      PanelEdge.left -> listOf(0f, radius, 0f, radius)
      PanelEdge.right -> listOf(radius, 0f, radius, 0f)
    }
  }
  val backdrop = remember(root) { GlassBackdrop.forRoot(root) }
  val lens = remember(backdrop, view) { backdrop.lens() }
  val renderer = remember(density) { GlassRenderer(density, density * FIELD_STEP) }
  val state = remember { GlassSurfaceState() }
  val jelly = remember { GlassJelly() }
  val menu = remember { GlassMenuConfigRecord() }
  val rootAt = remember { IntArray(2) }
  val limits = remember { Rect() }
  val sample = remember { Rect() }
  var sourceReady by remember(backdrop) { mutableStateOf(false) }
  DisposableEffect(backdrop, view) {
    // The exclusion is in the dialog's window; no content of the presenting window is excluded.
    backdrop.register(view) { currentBase.toArgb() }
    val firstDraw = root.doOnPreDraw { sourceReady = true }
    root.invalidate()
    onDispose {
      firstDraw.removeListener()
      lens.release()
      backdrop.unregister(view)
    }
  }
  DisposableEffect(renderer) { onDispose { renderer.release() } }
  this.drawBehind {
    val canvas = drawContext.canvas.nativeCanvas
    val position = origin()
    if (!sourceReady || !canvas.isHardwareAccelerated || position == null || !position.x.isFinite() ||
      !position.y.isFinite() || !backdrop.node.hasDisplayList()) {
      drawOutline(panelShape(corner, edge).createOutline(size, layoutDirection, this), base)
    } else {
      root.getLocationOnScreen(rootAt)
      val x = position.x - rootAt[0]
      val y = position.y - rootAt[1]
      state.physicalCorners = corners
      prepareLensState(state, jelly, x, y, size.width, size.height, radius, dark, trigger, menu, density)
      state.scrim = scrim()
      limits.set(0, 0, root.width, root.height)
      state.captureBounds.roundOut(sample)
      val guard = kotlin.math.ceil(2f + 2f * max(menu.blur, trigger.blur) * density).toInt()
      sample.inset(-guard, -guard)
      if (!sample.intersect(limits)) return@drawBehind
      val saved = canvas.save()
      canvas.translate(-x, -y)
      renderer.prepare(state)
      renderer.drawGlass(canvas, lens.sample(sample), state, limits)
      canvas.restoreToCount(saved)
    }
  }
}

/**
 * The opaque colour the content sits on (the page, a card's body): a lens in the page samples it,
 * as Bloom's React Native lens samples its surface's published fill (`restBackdrop`). Unset, the
 * page's background.
 */
val LocalBacking = staticCompositionLocalOf<Color?> { null }

/** The lens paints in the control's own layer. The editor, glyph and decoration stay together
 * through clipping, focus and press deformation. A lens in scrolling content samples its scoped
 * backing; controls outside that content can sample its retained graphics layer. */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun Modifier.bloomLens(value: GlassValue, corner: Dp): Modifier = composed {
  val view = LocalView.current
  val placement = rememberScreenLensPlacement()
  // In a screen's or a sheet's content (not its chrome): the content's host draws this glass over the content, sampling it.
  val content = if (placement == null) LocalContentBackdrop.current?.takeIf { it.view === view } else null
  if (content != null) return@composed bloomContentLens(content, value, corner)
  // A trigger embedded in scrolling content must not sample the layer it
  // contributes to. Composite any translucent tint over that content.
  if (placement == null && LocalTriggerPress.current != null && value.tint != null && value.tint.alpha < 1f) {
    return@composed bloomGlassBody(value, corner)
  }
  val density = LocalDensity.current.density
  val dark = LocalDark.current
  val backing = (LocalBacking.current ?: Colors.page).toArgb()
  var frame by remember { mutableIntStateOf(0) }
  val lens = remember(view, density) { PageLens(density, view.context) { frame++ } }
  DisposableEffect(lens) { onDispose { lens.release() } }
  val trigger = rememberLensTrigger(value)
  val cornerPx = if (corner == Dp.Infinity) null else corner.value * density
  val jelly = lens.jelly
  val shape = remember { RectF() }
  this.then(placement?.modifier ?: Modifier)
    .lensPress(jelly, value.interactive) { frame++ }
    .drawWithContent {
      frame.let { }
      val canvas = drawContext.canvas.nativeCanvas
      val w = size.width
      val h = size.height
      if (!canvas.isHardwareAccelerated || w <= 0f || h <= 0f) {
        drawRect(Color(backing))
        drawContent()
        return@drawWithContent
      }
      // The lens computes its deformed bounds during this draw. Paint the entire
      // contents, including decorations beyond the edge, in those very bounds.
      lens.draw(this, cornerPx, backing, dark, trigger, shape, placement)
      if (jelly.isSettled || shape.isEmpty) {
        drawContent()
      } else {
        val saved = canvas.save()
        try {
          canvas.translate(shape.left, shape.top)
          canvas.scale(shape.width() / w, shape.height() / h)
          drawContent()
        } finally {
          canvas.restoreToCount(saved)
        }
      }
    }
}

@Composable @androidx.compose.ui.UiComposable
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun rememberScreenLensPlacement(): ScreenLensPlacement? {
  val source = LocalScreenBackdrop.current ?: return null
  // A menu trigger has its own ComposeView in the same window. Its glass
  // still belongs to this toolbar. Popovers and dialogs have a different
  // window root and must never sample the presenting screen's layer.
  val view = LocalView.current
  val owner = source.view
  if (owner != null && owner !== view && owner.rootView !== view.rootView) return null
  val overlay = LocalOverlayLens.current
  val placement = remember(source, overlay) { ScreenLensPlacement(source, chrome = true, overlay = overlay) }
  DisposableEffect(placement) { onDispose { placement.release() } }
  return placement
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class ScreenLensPlacement(
  private val source: ScreenBackdrop,
  private val chrome: Boolean,
  private val overlay: ChromeLayers? = null,
) {
  // The scrolling content already invalidates its one host on movement. A
  // chrome plate instead observes its own position, even when its size is fixed.
  private val position = if (chrome) BackdropPosition() else null
  var coordinates: LayoutCoordinates? = null
    private set
  val modifier = Modifier.onGloballyPositioned {
    coordinates = it
    if (position != null) position.placed(it) else source.redraw()
  }
  private val scratch = Matrix()
  private val matrix = Matrix()
  private class BackingSlot(var backing: ChromeBacking) { val matrix = Matrix() }
  private val slots = ArrayList<BackingSlot>()
  private val region = Rect()
  private val scope = CanvasDrawScope()
  private var node: RenderNode? = null

  // An Android display-list reference to the sibling layer, clipped to the optical footprint, and over it what the chrome paints
  // under its glass ([ScreenBackdrop.backings]: the toolbar's fill, its edge), each where it is: the glass composites over whatever is
  // directly beneath it on screen, its toolbar's fill included. GPU changes to those layers (the scroller, the docked fill's alpha)
  // remain live without recording them a second time.
  fun sample(draw: DrawScope, bounds: Rect): RenderNode? {
    val plate = if (chrome) position?.read() else coordinates?.takeIf { it.isAttached }
    if (plate == null) return null
    val scene = source.position.read() ?: return null
    val sample = node ?: RenderNode("BloomMaterial.screenSample").also { node = it }
    // Keep exact transforms and layer identities in reusable slots. Never box
    // a matrix's 16 floats, copy the backings list or allocate a key per frame.
    var changed = updateMatrix(plate, scene, matrix)
    val backings = if (!chrome) emptyList() else source.backings
    val local = overlay?.backings
    val screenCount = backings.size
    var count = 0
    for (i in 0 until screenCount + (local?.size ?: 0)) {
      val backing = if (i < screenCount) backings[i] else local!![i - screenCount]
      val at = backing.position.read() ?: continue
      if (slots.size == count) {
        slots.add(BackingSlot(backing))
        changed = true
      }
      val slot = slots[count++]
      if (slot.backing !== backing) {
        slot.backing = backing
        changed = true
      }
      if (updateMatrix(plate, at, slot.matrix)) changed = true
    }
    while (slots.size > count) {
      slots.removeAt(slots.lastIndex)
      changed = true
    }
    if (changed || bounds != region || !sample.hasDisplayList()) {
      region.set(bounds)
      sample.setPosition(bounds)
      val canvas = sample.beginRecording(bounds.width(), bounds.height())
      try {
        canvas.drawColor(source.background.toArgb())
        canvas.translate(-bounds.left.toFloat(), -bounds.top.toFloat())
        val graphics = androidx.compose.ui.graphics.Canvas(canvas)
        scope.draw(draw, draw.layoutDirection, graphics, draw.size) {
          graphics.save()
          graphics.concat(matrix)
          drawLayer(source.layer)
          graphics.restore()
          for (i in slots.indices) {
            val slot = slots[i]
            graphics.save()
            graphics.concat(slot.matrix)
            drawLayer(slot.backing.layer)
            graphics.restore()
          }
        }
      } finally { sample.endRecording() }
    }
    return sample
  }

  /** [into]: from [from]'s coordinates to the plate's. */
  private fun updateMatrix(plate: LayoutCoordinates, from: LayoutCoordinates, into: Matrix): Boolean {
    scratch.reset()
    if (plate.findRootCoordinates() === from.findRootCoordinates()) {
      plate.transformFrom(from, scratch)
      // When a layer returns to identity, Compose can keep its previous inverse.
      // Cards move inside the scroller just as toolbar controls move above it.
      // Only rebuild the transform when the measured origin disagrees.
      val at = plate.localPositionOf(from, Offset.Zero)
      val mapped = scratch.map(Offset.Zero)
      if (kotlin.math.abs(at.x - mapped.x) > 0.01f || kotlin.math.abs(at.y - mapped.y) > 0.01f) {
        scratch.reset()
        from.transformFrom(plate, scratch)
        scratch.invert()
      }
    } else {
      // A plate in a composition of its own (a menu's trigger, hosted in a view the glass menu anchors to) shares no hierarchy
      // with the screen: where the screen sits relative to it is read in the window, which they share.
      val shift = from.positionInWindow() - plate.positionInWindow()
      scratch.translate(shift.x, shift.y)
    }
    if (scratch.values.contentEquals(into.values)) return false
    scratch.values.copyInto(into.values)
    return true
  }

  fun release() { node?.discardDisplayList() }
}

/** A glass the content's host draws over the content ([ContentGlassHost]): its glass and its content, at its place. */
internal interface ContentGlass {
  fun visible(): Boolean
  fun draw(scope: DrawScope, host: LayoutCoordinates)
}

/**
 * Draws the content's glass over the content ([LocalContentBackdrop]), in the order it arrived: each where its view is, clipped as its
 * view is, sampling the content's recording ([ScreenBackdrop.layer]) as a toolbar's island does. A glass in the content cannot sample the
 * recording it is drawn in (the display list would hold itself), so the view draws nothing in its place and this host, a sibling after
 * the content, draws its glass and then its content: the web's `backdrop-filter` reads the page under an element the same way. Placed
 * after the recorded content and before the screen's toolbars, so a glass in the content passes under them.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ContentGlassHost(source: ScreenBackdrop?, modifier: Modifier) {
  if (source == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
  androidx.compose.foundation.layout.Spacer(
    modifier.onGloballyPositioned { source.host = it }.drawBehind {
      source.beginDraw()
      val host = source.host?.takeIf { it.isAttached } ?: return@drawBehind
      if (source.glass.isEmpty() || !drawContext.canvas.nativeCanvas.isHardwareAccelerated) return@drawBehind
      val canvas = drawContext.canvas.nativeCanvas
      val saved = canvas.save()
      canvas.clipRect(0f, 0f, size.width, size.height)
      // A retained screen or tab can still have attached, measured coordinates while covered.
      // Read its live visibility here, so returning also invalidates this draw without re-registering.
      for (glass in source.glass) if (glass.visible()) glass.draw(this, host)
      canvas.restoreToCount(saved)
    },
  )
}

/**
 * Android stretches pixels after layout, so a host outside a scroll cannot follow by reading coordinates.
 * Record this viewport without its glass, then draw both under one platform effect. The scroller feeds
 * the effect events only. Fixed chrome, pinned insets and sibling scrollers keep their own coordinates.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ScrollGlassViewport(
  modifier: Modifier,
  enabled: Boolean = true,
  content: @Composable (Modifier, OverscrollEffect?) -> Unit,
) {
  val effect = if (enabled) rememberOverscrollEffect() else null
  val destination = LocalOverlayContent.current
  if (destination != null && LocalScreenBackdrop.current != null) {
    // Record outside clipping, fill and overscroll. This keeps both the crop
    // and the live transform. The subtree cannot read its own recording.
    CompositionLocalProvider(LocalOverlayContent provides null, LocalOverlayLens provides null) {
      content(Modifier.chromeBacking(destination).then(modifier), effect)
    }
    return
  }
  val source = LocalContentBackdrop.current
  val view = LocalView.current
  if (effect == null || source == null || source.view !== view) {
    content(modifier, effect)
    return
  }
  val layer = androidx.compose.ui.graphics.rememberGraphicsLayer()
  val backdrop = remember(layer, source, view) { ScreenBackdrop(layer, source.background, view) }
  val events = remember(effect) { effect.withoutVisualEffect() }
  Box(modifier.overscroll(effect), propagateMinConstraints = true) {
    CompositionLocalProvider(LocalContentBackdrop provides backdrop) {
      content(Modifier.recordScreenBackdrop(backdrop), events)
    }
    ContentGlassHost(backdrop, Modifier.matchParentSize())
  }
}

/** LazyColumn takes its effect as a parameter instead of a modifier. */
@Composable @androidx.compose.ui.UiComposable
internal fun GlassLazyColumn(
  modifier: Modifier,
  state: LazyListState,
  contentPadding: PaddingValues,
  reverseLayout: Boolean,
  content: LazyListScope.() -> Unit,
) {
  ScrollGlassViewport(modifier) { viewport, events ->
    LazyColumn(
      viewport, state, contentPadding, reverseLayout,
      overscrollEffect = events,
      content = content,
    )
  }
}

/**
 * A glass in the content ([ContentGlassHost]): Bloom's one glass ([PageLens], the screen's sample of the content), drawn by the host. The
 * view records its content into [ContentSurface.content] and draws nothing in its place; its touches, focus and semantics stay its own.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun Modifier.bloomContentLens(source: ScreenBackdrop, value: GlassValue, corner: Dp): Modifier = composed {
  val view = LocalView.current
  val density = LocalDensity.current.density
  val visible by rememberUpdatedState(LocalLayerVisible.current)
  val surface = remember(source, view, density) { ContentSurface(source, density, view.context) { visible() } }
  surface.dark = LocalDark.current
  surface.backing = (LocalBacking.current ?: source.background).toArgb()
  surface.trigger = rememberLensTrigger(value)
  surface.corner = if (corner == Dp.Infinity) null else corner.value * density
  surface.pinnedIn = LocalPinnedRow.current
  // Read by the content's draw below: a change records the content again ([ContentSurface.record]).
  var recordings by remember { mutableIntStateOf(0) }
  surface.record = { recordings++ }
  val configuration = androidx.compose.ui.platform.LocalConfiguration.current
  DisposableEffect(surface) {
    source.glass.add(surface)
    source.redraw()
    onDispose {
      source.glass.remove(surface)
      source.redraw()
      surface.release()
    }
  }
  this.then(surface.placement.modifier)
    .lensPress(surface.lens.jelly, value.interactive) { source.redraw() }
    .drawWithContent {
      // A configuration change, or a lost recording ([ContentSurface.record]), records it anew.
      recordings.let { }
      configuration.let { }
      val canvas = drawContext.canvas
      if (!canvas.nativeCanvas.isHardwareAccelerated) {
        // A software capture: the content in its place, on the backing.
        drawRect(Color(surface.backing))
        drawContent()
        return@drawWithContent
      }
      val w = size.width.toInt().coerceAtLeast(1)
      val h = size.height.toInt().coerceAtLeast(1)
      surface.content.setPosition(0, 0, w, h)
      val recording = surface.content.beginRecording(w, h)
      drawContext.canvas = androidx.compose.ui.graphics.Canvas(recording)
      try {
        drawContent()
      } finally {
        drawContext.canvas = canvas
        surface.content.endRecording()
      }
      source.redraw()
    }
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class ContentSurface(
  private val source: ScreenBackdrop,
  private val density: Float,
  context: android.content.Context,
  private val layerVisible: () -> Boolean,
) : ContentGlass {
  override fun visible(): Boolean = layerVisible()

  // Under the chrome: it samples the content alone, never the toolbars' fills that pass over it.
  val placement = ScreenLensPlacement(source, chrome = false)
  val lens = PageLens(density, context) { source.redraw() }
  val content = RenderNode("BloomMaterial.contentGlass").apply { clipToBounds = false }
  private val shape = RectF()
  private val scope = CanvasDrawScope()
  var dark = false
  var backing = android.graphics.Color.BLACK
  var trigger = GlassTriggerConfigRecord()
  var corner: Float? = null
  /** The pinned row this glass is in, if any: it is drawn over that row, and cut by every other ([ScreenBackdrop.pinned]). */
  var pinnedIn: PinnedRow? = null
  /**
   * Asks the view to record its content again. [content] is a node of the surface's own, outside the view tree: when its display list is
   * gone (the platform freeing the window's hardware resources on a fullscreen, a rotation or a trim) and the view has nothing new to
   * draw, nothing else would record it, and the host would draw the glass with no content (Watch's action row, empty pills), as the
   * window's glass does ([WindowSurface.record]).
   */
  var record: () -> Unit = {}

  override fun draw(scope: DrawScope, host: LayoutCoordinates) {
    val plate = placement.coordinates?.takeIf { it.isAttached } ?: return
    val w = plate.size.width
    val h = plate.size.height
    if (w <= 0 || h <= 0) return
    val at = host.localPositionOf(plate, Offset.Zero)
    // Clipped as its view is (a row's clip, a pager's page, a scroller's viewport); a glass in full view keeps its jelly's reach.
    val full = host.localBoundingBoxOf(plate, clipBounds = false)
    val seen = host.localBoundingBoxOf(plate, clipBounds = true)
    if (seen.width <= 0f || seen.height <= 0f) return
    val canvas = scope.drawContext.canvas.nativeCanvas
    val saved = canvas.save()
    try {
      if (seen != full) canvas.clipRect(seen.left, seen.top, seen.right, seen.bottom)
      // The host draws the content's glass after the whole content: a glass in a row that scrolls under a pinned row (a profile's tab
      // strip held under the toolbar) is cut where that row is, so it passes under the stuck chrome as its row does. The list is read
      // in the host's draw: a row that pins or lets go draws the glass again.
      for (row in source.pinned) {
        if (row === pinnedIn) continue
        val pin = row.coordinates?.takeIf { it.isAttached } ?: continue
        val over = host.localBoundingBoxOf(pin, clipBounds = true)
        if (over.width > 0f && over.height > 0f) canvas.clipOutRect(over.left, over.top, over.right, over.bottom)
      }
      canvas.translate(at.x, at.y)
      val size = androidx.compose.ui.geometry.Size(w.toFloat(), h.toFloat())
      this.scope.draw(scope, scope.layoutDirection, androidx.compose.ui.graphics.Canvas(canvas), size) {
        lens.draw(this, corner, backing, dark, trigger, shape, placement)
      }
      // The content's recording was dropped: the view records it again, and the next frame has it.
      if (!content.hasDisplayList()) {
        record()
        return
      }
      if (lens.jelly.isSettled || shape.isEmpty) {
        canvas.drawRenderNode(content)
      } else {
        canvas.translate(shape.left, shape.top)
        canvas.scale(shape.width() / w, shape.height() / h)
        canvas.drawRenderNode(content)
      }
    } finally {
      canvas.restoreToCount(saved)
    }
  }

  fun release() {
    placement.release()
    lens.release()
    content.discardDisplayList()
  }
}

/** A glass's veil colour: [background] moved [step] toward [foreground] in sRGB, as the web's `color-mix(in srgb, …)` (`--glass-step`). */
internal fun glassVeilColor(background: Color, foreground: Color, step: Float): Color =
  Color(
    red = background.red + (foreground.red - background.red) * step,
    green = background.green + (foreground.green - background.green) * step,
    blue = background.blue + (foreground.blue - background.blue) * step,
    alpha = background.alpha,
  )

/**
 * What a floating panel's glass is, as one colour (a sheet's card under the scrim, at the overlay's veil): the backing of what is drawn
 * on it, which its content's glass samples under what the content draws.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun overlayPanelBacking(): Color {
  val dark = LocalDark.current
  val scrim = Color(GlassTokens.ScrimColor).copy(alpha = GlassTokens.ScrimAlpha)
  val veil = if (dark) GlassTokens.OverlayVeilDark else GlassTokens.OverlayVeilLight
  return Colors.background.copy(alpha = veil).compositeOver(scrim.compositeOver(Colors.page))
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class PageLens(private val density: Float, context: android.content.Context, wake: () -> Unit) {
  val jelly = GlassJelly()
  private val lazyRenderer = lazy(LazyThreadSafetyMode.NONE) { GlassRenderer(density, density * FIELD_STEP) }
  private val renderer by lazyRenderer
  private val state = GlassSurfaceState()
  private val live = RenderNode("BloomMaterial.lens").apply { setUseCompositingLayer(true, null) }
  private val limits = Rect()
  private var look: LensLook? = null
  private val menu = GlassMenuConfigRecord()
  // SharedStills and the renderer ask a view to draw again: here, the composition's next frame.
  private val waker = object : View(context) {
    override fun invalidate() = wake()
  }
  private val wakeOnFrame = Runnable { wake() }

  fun draw(
    scope: DrawScope,
    corner: Float?,
    backing: Int,
    dark: Boolean,
    trigger: GlassTriggerConfigRecord,
    shape: RectF,
    placement: ScreenLensPlacement?,
    corners: List<Float>? = null,
  ) {
    val canvas = scope.drawContext.canvas.nativeCanvas
    val w = scope.size.width.toInt()
    val h = scope.size.height.toInt()
    if (w <= 0 || h <= 0) return
    state.physicalCorners = corners
    prepare(w, h, corner, dark, trigger)
    shape.set(state.incoming)
    val source = placement?.sample(scope, limits)
    if (source != null) {
      look?.let { SharedStills.release(it); look = null }
      renderer.prepare(state)
      renderer.drawGlass(canvas, source, state, limits)
      if (renderer.warmPipelines(canvas)) waker.postOnAnimation(wakeOnFrame)
      return
    }
    if (jelly.isSettled && drawStill(canvas, w, h, backing, dark, trigger)) return
    live.setPosition(limits)
    val recording = live.beginRecording(limits.width(), limits.height())
    recording.translate(-limits.left.toFloat(), -limits.top.toFloat())
    renderer.prepare(state)
    renderer.drawOnColor(recording, backing, state, limits)
    live.endRecording()
    if (renderer.warmPipelines(canvas)) waker.postOnAnimation(wakeOnFrame)
    canvas.drawRenderNode(live)
  }

  // The settled lens: the still of its look, shared with every lens that looks the same. False
  // until it has arrived (the composition draws again then); the live lens is drawn meanwhile.
  private fun drawStill(canvas: Canvas, w: Int, h: Int, backing: Int, dark: Boolean, trigger: GlassTriggerConfigRecord): Boolean {
    val next = LensLook(
      limits.width(), limits.height(), state.radiusX, backing, dark, density,
      trigger.blur, trigger.tintColor?.toArgb(), trigger.tintOpacity, trigger.rim, trigger.shine, state.physicalCorners, w, h,
    )
    if (next != look) {
      look?.let { SharedStills.release(it) }
      look = next
      val at = Rect(limits)
      val shot = GlassSurfaceState().also { copyState(state, it) }
      SharedStills.acquire(next, at.width(), at.height()) { recording ->
        recording.translate(-at.left.toFloat(), -at.top.toFloat())
        renderer.prepare(shot)
        renderer.drawOnColor(recording, backing, shot, at)
      }
    }
    val still = SharedStills.bitmap(next, waker) ?: return false
    canvas.drawBitmap(still, limits.left.toFloat(), limits.top.toFloat(), null)
    if (lazyRenderer.isInitialized() && renderer.warmPipelines(canvas)) waker.postOnAnimation(wakeOnFrame)
    return true
  }

  // The lens's limits and state in the view's coordinates, and the backing it samples.
  private fun prepare(w: Int, h: Int, corner: Float?, dark: Boolean, trigger: GlassTriggerConfigRecord) {
    val pad = ((REST_CAPTURE_MARGIN + REST_GUARD) * density).toInt()
    limits.set(-pad, -pad, w + pad, h + pad)
    prepareLensState(state, jelly, 0f, 0f, w.toFloat(), h.toFloat(), corner, dark, trigger, menu, density)
  }

  fun release() {
    look?.let { SharedStills.release(it) }
    look = null
    if (lazyRenderer.isInitialized()) renderer.release()
    live.discardDisplayList()
    waker.removeCallbacks(wakeOnFrame)
  }

  // What a lens at rest looks like: lenses that agree on all of it draw the same pixels.
  private data class LensLook(
    val width: Int, val height: Int, val radius: Float, val fill: Int, val dark: Boolean, val density: Float,
    val blur: Float, val tint: Int?, val tintOpacity: Float?, val rim: Float, val shine: Float,
    val corners: List<Float>?, val viewWidth: Int, val viewHeight: Int,
  )

  private companion object {
    fun copyState(from: GlassSurfaceState, to: GlassSurfaceState) {
      to.incoming.set(from.incoming)
      to.captureBounds.set(from.captureBounds)
      to.lockedFieldStep = from.lockedFieldStep
      to.radiusX = from.radiusX
      to.radiusY = from.radiusY
      to.physicalCorners = from.physicalCorners
      to.hasSource = false
      to.smoothing = from.smoothing
      to.lensHeight = from.lensHeight
      to.lensAmount = from.lensAmount
      to.materialProgress = from.materialProgress
      to.surfaceOpacity = from.surfaceOpacity
      to.dark = from.dark
      to.pressX = from.pressX
      to.pressY = from.pressY
      to.pressRadius = from.pressRadius
      to.poolGain = from.poolGain
      to.pressLift = from.pressLift
      to.rimLift = from.rimLift
      to.config = from.config
      to.trigger = from.trigger
    }
  }
}

/**
 * The base's trigger record for a glass value: Bloom's one glass (`GlassTokens`, spec.glass): its blur (a floating panel's [overlay]
 * wider), its veil (the theme's background moved the scheme's step toward its foreground, at the scheme's veil; a floating panel's the
 * background at the overlay's; or a tinted glass's own colour at its opacity, the tinted veil by default), and the upstream base's absorb.
 * There is no clear glass: every glass is veiled and blurred.
 */
@Composable @androidx.compose.ui.UiComposable
private fun rememberLensTrigger(value: GlassValue, overlay: Boolean = false): GlassTriggerConfigRecord {
  val tint = value.tint
  val dark = LocalDark.current
  val veil = tint ?: if (overlay) Colors.background else glassVeilColor(Colors.background, Colors.foreground, if (dark) GlassTokens.StepDark else GlassTokens.StepLight)
  return remember(veil, tint != null, value.veilOpacity, dark, overlay) {
    GlassTriggerConfigRecord(
      blur = if (overlay) GlassTokens.OverlayBlurDp else GlassTokens.BlurDp,
      tintColor = android.graphics.Color.valueOf(veil.copy(alpha = 1f).toArgb()),
      tintOpacity = if (tint != null) value.veilOpacity
      else if (overlay) (if (dark) GlassTokens.OverlayVeilDark else GlassTokens.OverlayVeilLight)
      else if (dark) GlassTokens.VeilDark else GlassTokens.VeilLight,
      absorb = GlassAbsorbRecord(duration = 0.48f),
    )
  }
}

/**
 * A lens's press: every touch in it moves the engine's jelly (as React Native's lens base does), an
 * interactive glass also ticks, and [onFrame] runs each display frame while the jelly moves.
 */
private fun Modifier.lensPress(jelly: GlassJelly, interactive: Boolean, onFrame: () -> Unit): Modifier = composed {
  val view = LocalView.current
  val vibrates = LocalHapticsEnabled.current
  var moving by remember { mutableIntStateOf(0) }
  LaunchedEffect(moving) {
    if (moving == 0) return@LaunchedEffect
    var last = 0L
    while (true) {
      val now = withFrameNanos { it }
      if (last != 0L) jelly.advance(((now - last) / 1e9f).coerceAtMost(1f / 30f))
      last = now
      onFrame()
      if (jelly.isSettled) break
    }
  }
  val reduced = Environment.accessibilityReduceMotion
  pointerInput(jelly, interactive, vibrates, reduced) {
    awaitEachGesture {
      val down = awaitFirstDown(requireUnconsumed = false)
      if (interactive && vibrates) GlassFeedback.tick(view)
      if (reduced) return@awaitEachGesture
      jelly.down(down.position.x, down.position.y)
      moving++
      try {
        while (true) {
          val event = awaitPointerEvent()
          val change = event.changes.singleOrNull { it.id == down.id } ?: break
          val point = change.position
          // Once a scroll takes the gesture, or the pointer leaves the
          // surface, the lens releases without following the finger.
          if (!change.pressed || change.isConsumed || event.changes.size > 1 ||
            point.x !in 0f..size.width.toFloat() || point.y !in 0f..size.height.toFloat()) break
          val resume = jelly.isSettled
          jelly.move(point.x, point.y)
          if (resume) moving++
        }
      } finally {
        jelly.release()
        moving++
      }
    }
  }
}

/**
 * Whether the content is a floating region (a floating top toolbar, a toolbar, a bar, a FAB): its glass
 * is drawn by the window over what moves behind it ([bloomWindowLens]), as Bloom's React Native
 * `LensMaterialProvider` makes a region's controls float. In the page, glass is drawn in its place.
 */
val LocalFloatingRegion = staticCompositionLocalOf { false }

/** Controls in a sheet are drawn in its moving, clipped layer, including nested toolbars. */
internal val LocalSheetContent = staticCompositionLocalOf { false }

/**
 * Whether the screen in scope is drawn (a navigation stack's layer: not covered by a pushed
 * screen, its tab in front). The window's glass is drawn over every screen, so a screen out of
 * sight hides its floating glass by this.
 */
val LocalLayerVisible = staticCompositionLocalOf<() -> Boolean> { { true } }

/** A floating region: its glass is the window's ([LocalFloatingRegion]). */
@Composable @androidx.compose.ui.UiComposable
fun FloatingRegion(content: @Composable () -> Unit) {
  CompositionLocalProvider(LocalFloatingRegion provides true, content = content)
}

/** Every window's glass drawn again: picture in picture came or went ([BloomPictureInPicture]), which hides it. */
internal fun invalidateWindowGlass() {
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) WindowGlass.invalidateAll()
}

/**
 * The lens drawn by the window: bloom-lens's resting trigger as its window overlay draws one
 * (`GlassMenuOverlay.drawRestingAnchor`), over the window's backdrop (`GlassBackdrop`: the page,
 * by reference, behind every glass of the window, or its still while that region is quiet), at
 * the view's place in the window. The view's content is drawn there too, after its glass (a
 * portal): in the page it draws nothing, so the page the glass samples never holds the glass. Its
 * touches stay in the page. For what floats (an island, a bar, a FAB); never in a scroll, where
 * the window's lens would not follow the overscroll stretch.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun Modifier.bloomWindowLens(value: GlassValue, corner: Dp): Modifier = composed {
  val view = LocalView.current
  val density = LocalDensity.current.density
  val surface = remember { WindowSurface(density) }
  surface.dark = LocalDark.current
  surface.trigger = rememberLensTrigger(value)
  surface.corner = if (corner == Dp.Infinity) null else corner.value * density
  surface.base = Colors.page.toArgb()
  // Read by the content's draw below: a change records the content again.
  var recordings by remember { mutableIntStateOf(0) }
  surface.record = { recordings++ }
  val configuration = androidx.compose.ui.platform.LocalConfiguration.current
  val visible = LocalLayerVisible.current
  surface.visible = visible
  // A screen covered or brought back: the window draws its glass again, or no longer.
  LaunchedEffect(surface, visible) {
    androidx.compose.runtime.snapshotFlow { visible() }.collect { surface.overlay?.invalidate() }
  }
  DisposableEffect(view) {
    val attach = {
      if (surface.overlay == null) {
        surface.overlay = WindowGlass.obtain(view.rootView as ViewGroup).also { it.add(surface) }
      }
    }
    val listener = object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(v: View) = attach()
      override fun onViewDetachedFromWindow(v: View) {
        surface.overlay?.remove(surface)
        surface.overlay = null
      }
    }
    view.addOnAttachStateChangeListener(listener)
    if (view.isAttachedToWindow) attach()
    onDispose {
      view.removeOnAttachStateChangeListener(listener)
      surface.overlay?.remove(surface)
      surface.overlay = null
      surface.release()
    }
  }
  this
    .lensPress(surface.jelly, value.interactive) { surface.overlay?.invalidate() }
    .onGloballyPositioned { coordinates ->
      val at = coordinates.positionInWindow()
      val root = surface.overlay?.rootOffset() ?: Offset.Zero
      val size = coordinates.size
      surface.rect.set(at.x - root.x, at.y - root.y, at.x - root.x + size.width, at.y - root.y + size.height)
      surface.overlay?.invalidate()
    }
    .drawWithContent {
      // A configuration change, or a lost recording ([WindowSurface.record]), records it anew.
      recordings.let { }
      configuration.let { }
      val canvas = drawContext.canvas
      if (!canvas.nativeCanvas.isHardwareAccelerated || surface.overlay == null) {
        // A software capture, or no window yet: the content in its place.
        drawContent()
        return@drawWithContent
      }
      val w = size.width.toInt()
      val h = size.height.toInt()
      surface.content.setPosition(0, 0, w, h)
      val recording = surface.content.beginRecording(w.coerceAtLeast(1), h.coerceAtLeast(1))
      drawContext.canvas = androidx.compose.ui.graphics.Canvas(recording)
      try {
        drawContent()
      } finally {
        drawContext.canvas = canvas
        surface.content.endRecording()
      }
      surface.overlay?.invalidate()
    }
}

/** One glass the window draws: where it is (root px), its look, its jelly and its content. */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class WindowSurface(val density: Float) {
  val jelly = GlassJelly()
  val renderer = GlassRenderer(density, density * FIELD_STEP)
  val state = GlassSurfaceState()
  val content = RenderNode("BloomMaterial.windowContent").apply { clipToBounds = false }
  val rect = RectF()
  var corner: Float? = null
  var dark = false
  var base = android.graphics.Color.BLACK
  var trigger = GlassTriggerConfigRecord()
  var overlay: WindowGlass? = null
  /** Whether the screen it is on is drawn ([LocalLayerVisible]): the window draws it only then. */
  var visible: () -> Boolean = { true }
  /**
   * Asks the view to record its content again. [content] is a node of the surface's own, outside
   * the view tree: when its display list is gone (a configuration change, the platform trimming
   * hardware resources) and the view has nothing new to draw, nothing else would record it, and
   * the window would draw the glass with no content (the chrome's glyphs lost after a rotation).
   */
  var record: () -> Unit = {}

  fun release() {
    renderer.release()
    content.discardDisplayList()
  }
}

/**
 * The window's glass layer: one per window root, its direct child, left out of the backdrop's
 * recording (`GlassBackdrop.register`). Draws each surface's glass, then its content, in the order
 * they arrived; takes no touch.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class WindowGlass private constructor(private val root: ViewGroup) : View(root.context) {
  private val surfaces = ArrayList<WindowSurface>()
  private val backdrop = GlassBackdrop.forRoot(root)
  private val limits = Rect()
  private val menu = GlassMenuConfigRecord()
  private val rootAt = IntArray(2)
  private val ownAt = IntArray(2)
  // The page under the glass, one band per run of surfaces whose sampled regions share rows (a tab
  // bar and its FAB are one): each band's lens is a layer of its own, so the page there is drawn
  // once a frame and every glass in the band blurs that layer, where each glass used to draw the
  // page's display list again into its own layer (on Home, three times a frame while it scrolls).
  // The pixels are the same: the band holds the page at its own place, whole pixels, unscaled.
  private val bands = ArrayList<Rect>()
  private val bandLenses = ArrayList<so.oxy.bloom.glassmenu.backdrop.GlassLens>()
  // Each drawn surface's sampled region this frame, in the order they arrived.
  private val bandOf = LinkedHashMap<WindowSurface, Rect>()
  private val reach = RectF()
  private val region = Rect()
  // The page drawn once into a layer as it is laid out (a few times, as the feed fills it): the
  // GPU's pipelines for its draws into a layer are made then, not mid-fling when the page first
  // reaches the glass (CreateGraphicsPipeline-CompileAfterCacheMiss, 7-13 ms a frame, in
  // "flush layers"). It is drawn through one clipped pixel at near-zero alpha.
  private val warm = RenderNode("BloomMaterial.warmPage")
  private var warmedVersion = -1
  private var warms = 0
  // The draws the feed brings under the glass only later (an image under a rounded clip, an avatar,
  // an emoji, a gradient, a border), drawn once into a small layer as the page first shows: their
  // GPU programs are made then, not when such a row first scrolls into the band mid-fling (new
  // programs in "flush layers", 3-15 ms each: new content always enters the screen through the band
  // at the bottom, so warming the page as it is cannot reach it). One clip kind a frame.
  private val warmOps = RenderNode("BloomMaterial.warmOps")
  private var opsStep = 0

  init {
    setWillNotDraw(false)
  }

  fun add(surface: WindowSurface) {
    if (surfaces.isEmpty()) {
      root.addView(this, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      backdrop.register(this) { surfaces.firstOrNull()?.base ?: android.graphics.Color.BLACK }
    }
    surfaces.add(surface)
    invalidate()
  }

  fun remove(surface: WindowSurface) {
    if (!surfaces.remove(surface)) return
    bandOf.remove(surface)
    if (surfaces.isEmpty()) {
      for (lens in bandLenses) lens.release()
      bandLenses.clear()
      warm.discardDisplayList()
      backdrop.unregister(this)
      root.removeView(this)
      byRoot.remove(root)
    }
    invalidate()
  }

  /** Where the root is in the window (its views' window positions, less this). */
  fun rootOffset(): Offset {
    root.getLocationInWindow(rootAt)
    return Offset(rootAt[0].toFloat(), rootAt[1].toFloat())
  }

  override fun onDraw(canvas: Canvas) {
    // In picture in picture the window shows the video alone (`PictureInPictureHost`): no glass over it.
    if (!canvas.isHardwareAccelerated || BloomPictureInPicture.active) return
    root.getLocationInWindow(rootAt)
    getLocationInWindow(ownAt)
    val ox = (ownAt[0] - rootAt[0]).toFloat()
    val oy = (ownAt[1] - rootAt[1]).toFloat()
    limits.set(0, 0, root.width, root.height)
    canvas.save()
    canvas.translate(-ox, -oy)
    warmPage(canvas)
    warmOps(canvas)
    // Every drawn surface's state first, then the bands their glass samples.
    bandOf.clear()
    for (surface in surfaces) {
      val rect = surface.rect
      if (rect.width() < 1f || rect.height() < 1f || !surface.visible()) continue
      val state = surface.state
      prepareLensState(state, surface.jelly, rect.left, rect.top, rect.width(), rect.height(), surface.corner, surface.dark, surface.trigger, menu, surface.density)
      if (sampledRegion(surface, state)) bandOf[surface] = Rect(region)
    }
    joinBands()
    val sources = bandSources()
    for (surface in surfaces) {
      val area = bandOf[surface] ?: continue
      val band = bandIndex(area)
      if (band < 0) continue
      val rect = surface.rect
      val state = surface.state
      surface.renderer.prepare(state)
      surface.renderer.drawGlass(canvas, sources[band], state, limits)
      if (surface.renderer.warmPipelines(canvas)) postInvalidateOnAnimation()
      // The content's recording was dropped: the view records it again, and the next frame has it.
      if (!surface.content.hasDisplayList()) {
        surface.record()
        continue
      }
      val save = canvas.save()
      canvas.translate(state.incoming.left, state.incoming.top)
      canvas.scale(state.incoming.width() / rect.width(), state.incoming.height() / rect.height())
      canvas.drawRenderNode(surface.content)
      canvas.restoreToCount(save)
    }
    canvas.restore()
  }

  /**
   * The page's region the surface's glass samples (root px, in [region]): its capture bounds and
   * the blur's reach (`GlassRenderer.drawGlass`'s guard, at its widest: the menu's blur), on the
   * band grid so a press's jelly does not move it. False when none of it is on screen.
   */
  private fun sampledRegion(surface: WindowSurface, state: GlassSurfaceState): Boolean {
    val d = surface.density
    val guard = max(2f * d, max(menu.blur, surface.trigger.blur) * d * 2f) + 2f
    reach.set(state.captureBounds)
    reach.inset(-guard, -guard)
    region.set(
      max(floorTo(reach.left), limits.left),
      max(floorTo(reach.top), limits.top),
      min(ceilTo(reach.right), limits.right),
      min(ceilTo(reach.bottom), limits.bottom),
    )
    return !region.isEmpty
  }

  /**
   * The bands: the surfaces' regions, joined while two share rows (a band grown onto another's
   * rows takes it in), top to bottom.
   */
  private fun joinBands() {
    bands.clear()
    for (area in bandOf.values) bands.add(Rect(area))
    var joined = true
    while (joined) {
      joined = false
      outer@ for (i in bands.indices) {
        for (j in i + 1 until bands.size) {
          if (bands[i].top < bands[j].bottom && bands[i].bottom > bands[j].top) {
            bands[i].union(bands[j])
            bands.removeAt(j)
            joined = true
            break@outer
          }
        }
      }
    }
    bands.sortBy { it.top }
  }

  private fun bandIndex(area: Rect): Int = bands.indexOfFirst { it.top <= area.top && it.bottom >= area.bottom }

  /** Each band's lens node, a layer (its still at rest, the page while the band changes). */
  private fun bandSources(): List<RenderNode> {
    while (bandLenses.size > bands.size) bandLenses.removeAt(bandLenses.size - 1).release()
    while (bandLenses.size < bands.size) {
      bandLenses.add(backdrop.lens().also { it.node.setUseCompositingLayer(true, null) })
    }
    return bands.indices.map { bandLenses[it].sample(bands[it]) }
  }

  private fun warmPage(canvas: Canvas) {
    if (warms >= WARM_PAGES || backdrop.version == warmedVersion || !backdrop.node.hasDisplayList()) return
    warmedVersion = backdrop.version
    warms++
    warm.setPosition(0, 0, root.width, root.height)
    warm.setUseCompositingLayer(true, null)
    warm.setAlpha(WARM_ALPHA)
    val recording = warm.beginRecording(root.width, root.height)
    recording.drawRenderNode(backdrop.node)
    warm.endRecording()
    val save = canvas.save()
    canvas.clipRect(0f, 0f, 1f, 1f)
    canvas.drawRenderNode(warm)
    canvas.restoreToCount(save)
    // Drawn this frame only: its layer goes with the next.
    postOnAnimation { warm.discardDisplayList() }
  }

  private fun warmOps(canvas: Canvas) {
    if (opsStep >= OpWarm.STEPS || !backdrop.node.hasDisplayList()) return
    warmOps.setPosition(0, 0, OpWarm.SIZE, OpWarm.SIZE)
    warmOps.setUseCompositingLayer(true, null)
    warmOps.setAlpha(WARM_ALPHA)
    val recording = warmOps.beginRecording(OpWarm.SIZE, OpWarm.SIZE)
    OpWarm.draw(recording, opsStep)
    warmOps.endRecording()
    val save = canvas.save()
    canvas.clipRect(0f, 0f, 1f, 1f)
    canvas.drawRenderNode(warmOps)
    canvas.restoreToCount(save)
    opsStep++
    if (opsStep < OpWarm.STEPS) postInvalidateOnAnimation() else postOnAnimation { warmOps.discardDisplayList() }
  }

  companion object {
    private val byRoot = java.util.WeakHashMap<ViewGroup, WindowGlass>()

    fun obtain(root: ViewGroup): WindowGlass = byRoot.getOrPut(root) { WindowGlass(root) }

    /** Every window's glass drawn again (picture in picture came or went). */
    fun invalidateAll() = byRoot.values.forEach { it.invalidate() }

    /** A band's edges, on this grid (px): a pressed glass's jelly stays inside its band. */
    private const val BAND_GRID = 32
    private const val WARM_PAGES = 4
    private const val WARM_ALPHA = .004f

    private fun floorTo(v: Float) = Math.floorDiv(kotlin.math.floor(v).toInt(), BAND_GRID) * BAND_GRID
    private fun ceilTo(v: Float) = -Math.floorDiv(-kotlin.math.ceil(v).toInt(), BAND_GRID) * BAND_GRID
  }
}

// bloom-lens's GlassMenuAndroidView constants (its companion is internal to the Expo module).
private const val FIELD_STEP = 4f
private const val REST_CAPTURE_MARGIN = 16f
private const val REST_GUARD = 24f

/**
 * A lens's state, as bloom-lens's base at rest sets it (`prepareRest` and `applyLight`): its shape
 * at `left, top` (px, the backdrop's coordinates) deformed by the jelly, a capsule unless `corner`
 * is smaller, the trigger's material with no menu and no refraction band, and the jelly's light.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private fun prepareLensState(
  state: GlassSurfaceState,
  jelly: GlassJelly,
  left: Float,
  top: Float,
  width: Float,
  height: Float,
  corner: Float?,
  dark: Boolean,
  trigger: GlassTriggerConfigRecord,
  menu: GlassMenuConfigRecord,
  density: Float,
) {
  state.incoming.set(0f, 0f, width, height)
  state.lockedFieldStep = 0f
  jelly.deformControl(state.incoming, density, trigger.jelly)
  state.incoming.offset(left, top)
  state.captureBounds.set(left, top, left + width, top + height)
  state.captureBounds.inset(-REST_CAPTURE_MARGIN * density, -REST_CAPTURE_MARGIN * density)
  val capsule = min(state.incoming.width(), state.incoming.height()) / 2f
  val radius = min(corner ?: capsule, capsule)
  state.radiusX = radius
  state.radiusY = radius
  state.hasSource = false
  state.members.clear()
  state.smoothing = 0f
  state.lensHeight = 0f
  state.lensAmount = 0f
  state.materialProgress = 0f
  state.surfaceOpacity = 1f
  state.dark = dark
  state.config = menu
  state.trigger = trigger
  // A press shows no light on a control (no pool under the finger, no lift, no rim glare): its feedback is the jelly's scale alone
  // (ADR 0014). A menu's own press keeps its light (`GlassMenuSession`).
  state.poolGain = 0f
  state.pressLift = 0f
  state.rimLift = 0f
}


/**
 * `.blur()`: the view floats over the content as an island (Bloom's `BlurIsland`), a capsule unless
 * a `corner` names its radius: the window's lens where the device has the engine
 * ([bloomWindowLens]), else the material's body over the floating level's fill.
 */
fun Modifier.bloomBlur(corner: Dp = Dp.Infinity): Modifier = composed {
  if (LocalSheetContent.current) return@composed bloomGlass(GlassValue.regular, corner)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return@composed bloomWindowLens(GlassValue.regular, corner)
  bloomMaterial(materialShape(corner), Colors.popover)
}

/**
 * `.blur(radius)`: the view's own pixels blurred by a Gaussian of `radius` points, past its bounds as the web's `filter: blur()` and
 * SwiftUI's `.blur(radius:)` draw it (a photo's blurred bands beside a reel); 0 draws it sharp. `.blur()` is the island above.
 */
fun Modifier.bloomBlur(radius: Number): Modifier {
  val r = radius.toFloat()
  return if (r > 0f) this.blur(r.dp, androidx.compose.ui.draw.BlurredEdgeTreatment.Unbounded) else this
}

/**
 * A scrolling container's gestures with the material's stretch at its edges, as Compose's own
 * lists and pager draw it (the platform's overscroll): a container of the runtime's own (the
 * paging list on `LazyLayout`) scrolls through this, so the stretch stays the material's.
 */
fun Modifier.bloomEdgeScroll(
  state: androidx.compose.foundation.gestures.ScrollableState,
  orientation: androidx.compose.foundation.gestures.Orientation,
  reverseDirection: Boolean,
  flingBehavior: androidx.compose.foundation.gestures.FlingBehavior,
): Modifier = composed {
  val stretch = androidx.compose.foundation.rememberOverscrollEffect()
  this.overscroll(stretch).scrollable(
    state = state,
    orientation = orientation,
    overscrollEffect = stretch,
    reverseDirection = reverseDirection,
    flingBehavior = flingBehavior,
  )
}

/** A capsule (`Dp.Infinity`) or a rounded rectangle. */
fun materialShape(corner: Dp): Shape = if (corner == Dp.Infinity) RoundedCornerShape(50) else RoundedCornerShape(corner)

/** A surface's press: the engine's jelly, run each frame while it moves, and the press's haptic. */
private class MaterialPress(val modifier: Modifier)

@Composable @androidx.compose.ui.UiComposable
private fun rememberMaterialPress(): MaterialPress {
  val density = LocalDensity.current.density
  val jelly = remember { GlassJelly() }
  var frame by remember { mutableIntStateOf(0) }
  val rect = remember { RectF() }
  val modifier = Modifier
    .lensPress(jelly, true) { frame++ }
    .graphicsLayer {
      // Read each frame of the jelly: the layer is drawn again, never measured again.
      frame.let { }
      val w = size.width
      val h = size.height
      if (w <= 0f || h <= 0f) return@graphicsLayer
      rect.set(0f, 0f, w, h)
      jelly.deformControl(rect, density, 1f)
      scaleX = rect.width() / w
      scaleY = rect.height() / h
      translationX = rect.centerX() - w / 2f
      translationY = rect.centerY() - h / 2f
      transformOrigin = TransformOrigin.Center
    }
  return remember(modifier) { MaterialPress(modifier) }
}

/**
 * A long press's vibration, Android's `LONG_PRESS` (what React Native's Pressable gives a long
 * press): here because the material is the runtime's one place that vibrates (`material_gate`).
 */
@Composable @androidx.compose.ui.UiComposable
fun rememberLongPressTick(): () -> Unit {
  val haptics = androidx.compose.ui.platform.LocalHapticFeedback.current
  val vibrates = LocalHapticsEnabled.current
  return remember(haptics, vibrates) {
    {
      if (vibrates) haptics.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress)
    }
  }
}

/**
 * A selection's tick (a tab chosen in the bar, a segment picked): the lens engine's press haptic,
 * as Bloom's tab bar ticks on a tab's press. Here because the material is the one place that
 * vibrates (`material_gate`).
 */
@Composable @androidx.compose.ui.UiComposable
fun rememberSelectionTick(): () -> Unit {
  val view = LocalView.current
  val vibrates = LocalHapticsEnabled.current
  return remember(view, vibrates) { { if (vibrates) GlassFeedback.tick(view) } }
}

/**
 * A scrub's tick (a finger drawn across a chart plot or a sparkline, one per category it passes): Android's
 * `SEGMENT_FREQUENT_TICK`, the light tick of a slider's steps. Here because the material is the one place that vibrates
 * (`material_gate`).
 */
@Composable @androidx.compose.ui.UiComposable
fun rememberScrubTick(): () -> Unit {
  val haptics = androidx.compose.ui.platform.LocalHapticFeedback.current
  val vibrates = LocalHapticsEnabled.current
  return remember(haptics, vibrates) {
    {
      if (vibrates) haptics.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.SegmentFrequentTick)
    }
  }
}

/**
 * A gesture's threshold crossed (a pull to refresh let go past it would refresh): Android's own threshold tick (14+), a clock tick before.
 * Here because the material is the one place that vibrates (`material_gate`).
 */
@Composable @androidx.compose.ui.UiComposable
fun rememberThresholdTick(): () -> Unit {
  val view = LocalView.current
  val vibrates = LocalHapticsEnabled.current
  val constant =
    if (android.os.Build.VERSION.SDK_INT >= 34) android.view.HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
    else android.view.HapticFeedbackConstants.CLOCK_TICK
  return remember(view, vibrates) { { if (vibrates) view.performHapticFeedback(constant) } }
}

/** Whether what is drawn may vibrate (`.haptics(…)`): every vibration of the runtime asks it. */
val LocalHapticsEnabled = androidx.compose.runtime.staticCompositionLocalOf { true }

/**
 * `.haptics(false)`: nothing inside vibrates, a long press, a selection's tick and the material's press
 * included; `.haptics(true)` is the default again, whatever a view above said. The runtime vibrates in
 * this file only (`material_gate`), so this is the one place that can say it may not.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomHaptics(enabled: Boolean, content: @Composable () -> Unit) {
  androidx.compose.runtime.CompositionLocalProvider(LocalHapticsEnabled provides enabled, content = content)
}

/**
 * The backdrop of an overlay in its own window (a sheet, a menu's sheet): the app behind it
 * blurred under the scrim (spec.glass.scrim, ADR 0015). The presenting window follows the fade
 * on Android 12+ where the device allows cross-window blur. Otherwise the overlay selects a
 * protective scrim or a solid surface.
 */
object OverlayBackdrop {
  /** The blur behind the window at rest, in dp (spec.glass.scrim, the web's `--scrim-filter`). */
  const val BLUR_DP = GlassTokens.ScrimBlurDp

  /** The scrim's colour and its share over the window (spec.glass.scrim, the web's `--scrim-color`). */
  val wash = Color(GlassTokens.ScrimColor)
  const val WASH_ALPHA = GlassTokens.ScrimAlpha
  val fill = wash.copy(alpha = WASH_ALPHA)
}

/** The same dimming layer for a sheet, a dialog and an adaptive viewer. */
fun Modifier.bloomBackdrop(progress: () -> Float): Modifier =
  bloomBackdrop(OverlayBackdrop.fill, progress)

internal fun Modifier.bloomBackdrop(fill: Color, progress: () -> Float): Modifier = drawBehind {
  val p = progress().coerceIn(0f, 1f)
  if (p > 0f) drawRect(fill.copy(alpha = fill.alpha * p))
}

/** Follow Android's blur policy even when the cover shares the window.
 * A change in power saving mode switches to the same solid fallback. */
@Composable @androidx.compose.ui.UiComposable
internal fun backdropBlurEnabled(presenter: View): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !presenter.isHardwareAccelerated) return false
  val manager = presenter.context.getSystemService(android.view.WindowManager::class.java) ?: return false
  var enabled by remember(manager) { mutableStateOf(manager.isCrossWindowBlurEnabled) }
  DisposableEffect(manager) {
    val listener = java.util.function.Consumer<Boolean> { enabled = it }
    manager.addCrossWindowBlurEnabledListener(listener)
    onDispose { manager.removeCrossWindowBlurEnabledListener(listener) }
  }
  return enabled
}

/** Only the presenting scene goes through the filter. Retain its display list
 * in the inner layer and scale both axes and the blur radius together. The
 * photograph, text and controls always draw at the window's full resolution. */
@Composable @androidx.compose.ui.UiComposable
internal fun Modifier.coverBackdrop(progress: () -> Float): Modifier {
  val layer = rememberGraphicsLayer()
  return drawWithContent {
    val radius = OverlayBackdrop.BLUR_DP * density * progress().coerceIn(0f, 1f)
    if (radius < .5f || size.isEmpty()) {
      layer.renderEffect = null
      drawContent()
    } else {
      val sample = IntSize((size.width / 4f).roundToInt().coerceAtLeast(1), (size.height / 4f).roundToInt().coerceAtLeast(1))
      val sx = sample.width / size.width
      val sy = sample.height / size.height
      // The host keeps the scene in a stable graphics layer. The
      // recorded command references that live layer, not a bitmap of
      // the screen. Radius changes only update the filter.
      if (layer.renderEffect == null || layer.size != sample) {
        layer.record(size = sample) {
          scale(sx, sy, Offset.Zero) { this@drawWithContent.drawContent() }
        }
      }
      layer.renderEffect = BlurEffect(radius * sx, radius * sy, TileMode.Clamp)
      scale(1f / sx, 1f / sy, Offset.Zero) { drawLayer(layer) }
    }
  }
}

/** Blur behind a separate window without recomposing the overlay. */
@Composable @androidx.compose.ui.UiComposable
fun BloomWindowBlur(window: Window, presenter: View, progress: () -> Float): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !backdropBlurEnabled(presenter)) return false
  val density = LocalDensity.current.density
  val presence by rememberUpdatedState(progress)
  val root = presenter.rootView
  LaunchedEffect(root, window, density) {
    try {
      androidx.compose.runtime.snapshotFlow {
        (OverlayBackdrop.BLUR_DP * density * presence().coerceIn(0f, 1f)).roundToInt()
      }.collect { radius -> PresenterBlur.update(root, window, radius) }
    } finally {
      PresenterBlur.update(root, window, 0)
    }
  }
  return true
}

/**
 * Blur the presenting scene, including its glass, in the same frames as
 * the scrim. A change to WindowManager's blurBehindRadius alone need not
 * redraw a stationary window. A second overlay can open as the first
 * leaves, so only the last release clears the effect on their shared root.
 */
@RequiresApi(Build.VERSION_CODES.S)
private object PresenterBlur {
  private val requests = mutableMapOf<View, MutableMap<Window, Int>>()

  fun update(root: View, window: Window, radius: Int) {
    if (radius == 0 && root !in requests) return
    val layers = requests.getOrPut(root) { mutableMapOf() }
    val before = layers.values.maxOrNull()
    if (radius == 0) layers.remove(window) else layers[window] = radius
    if (layers.isEmpty()) requests.remove(root)
    val after = layers.values.maxOrNull()
    if (before == after) return
    val effect = after?.toFloat()?.let { px ->
      android.graphics.RenderEffect.createBlurEffect(px, px, android.graphics.Shader.TileMode.CLAMP)
    }
    root.setRenderEffect(effect)
  }
}

/**
 * What a feed draws, as the band's layer draws it: each of these once under each kind of clip
 * Compose gives a row (none, a rounded rect, a circle, a path), so the GPU programs of a row that
 * reaches the glass only later already exist ([WindowGlass]'s warmOps).
 */
private object OpWarm {
  const val SIZE = 96
  const val STEPS = 4
  private val paint = android.graphics.Paint()
  private val software by lazy {
    android.graphics.Bitmap.createBitmap(16, 16, android.graphics.Bitmap.Config.ARGB_8888).apply {
      eraseColor(0xFF3366CC.toInt())
      setPixel(0, 0, 0x80FFFFFF.toInt())
    }
  }
  // Images arrive as hardware bitmaps (Coil's default).
  private val hardware by lazy { software.copy(android.graphics.Bitmap.Config.HARDWARE, false) }
  private val gradient = android.graphics.LinearGradient(0f, 0f, 0f, 20f, 0x00000000, 0x99000000.toInt(), android.graphics.Shader.TileMode.CLAMP)

  fun draw(c: Canvas, step: Int) {
    val save = c.save()
    when (step) {
      1 -> c.clipPath(android.graphics.Path().apply { addRoundRect(RectF(1f, 1f, 95f, 95f), 12f, 12f, android.graphics.Path.Direction.CW) })
      2 -> c.clipPath(android.graphics.Path().apply { addRoundRect(RectF(1f, 1f, 95f, 95f), 47f, 47f, android.graphics.Path.Direction.CW) })
      3 -> c.clipPath(android.graphics.Path().apply {
        moveTo(48f, 1f)
        cubicTo(90f, 1f, 95f, 6f, 95f, 48f)
        cubicTo(95f, 90f, 90f, 95f, 48f, 95f)
        cubicTo(6f, 95f, 1f, 90f, 1f, 48f)
        cubicTo(1f, 6f, 6f, 1f, 48f, 1f)
        close()
      })
    }
    val p = paint
    p.reset()
    p.isAntiAlias = true
    p.color = 0xFF202020.toInt()
    c.drawRect(0f, 0f, 40f, 10f, p)
    p.color = 0x80FF0000.toInt()
    c.drawRect(3.5f, 12.25f, 40.5f, 20.75f, p)
    p.color = 0xFF00AA00.toInt()
    c.drawRoundRect(42f, 0f, 94f, 20f, 10f, 10f, p)
    c.drawRoundRect(42f, 22f, 94f, 40f, 6f, 3f, p)
    p.color = 0x99336699.toInt()
    c.drawCircle(12f, 34f, 10f, p)
    c.drawOval(24f, 24f, 40f, 44f, p)
    p.style = android.graphics.Paint.Style.STROKE
    p.strokeWidth = 1f
    c.drawRoundRect(2f, 46f, 40f, 58f, 6f, 6f, p)
    c.drawCircle(52f, 52f, 6f, p)
    p.strokeWidth = 2f
    c.drawLine(62f, 46f, 94f, 58f, p)
    p.style = android.graphics.Paint.Style.FILL
    c.drawPath(android.graphics.Path().apply { moveTo(66f, 42f); lineTo(94f, 42f); lineTo(80f, 56f); close() }, p)
    p.shader = gradient
    c.drawRect(0f, 60f, 30f, 80f, p)
    p.shader = null
    p.isFilterBitmap = true
    c.drawBitmap(software, android.graphics.Rect(2, 2, 14, 14), RectF(32f, 60f, 62f, 90f), p)
    c.drawBitmap(hardware, android.graphics.Rect(2, 2, 14, 14), RectF(64f, 60f, 94f, 90f), p)
    p.alpha = 128
    c.drawBitmap(hardware, null, RectF(0f, 80f, 16f, 96f), p)
    p.alpha = 255
    p.isFilterBitmap = false
    c.drawBitmap(hardware, 18f, 80f, p)
    c.drawBitmap(software, 18f, 80f, null)
    val layer = c.saveLayerAlpha(0f, 0f, 20f, 20f, 128)
    c.drawRect(0f, 0f, 20f, 20f, p)
    c.restoreToCount(layer)
    p.color = 0xFF000000.toInt()
    p.textSize = 14f
    c.drawText("Ag", 36f, 94f, p)
    c.drawText("\uD83D\uDE00", 60f, 94f, p)
    c.restoreToCount(save)
  }
}


