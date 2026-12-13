// `Pager($page) { … }` on Android, as the DOM's `pager.ts` draws it: the pages side by side, each the pager's size, one in front,
// swiped one at a time. A drag follows the finger; a fling past half a page per second, or a drag past half a page, turns one page.
// The binding is the page in front, both ways: a settled swipe writes it, and a page written there is turned to.
//
// `.pageTransition(.cube)` turns the pages as the outside of a cube while they move (each about the edge it shares with its
// neighbour), `.fade` fades them across in place, `.slide` (the default) only slides. Each page is placed in its own draw layer from
// the pager's position, so a drag and a turn move layers and recompose nothing. Under reduced motion (animations off) a cube fades.
package so.oxy.bloom.ui

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.pageLeft
import androidx.compose.ui.semantics.pageRight
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.LayoutDirection
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Binding

enum class PageTransition { slide, cube, fade }

/** The pages on each side of the one in front that the count form draws: the one a turn shows next. */
private const val NEAR_PAGES = 1L

/**
 * `Pager($page, count) { index in … }` (Compose's `HorizontalPager(pageCount) { page -> … }`, the DOM's `PagerPages`): a page for each index
 * below [count], laid out as [Pager]'s are, of which [page] composes only the one in front and the one on each side of it (the page a turn
 * shows is ready); every page is the pager's own box, which holds a far page's room with nothing in it.
 */
@Composable @androidx.compose.ui.UiComposable
fun Pager(
  selection: Binding<Long>,
  count: Long,
  pageTransition: PageTransition = PageTransition.slide,
  modifier: Modifier = Modifier,
  page: @Composable (Long) -> Unit,
) {
  Pager(selection, pageTransition, modifier) {
    val front = selection.value
    for (index in 0L until count) {
      key(index) {
        // Measured at the pager's size, as a page is: the page drawn in it gets that size too.
        androidx.compose.foundation.layout.Box(propagateMinConstraints = true) {
          if (abs(index - front) <= NEAR_PAGES) page(index)
        }
      }
    }
  }
}

/** The pages [content] draws (each root it emits is one page), side by side, the one at [selection] in front. */
@Composable @androidx.compose.ui.UiComposable
fun Pager(
  selection: Binding<Long>,
  pageTransition: PageTransition = PageTransition.slide,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val scope = rememberCoroutineScope()
  val context = LocalContext.current
  val still = remember(context) {
    android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
  }
  val transition = if (still && pageTransition == PageTransition.cube) PageTransition.fade else pageTransition
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  // Where the pager is, in pages from the first (fractional mid-drag), its width and its page count, all read where it places.
  var position by remember { mutableFloatStateOf(selection.value.toFloat()) }
  var width by remember { mutableIntStateOf(0) }
  var count by remember { mutableIntStateOf(0) }
  var dragging by remember { mutableStateOf(false) }
  var settling by remember { mutableStateOf<Job?>(null) }
  val last = { (count - 1).coerceAtLeast(0) }
  val settle: (Int, Float) -> Unit = { target, velocity ->
    settling?.cancel()
    settling = scope.launch {
      animate(position, target.toFloat(), velocity, spring(stiffness = Spring.StiffnessMediumLow)) { value, _ -> position = value }
      if (selection.value != target.toLong()) selection.set(target.toLong())
    }
  }
  // A page written to the binding is turned to.
  LaunchedEffect(selection.value) {
    val wanted = selection.value.toInt()
    if (!dragging && abs(position - wanted) > 0.001f) settle(wanted, 0f)
  }
  val drag = rememberDraggableState { delta ->
    if (width > 0) position = (position - (if (rtl) -delta else delta) / width).coerceIn(0f, last().toFloat())
  }
  Layout(
    content,
    modifier
      .clipToBounds()
      .semantics {
        pageLeft { settle((position.roundToInt() + if (rtl) 1 else -1).coerceIn(0, last()), 0f); true }
        pageRight { settle((position.roundToInt() + if (rtl) -1 else 1).coerceIn(0, last()), 0f); true }
      }
      .draggable(
        drag,
        Orientation.Horizontal,
        onDragStarted = {
          settling?.cancel()
          dragging = true
        },
        onDragStopped = { velocity ->
          dragging = false
          val pagesPerSecond = (if (rtl) velocity else -velocity) / width.coerceAtLeast(1)
          val target = when {
            pagesPerSecond > 0.5f -> floor(position).toInt() + 1
            pagesPerSecond < -0.5f -> ceil(position).toInt() - 1
            else -> position.roundToInt()
          }.coerceIn(0, last())
          settle(target, pagesPerSecond)
        },
      ),
  ) { measurables, constraints ->
    val w = constraints.fillWidth()
    val h = constraints.fillHeight()
    width = w
    count = measurables.size
    val pages = measurables.map { it.measure(Constraints.fixed(w, h)) }
    layout(w, h) {
      pages.forEachIndexed { index, page ->
        val offset = index - position
        val x = if (transition == PageTransition.fade) 0 else ((if (rtl) -offset else offset) * w).roundToInt()
        page.placeWithLayer(x, 0) {
          val near = abs(offset) < 1f
          when (transition) {
            PageTransition.cube -> {
              alpha = if (near) 1f else 0f
              cameraDistance = 12f * density
              transformOrigin = TransformOrigin(if ((offset < 0f) != rtl) 1f else 0f, 0.5f)
              rotationY = 90f * (if (rtl) -offset else offset)
            }
            PageTransition.fade -> alpha = (1f - abs(offset)).coerceIn(0f, 1f)
            PageTransition.slide -> alpha = if (abs(offset) < 1.5f) 1f else 0f
          }
        }
      }
    }
  }
}
