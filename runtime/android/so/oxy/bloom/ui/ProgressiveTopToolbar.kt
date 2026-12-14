package so.oxy.bloom.ui

import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned

/**
 * The content of a screen (or of a sheet's card), recorded once for the glass over it to sample: its toolbars' islands, and the glass in
 * the content itself ([LocalContentBackdrop]), which the content's host draws over the content ([ContentGlassHost]) so that no glass is
 * part of what it samples. [view] is the window's view the content is drawn in: a glass in another window (a popover, a sheet over this
 * screen) never samples it. The toolbars' edges are plain gradients of the surface (ADR 0015) and read nothing of it.
 */
internal class ScreenBackdrop(val layer: GraphicsLayer, val background: Color, val view: android.view.View? = null) {
  var coordinates: LayoutCoordinates? = null
  /** The content's own glass, drawn by [ContentGlassHost] in the order it arrived. */
  internal val glass = ArrayList<ContentGlass>()
  /** Where the host is ([ContentGlassHost]). */
  internal var host: LayoutCoordinates? = null
  /** Read by the host's draw: a glass that moved, drew its content again or pressed asks the host to draw again. */
  internal val frame = androidx.compose.runtime.mutableIntStateOf(0)

  /** Asks the host to draw again, from any draw or layout callback (the write is not read where it is made). */
  internal fun redraw() {
    androidx.compose.runtime.snapshots.Snapshot.withoutReadObservation { frame.intValue = frame.intValue + 1 }
  }

  /**
   * What the screen's chrome paints under its own glass, over the content ([chromeBacking]): a top toolbar's fill (a bar's, or the docked
   * fill once a sticky row is held under it) and its edge, a bottom toolbar's edge. A glass in the chrome samples the content and then
   * these, each where it is drawn, so it sits on the fill it is drawn over, as the web's `backdrop-filter` reads the toolbar's `::after`. A
   * state list: a glass that drew before a fill arrived draws again.
   */
  internal val backings = androidx.compose.runtime.mutableStateListOf<ChromeBacking>()

  /**
   * The views pinned over the content's rows ([pinnedOverContent]: a list's sticky row, a profile's tab strip held under the toolbar). The
   * content's glass is drawn by its host after the whole content ([ContentGlassHost]); a glass in a row that scrolls under a pinned row is
   * cut where that row covers it, so nothing of the content paints over the stuck chrome.
   */
  internal val pinned = androidx.compose.runtime.mutableStateListOf<PinnedRow>()
}

/** A layer of the screen's chrome that its glass sits on ([ScreenBackdrop.backings]): its recording and where it is. */
internal class ChromeBacking(val layer: GraphicsLayer) {
  var coordinates: LayoutCoordinates? = null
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
internal fun Modifier.chromeBacking(source: ScreenBackdrop?): Modifier = if (source == null) this else composed {
  val layer = rememberGraphicsLayer()
  val backing = remember(source, layer) { ChromeBacking(layer) }
  DisposableEffect(source, backing) {
    source.backings.add(backing)
    onDispose { source.backings.remove(backing) }
  }
  onGloballyPositioned { backing.coordinates = it }.drawWithContent {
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
  if (source == null) this else onGloballyPositioned { source.coordinates = it }.drawWithContent {
    // The wallpaper is below this layer. Covering ink removes it from both the normal
    // scene and the retained backdrop sampled by the optical controls.
    if (RecomposeProbe.on) android.util.Log.v(RecomposeProbe.TAG, "BackdropRecord")
    source.layer.record { this@drawWithContent.drawContent() }
    drawLayer(source.layer)
  }
