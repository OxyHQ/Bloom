// Shared elements on Android (`.sharedElement(id)`): a view that is the same thing on two screens of a stack (a post's video in the feed
// and the player of its page) moves between them as the stack changes screen, as the DOM's (`shared-element.ts`) does.
//
// One value drives it, the pushed screen's own way in and out (`RouteEntry.out`: 0 in front, 1 gone): the push's spring, the Back that
// lets it go and the predictive back gesture, which moves it with the finger. So the move is interruptible (a Back during the push turns
// it round from where it is) and follows the gesture, with nothing of its own to keep in step. While a screen moves from a shared view
// under it, it fades over the screen it covers instead of sliding, and the view itself is drawn above both screens (the stack's overlay,
// the view's own drawing recorded in a graphics layer): from the box of the view it leaves, covering it and clipped to it at its corner,
// to its own box and corner, about one curve. The view it leaves is not drawn meanwhile, so the picture is on screen once.
//
// The picture is the view's own, drawn live: a video in it plays on through the move (`Video.kt` hands the same media3 player from the
// feed's view to the page's, with its frame), and a picture in it is the one already decoded.
package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** A layer of a stack: its key ([SharedElements.BASE] for the root or the tab pages), how far out it is (0 in front, 1 gone), a sheet or not. */
internal class SharedLayer(val key: Long, val out: () -> Float, val sheet: Boolean = false)

internal val LocalSharedLayer = staticCompositionLocalOf<SharedLayer?> { null }
internal val LocalSharedElements = staticCompositionLocalOf<SharedElements?> { null }

/** A shared view: its id, its layer, where it is (its coordinates, read as it is drawn), its corner in px, and its drawing. */
internal class SharedNode(var id: String, val layer: SharedLayer) {
  var coords: LayoutCoordinates? = null
  var corner = 0f
  var picture: GraphicsLayer? = null

  /** Whether its drawing has been recorded for the overlay this move: until it has, the view it leaves stays drawn. */
  var recorded = false
}

/**
 * A stack's shared views. A view on a pushed screen whose id a view of the layer under it has is that view's destination: while the
 * screen is out at all ([SharedLayer.out] above 0) it moves from that view, which is not drawn meanwhile.
 */
internal class SharedElements(private val layerBelow: (Long) -> Long?) {
  /** Read where it is drawn (the overlay, a source's alpha), so a view that comes or goes draws them again. */
  private val nodes = androidx.compose.runtime.mutableStateListOf<SharedNode>()

  /** The view of each id last pressed: of several of the same id on a screen (a post quoted and its own), the one a move leaves from. */
  private val pressed = HashMap<String, SharedNode>()

  fun add(node: SharedNode) {
    nodes.add(node)
  }

  fun remove(node: SharedNode) {
    nodes.remove(node)
    if (pressed[node.id] === node) pressed.remove(node.id)
  }

  fun press(node: SharedNode) {
    pressed[node.id] = node
  }

  /**
   * The view [node] moves from: the one of its id pressed on the layer under its own, placed. A view nothing pressed stays with its screen
   * (a post opened by its text keeps its video in the row), as on the web.
   */
  fun sourceOf(node: SharedNode): SharedNode? {
    if (node.layer.sheet || node.layer.key == BASE) return null
    val below = layerBelow(node.layer.key) ?: return null
    return pressed[node.id]?.takeIf { it !== node && it.layer.key == below && it.coords?.isAttached == true }
  }

  /** Whether [node] moves now: its screen is out at all and a view under it shares its id. */
  fun flying(node: SharedNode): Boolean = node.layer.out() > 0f && sourceOf(node) != null

  /** Whether [node] is the view a destination moving now leaves from: it is not drawn meanwhile. */
  fun hidden(node: SharedNode): Boolean =
    nodes.any { it !== node && it.id == node.id && it.recorded && it.layer.out() > 0f && sourceOf(it) === node }

