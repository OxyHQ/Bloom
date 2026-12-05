package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Alignment
import android.graphics.Rect
import kotlin.math.roundToInt
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import so.oxy.bloom.glassmenu.backdrop.ReadingEdges

internal class ScreenBackdrop(val layer: GraphicsLayer, val background: Color) {
  var coordinates: LayoutCoordinates? = null
  val readingEdges = ReadingEdges()
  val revision = mutableIntStateOf(0)

  fun locate(owner: Any, lower: Boolean, band: LayoutCoordinates, length: Int, opacity: Float, bounds: Rect) {
    val screen = coordinates ?: return
    if (!screen.isAttached || !band.isAttached) return
    val rect = screen.localBoundingBoxOf(band, clipBounds = false)
    bounds.set(rect.left.roundToInt(), rect.top.roundToInt(), rect.right.roundToInt(), rect.bottom.roundToInt())
    if (readingEdges.set(owner, lower, bounds, length, opacity)) revision.intValue++
  }
}

internal val LocalScreenBackdrop = staticCompositionLocalOf<ScreenBackdrop?> { null }

/** The normal content draw records once into a retained display list. There is no
 * screen bitmap, second composition, frame callback or input/semantics overlay. */
internal fun Modifier.recordScreenBackdrop(source: ScreenBackdrop?): Modifier =
  if (source == null) this else onGloballyPositioned { source.coordinates = it }.drawWithContent {
    // The wallpaper is below this layer. Covering ink removes it from both the normal
    // scene and the retained backdrop sampled by the optical controls.
    @Suppress("UNUSED_VARIABLE") val revision = source.revision.intValue
    if (RecomposeProbe.on) android.util.Log.v(RecomposeProbe.TAG, "BackdropRecord")
    source.layer.record {
      source.readingEdges.draw(drawContext.canvas.nativeCanvas) { this@drawWithContent.drawContent() }
    }
    drawLayer(source.layer)
  }

/** The same untinted backdrop pass for either floating screen edge. Both bands
 * use the window location of the recorded scene, including the status bar and IME. */
@Composable
internal fun ProgressiveScreenEdge(source: ScreenBackdrop?, fromBottom: Boolean, modifier: Modifier, opacity: () -> Float = { 1f }) {
  if (source == null || android.os.Build.VERSION.SDK_INT < 31) return
  val density = LocalDensity.current
  val radius = with(density) { ProgressiveEdgeRamp.radiusDp.dp.toPx() }
  val blur = remember(radius) { BlurEffect(radius, radius, TileMode.Clamp) }
  val stops = remember(fromBottom) {
    Array(ProgressiveEdgeRamp.stops.size) { i ->
      val j = if (fromBottom) ProgressiveEdgeRamp.stops.lastIndex - i else i
      val at = ProgressiveEdgeRamp.stops[j]
      (if (fromBottom) 1f - at else at) to Color(ProgressiveEdgeRamp.transitionColors[j])
    }
  }
  val owner = remember { Any() }
  val bounds = remember { Rect() }
  val lengthPx = with(density) { ProgressiveEdgeRamp.lengthDp.dp.roundToPx() }
  DisposableEffect(source, fromBottom) {
    onDispose { if (source.readingEdges.remove(owner, fromBottom)) source.revision.intValue++ }
  }
  val bandPosition = remember { androidx.compose.runtime.mutableStateOf<LayoutCoordinates?>(null) }
  val stripPosition = remember { androidx.compose.runtime.mutableStateOf<LayoutCoordinates?>(null) }
  Box(modifier.onGloballyPositioned { band ->
    bandPosition.value = band
    source.locate(owner, fromBottom, band, lengthPx, opacity(), bounds)
  }) {
    // The underlying screen paints the entire covered area itself. Only this strip
    // mixes filtered pixels as normal reading content gives way to the wallpaper.
    Canvas(Modifier
      .align(if (fromBottom) Alignment.TopCenter else Alignment.BottomCenter)
      .fillMaxWidth().height(ProgressiveEdgeRamp.lengthDp.dp)
      .onGloballyPositioned { stripPosition.value = it }
      .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
      .drawWithCache {
        val mask = Brush.verticalGradient(*stops)
        onDrawWithContent { drawContent(); drawRect(mask, blendMode = BlendMode.DstIn) }
      }
      .graphicsLayer { renderEffect = blur; clip = true }
    ) {
      val band = bandPosition.value
      val strip = stripPosition.value
      val scene = source.coordinates
      if (band?.isAttached == true && strip?.isAttached == true && scene?.isAttached == true) {
        source.locate(owner, fromBottom, band, lengthPx, opacity(), bounds)
        val offset = strip.localPositionOf(scene, Offset.Zero)
        translate(left = offset.x, top = offset.y) { drawLayer(source.layer) }
      }
    }
  }
}
