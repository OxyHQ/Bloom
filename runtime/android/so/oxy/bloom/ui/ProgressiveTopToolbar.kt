package so.oxy.bloom.ui

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned

/** The screen's content, recorded once for the optical controls (the glass of the toolbars' islands) to sample. The toolbars' edges are
 * plain gradients of the surface (ADR 0015) and read nothing of it. */
internal class ScreenBackdrop(val layer: GraphicsLayer, val background: Color) {
  var coordinates: LayoutCoordinates? = null
}

internal val LocalScreenBackdrop = staticCompositionLocalOf<ScreenBackdrop?> { null }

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