  /** Whether the screen of [key] moves from a shared view under it: it fades over the screen it covers instead of sliding. */
  fun zooms(key: Long): Boolean = nodes.any { it.layer.key == key && sourceOf(it) != null }

  /** The moving views, drawn above both screens at their frame (the stack's overlay, at [origin] in the root). */
  fun drawFlights(scope: androidx.compose.ui.graphics.drawscope.DrawScope, origin: androidx.compose.ui.geometry.Offset) {
    for (node in nodes.toList()) {
      val out = node.layer.out()
      if (out <= 0f) continue
      val source = sourceOf(node) ?: continue
      val to = node.coords?.takeIf { it.isAttached }?.boundsInRoot() ?: continue
      val from = source.coords?.takeIf { it.isAttached }?.boundsInRoot() ?: continue
      val picture = node.picture?.takeIf { node.recorded } ?: continue
      if (to.width <= 0f || to.height <= 0f || from.width <= 0f || from.height <= 0f) continue
      val f = sharedFlightFrame(
        from.left, from.top, from.width, from.height, to.left, to.top, to.width, to.height, source.corner, node.corner, 1f - out,
      )
      val clip = RoundRect(f.clipLeft, f.clipTop, f.clipRight, f.clipBottom, CornerRadius(f.radius, f.radius))
      with(scope) {
        translate(f.left - origin.x, f.top - origin.y) {
          scale(f.scale, f.scale, pivot = androidx.compose.ui.geometry.Offset.Zero) {
            clipPath(Path().apply { addRoundRect(clip) }) { drawLayer(picture) }
          }
        }
      }
    }
  }

  companion object {
    /** The key of a stack's base: its root, or its tab pages. */
    const val BASE = Long.MIN_VALUE
  }
}

/**
 * `.sharedElement(id)`: the view is the one of [id] on its screen. On a screen pushed over a view of the same id it moves from that view
 * as the screen comes and back into it as the screen goes ([SharedElements]); [corner] is its own corner (its chain's `.corner`).
 */
fun Modifier.bloomSharedElement(id: String, corner: Dp = 0.dp): Modifier = composed {
  val elements = LocalSharedElements.current
  val layer = LocalSharedLayer.current
  if (elements == null || layer == null) return@composed this
  val node = remember(elements, layer) { SharedNode(id, layer) }
  node.id = id
  node.corner = with(LocalDensity.current) { corner.toPx() }
  val picture = rememberGraphicsLayer()
  node.picture = picture
  DisposableEffect(elements, node) {
    elements.add(node)
    onDispose { elements.remove(node) }
  }
  this
    .pointerInput(elements, node) {
      awaitPointerEventScope {
        while (true) {
          val event = awaitPointerEvent(PointerEventPass.Initial)
          if (event.type == PointerEventType.Press) elements.press(node)
        }
      }
    }
    .onPlaced { node.coords = it }
    // The view a move leaves from is not drawn while the other stands in for it.
    .graphicsLayer { alpha = if (elements.hidden(node)) 0f else 1f }
    // Moving, the view's drawing is recorded and the stack's overlay draws it at its frame; at rest it draws where it is.
    .drawWithContent {
      if (elements.flying(node)) {
        picture.record { this@drawWithContent.drawContent() }
        node.recorded = true
      } else {
        node.recorded = false
        drawContent()
      }
    }
}

/** The overlay over a stack's layers where its moving shared views are drawn. */
@Composable
internal fun SharedElementOverlay(elements: SharedElements, modifier: Modifier = Modifier) {
  val origin = remember { arrayOfNulls<LayoutCoordinates>(1) }
  androidx.compose.foundation.layout.Box(
    modifier
      .onPlaced { origin[0] = it }
      .drawWithContent {
        drawContent()
        val at = origin[0]?.takeIf { it.isAttached }?.boundsInRoot()?.topLeft ?: androidx.compose.ui.geometry.Offset.Zero
        elements.drawFlights(this, at)
      },
  )
}
