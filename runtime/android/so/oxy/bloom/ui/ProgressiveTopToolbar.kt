package so.oxy.bloom.ui

import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.layer.CompositingStrategy
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.geometry.Offset

/**
 * LayoutCoordinates is mutable. Reading the object alone cannot invalidate a
 * plate that stays still when its source moves, or vice versa. Track only the
 * placement, never a scrolling bitmap. The child layers remain live on the GPU.
 */
internal class BackdropPosition {
  private var location: LayoutCoordinates? = null
  private val origin = androidx.compose.runtime.mutableStateOf(Offset.Unspecified)

  fun placed(at: LayoutCoordinates) {
    location = at
    origin.value = at.positionInWindow()
  }

  fun read(): LayoutCoordinates? {
    origin.value
    return location?.takeIf { it.isAttached }
  }
}

/** Drawn under a particular set of lenses, in order, in the same window. */
internal open class ChromeLayers(private val outer: ChromeLayers? = null) {
  /**
   * What the screen's chrome paints under its own glass, over the content ([chromeBacking]): a top toolbar's fill (a bar's, or the docked
   * fill once a sticky row is held under it) and its edge, a bottom toolbar's edge. A glass in the chrome samples the content and then
   * these, each where it is drawn, so it sits on the fill it is drawn over, as the web's `backdrop-filter` reads the toolbar's `::after`. A
   * state list: a glass that drew before a fill arrived draws again.
   */
  internal val backings = androidx.compose.runtime.mutableStateListOf<ChromeBacking>()
  internal val depth: Int = (outer?.depth ?: -1) + 1

  // A single recording can sit below several overlays. Share it outwards only:
  // a lower plate must never sample itself or any of the layers above it.
  internal fun register(backing: ChromeBacking) {
    // A replaced scroll view can register after an existing gradient. Order
    // the layers by their position in the stack once, when joining it.
    val above = backings.indexOfFirst { it.depth < backing.depth }
    if (above < 0) backings.add(backing) else backings.add(above, backing)
    outer?.register(backing)
  }

  internal fun unregister(backing: ChromeBacking) {
    backings.remove(backing)
    outer?.unregister(backing)
  }
}

// The scroll viewport and any intermediate overlay contribute only to the local
// stack, never to the backdrop of the whole screen.
internal val LocalOverlayContent = staticCompositionLocalOf<ChromeLayers?> { null }
internal val LocalOverlayLens = staticCompositionLocalOf<ChromeLayers?> { null }

/**
 * The content of a screen (or of a sheet's card), recorded once for the glass over it to sample: its toolbars' islands, and the glass in
 * the content itself ([LocalContentBackdrop]), which the content's host draws over the content ([ContentGlassHost]) so that no glass is
 * part of what it samples. [view] is the window's view the content is drawn in: a glass in another window (a popover, a sheet over this
 * screen) never samples it. The toolbars' edges are plain gradients of the surface (ADR 0015) and read nothing of it.
 */
internal class ScreenBackdrop(val layer: GraphicsLayer, val background: Color, val view: android.view.View? = null) : ChromeLayers() {
  val position = BackdropPosition()

  // A WebView supplies one hardware draw functor. Replaying it through every lens at
  // a different clip changes Chromium's notion of the visible tiles. Composite the
  // existing viewport once on the GPU while it contains any such surfaces. The
  // texture is sized to the viewport, even if a document is thousands of lines long.
  private var surfaces = 0

  @androidx.compose.runtime.Composable @androidx.compose.ui.UiComposable
  internal fun SinglePassSurface() {
    DisposableEffect(this) {
      if (++surfaces == 1) layer.compositingStrategy = CompositingStrategy.Offscreen
      onDispose {
        if (--surfaces == 0) layer.compositingStrategy = CompositingStrategy.Auto
      }
    }
  }

  /** The content's own glass, drawn by [ContentGlassHost] in the order it arrived. */
  internal val glass = ArrayList<ContentGlass>()
  /** Where the host is ([ContentGlassHost]). */
  internal var host: LayoutCoordinates? = null
  /** Read by the host's draw: a glass that moved, drew its content again or pressed asks the host to draw again. */
  private val frame = androidx.compose.runtime.mutableIntStateOf(0)
  private var pending = false

  internal fun beginDraw() {
    frame.intValue
    pending = false
  }

