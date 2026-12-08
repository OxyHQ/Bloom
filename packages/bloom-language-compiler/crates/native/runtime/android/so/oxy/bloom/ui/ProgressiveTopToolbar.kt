package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.heightIn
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

  /** [length] is the ramp's: it never exceeds the band (a band shorter than the ramp is all ramp). The top band's content
   * comes back on the top edge's smoothstep ([ProgressiveEdgeRamp.topStops]), the same curve as the blur strip over it. */
  fun locate(owner: Any, lower: Boolean, band: LayoutCoordinates, length: Int, opacity: Float, bounds: Rect) {
    val screen = coordinates ?: return
    if (!screen.isAttached || !band.isAttached) return
    val rect = screen.localBoundingBoxOf(band, clipBounds = false)
    bounds.set(rect.left.roundToInt(), rect.top.roundToInt(), rect.right.roundToInt(), rect.bottom.roundToInt())
    val ramp = minOf(length, bounds.height())
    val changed =
      if (lower) readingEdges.set(owner, lower, bounds, ramp, opacity)
      else readingEdges.set(owner, lower, bounds, ramp, opacity, ProgressiveEdgeRamp.topStops, ProgressiveEdgeRamp.topCovered)
    if (changed) revision.intValue++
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
  // The bottom edge keeps its ramp. The top edge's is a smoothstep, and it lives inside the band: the band ends
  // where the toolbar's row ends and the ramp's length is `min(lengthDp, band height)` (a short band is all ramp).
  val stops = remember(fromBottom) {
    val positions = if (fromBottom) ProgressiveEdgeRamp.stops else ProgressiveEdgeRamp.topStops
    val colors = if (fromBottom) ProgressiveEdgeRamp.transitionColors else ProgressiveEdgeRamp.topTransitionColors
    Array(positions.size) { i ->
      val j = if (fromBottom) positions.lastIndex - i else i
      val at = positions[j]
      (if (fromBottom) 1f - at else at) to Color(colors[j])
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
    // `heightIn(max)` then `fillMaxHeight`: min(lengthDp, the band's height), with nothing measured.
    Canvas(Modifier
      .align(if (fromBottom) Alignment.TopCenter else Alignment.BottomCenter)
      .fillMaxWidth().heightIn(max = ProgressiveEdgeRamp.lengthDp.dp).fillMaxHeight()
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
