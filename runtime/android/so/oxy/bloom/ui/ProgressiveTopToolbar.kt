package so.oxy.bloom.ui

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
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