  /** Moved rows share a host. Invalidate it once until it starts its next draw. */
  internal fun redraw() {
    if (pending) return
    pending = true
    androidx.compose.runtime.snapshots.Snapshot.withoutReadObservation { frame.intValue = frame.intValue + 1 }
  }

  /**
   * The views pinned over the content's rows ([pinnedOverContent]: a list's sticky row, a profile's tab strip held under the toolbar). The
   * content's glass is drawn by its host after the whole content ([ContentGlassHost]); a glass in a row that scrolls under a pinned row is
   * cut where that row covers it, so nothing of the content paints over the stuck chrome.
   */
  internal val pinned = androidx.compose.runtime.mutableStateListOf<PinnedRow>()
}

/** Each screen or full-screen cover owns the layer behind its floating controls, in its own window. */
@androidx.compose.runtime.Composable @androidx.compose.ui.UiComposable
internal fun rememberScreenBackdrop(background: Color?): ScreenBackdrop? {
  if (android.os.Build.VERSION.SDK_INT < 33) return null
  val layer = rememberGraphicsLayer()
  val view = androidx.compose.ui.platform.LocalView.current
  val base = background ?: LocalBacking.current ?: LocalContentBackdrop.current?.takeIf { it.view === view }?.background ?: Colors.page
  return remember(layer, base, view) { ScreenBackdrop(layer, base, view) }
}

/** A layer of the screen's chrome that its glass sits on ([ScreenBackdrop.backings]): its recording and where it is. */
internal class ChromeBacking(val layer: GraphicsLayer, val depth: Int) {
  val position = BackdropPosition()
}

/** A view pinned over the content's rows ([ScreenBackdrop.pinned]): where it is drawn. */
internal class PinnedRow {
  var coordinates: LayoutCoordinates? = null
}

/** The pinned row a view is in: its own glass is drawn over it, never cut by it ([ScreenBackdrop.pinned]). */
internal val LocalPinnedRow = staticCompositionLocalOf<PinnedRow?> { null }

/**
 * Paints the view as it is and tells the screen's glass it is there ([ScreenBackdrop.backings]): what this view paints is what a glass of
 * the chrome over it composites on, from its first frame. The recording is the view's own, by reference: a fill whose alpha follows the
 * scroll (the docked fill, in a layer inside it) changes what the glass reads with nothing recorded again.
 */
internal fun Modifier.chromeBacking(source: ChromeLayers?): Modifier = if (source == null) this else composed {
  val layer = rememberGraphicsLayer()
  val backing = remember(source, layer) { ChromeBacking(layer, source.depth) }
  DisposableEffect(source, backing) {
    source.register(backing)
    onDispose { source.unregister(backing) }
  }
  onGloballyPositioned { backing.position.placed(it) }.drawWithContent {
    layer.record { this@drawWithContent.drawContent() }
    drawLayer(layer)
  }
}

/**
 * A view pinned over the content's rows (a list's sticky row): the content's glass under it is cut where it is ([ScreenBackdrop.pinned]),
 * and a glass of its own is drawn over it. Placed after the modifiers that move it (its pin's offset), so its place is where it is drawn.
 */
internal fun Modifier.pinnedOverContent(source: ScreenBackdrop?, row: PinnedRow): Modifier = if (source == null) this else composed {
  DisposableEffect(source, row) {
    source.pinned.add(row)
    onDispose {
      source.pinned.remove(row)
      source.redraw()
    }
  }
  onGloballyPositioned { row.coordinates = it; source.redraw() }
}

internal val LocalScreenBackdrop = staticCompositionLocalOf<ScreenBackdrop?> { null }

/** The backdrop of the content a view is in: a glass there is drawn by the content's host over it ([ContentGlassHost]), sampling it. */
internal val LocalContentBackdrop = staticCompositionLocalOf<ScreenBackdrop?> { null }

/** The normal content draw records once into a retained display list. There is no
 * screen bitmap, second composition, frame callback or input/semantics overlay. */
internal fun Modifier.recordScreenBackdrop(source: ScreenBackdrop?): Modifier =
  if (source == null) this else onGloballyPositioned { source.position.placed(it) }.drawWithContent {
    // The wallpaper is below this layer. Covering ink removes it from both the normal
    // scene and the retained backdrop sampled by the optical controls.
    if (RecomposeProbe.on) android.util.Log.v(RecomposeProbe.TAG, "BackdropRecord")
    source.layer.record { this@drawWithContent.drawContent() }
    drawLayer(source.layer)
  }
