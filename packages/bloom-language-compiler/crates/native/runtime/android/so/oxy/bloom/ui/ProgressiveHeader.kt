package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

internal class ScreenBackdrop(val layer: GraphicsLayer, val background: Color) {
  var coordinates: LayoutCoordinates? = null
}

internal val LocalScreenBackdrop = staticCompositionLocalOf<ScreenBackdrop?> { null }

/** The normal content draw records once into a retained display list. There is no
 * screen bitmap, second composition, frame callback or input/semantics overlay. */
internal fun Modifier.recordScreenBackdrop(source: ScreenBackdrop?): Modifier =
  if (source == null) this else onGloballyPositioned { source.coordinates = it }.drawWithContent {
    source.layer.record { this@drawWithContent.drawContent() }
    drawLayer(source.layer)
  }

/** Blur only the bounded header band, then fade it down to the unfiltered page.
 * The status inset is above the screen content's origin. */
@Composable
internal fun ProgressiveHeaderEdge(source: GraphicsLayer?, top: Dp, fill: Color, modifier: Modifier) {
  val density = LocalDensity.current
  val radius = with(density) { 20.dp.toPx() }
  val blur = remember(source, radius) { if (source == null) null else BlurEffect(radius, radius, TileMode.Clamp) }
  val mask = remember {
    val stops = Array(ProgressiveEdgeRamp.stops.size) { i ->
      ProgressiveEdgeRamp.stops[i] to Color(ProgressiveEdgeRamp.colors[i])
    }
    Brush.verticalGradient(*stops)
  }
  Canvas(modifier
    .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
    .drawWithContent {
      drawContent()
      drawRect(mask, blendMode = BlendMode.DstIn)
    }
    .graphicsLayer { renderEffect = blur; clip = true }
  ) {
    if (source != null) {
      translate(top = top.toPx()) { drawLayer(source) }
      drawRect(fill.copy(alpha = 0.25f))
    } else {
      drawRect(fill)
    }
  }
}
