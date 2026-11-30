@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)

package so.oxy.bloom.ui

import android.view.Choreographer
import android.view.View
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.layout.LazyLayout
import androidx.compose.foundation.lazy.layout.LazyLayoutItemProvider
import androidx.compose.foundation.lazy.layout.LazyLayoutPrefetchState
import androidx.compose.foundation.lazy.layout.PrefetchRequest
import androidx.compose.foundation.lazy.layout.PrefetchRequestScope
import androidx.compose.foundation.lazy.layout.PrefetchScheduler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ScrollAxisRange
import androidx.compose.ui.semantics.pageDown
import androidx.compose.ui.semantics.pageUp
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.verticalScrollAxisRange
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Identifiable

/**
 * A paging list's place: [position] in pages from the first (fractional mid-swipe), the page
 * nearest it ([currentPage]), and the page it last came to rest on ([settledPage]).
 */
@Stable
internal class PagingState {
  var position by mutableFloatStateOf(0f)
  var pageCount by mutableIntStateOf(0)

  /** The page's height and width in px, as last measured (not snapshot state). */
  var pageHeight = 0
  var pageWidth = 0

  val currentPage by derivedStateOf {
    position.roundToInt().coerceIn(0, (pageCount - 1).coerceAtLeast(0))
  }
  var settledPage by mutableIntStateOf(0)

  val scrollable = ScrollableState { delta -> consume(delta) }

  private fun consume(delta: Float): Float {
    val size = pageHeight
    if (size <= 0) return 0f
    val max = (pageCount - 1).coerceAtLeast(0).toFloat()
    val next = (position + delta / size).coerceIn(0f, max)
    val consumed = (next - position) * size
    position = next
    return consumed
  }

  /** Scrolls to [page] with the pager's spring, from where it is. */
  suspend fun animateScrollToPage(page: Int) {
    val target = page.coerceIn(0, (pageCount - 1).coerceAtLeast(0))
    scrollable.scroll { settle(target, 0f) }
  }

  suspend fun ScrollScope.settle(target: Int, velocity: Float) {
    val size = pageHeight
    if (size <= 0) return
    var last = position * size
    animate(
      initialValue = last,
      targetValue = target.toFloat() * size,
      initialVelocity = velocity,
      animationSpec = spring(stiffness = Spring.StiffnessMediumLow, visibilityThreshold = 0.5f),
    ) { value, _ ->
      last += scrollBy(value - last)
    }
    // At rest on the page itself: a float's error would leave the list a hair off it, measured
    // as mid-swipe, and the page beyond the window composed there and then.
    position = target.toFloat()
  }

  /** Where the list is, a page itself when within [SNAP] of one. */
  fun resting(count: Int): Float {
    val clamped = position.coerceIn(0f, (count - 1).coerceAtLeast(0).toFloat())
    val nearest = clamped.roundToInt().toFloat()
    return if (abs(clamped - nearest) < SNAP) nearest else clamped
  }

  companion object {
    const val SNAP = 0.001f
  }
}

/**
 * One page per fling, as Compose's pager and React Native's `pagingEnabled` go: past
 * [VELOCITY] the next page in the fling's direction, else the nearest one.
 */
private class PagingFling(private val state: PagingState, private val density: Density) : FlingBehavior {
  override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
    val position = state.position
    val threshold = with(density) { VELOCITY.toPx() }
    val target = when {
      initialVelocity > threshold -> floor(position).toInt() + 1
      initialVelocity < -threshold -> ceil(position).toInt() - 1
      else -> position.roundToInt()
    }.coerceIn(0, (state.pageCount - 1).coerceAtLeast(0))
    with(state) { settle(target, initialVelocity) }
    return 0f
  }

  companion object {
    val VELOCITY = 400.dp
  }
}

/**
 * The paging list's prefetch, in slices of a frame. Each run starts after a vsync's own work (a
 * frame callback, then a message behind that frame's traversal) and ends [MARGIN_NS] before the
 * next vsync (the display's interval read at each run) and lasts at most [SLICE_NS]: a vsync
 * that draws nothing leaves that much, one that draws a frame what that frame left. Compose's own scheduler gives a request
 * unbounded time when the frame looks idle, and a video page drawing at 30 fps on a 120 Hz
 * display looks idle between its frames: the next page was composed, applied and measured in
 * one 10–16 ms run (Videos on the Pixel 8a). A request that will not start in its slice (a step
 * longer than it on average) waits for a vsync with more room; after [STALL_TURNS] such turns it
 * is given one whole interval, so it is never starved and never takes more than a frame.
 */
internal class PagingPrefetch(private val view: View) : PrefetchScheduler, Runnable, Choreographer.FrameCallback {
  private val requests = ArrayDeque<PrefetchRequest>()
  private var scheduled = false
  private var frameStart = 0L
  private var stalled = 0
  private val scope = object : PrefetchRequestScope {
    var deadline = 0L
    override fun availableTimeNanos(): Long = maxOf(0L, deadline - System.nanoTime())
  }

  override fun schedulePrefetch(prefetchRequest: PrefetchRequest) {
    requests.addLast(prefetchRequest)
    if (!scheduled) {
      scheduled = true
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  override fun doFrame(frameTimeNanos: Long) {
    frameStart = frameTimeNanos
    // Behind this vsync's traversal, in what is left of it.
    view.post(this)
  }

  override fun run() {
    if (requests.isEmpty() || !view.isAttachedToWindow || view.windowVisibility != View.VISIBLE) {
      scheduled = false
      return
    }
    val now = System.nanoTime()
    val rate = view.display?.refreshRate?.takeIf { it >= 30f } ?: 60f
    val interval = (1_000_000_000L / rate).toLong()
    scope.deadline = if (stalled >= STALL_TURNS) {
      now + interval - MARGIN_NS
    } else {
      // At most [SLICE_NS] even when the display is at 60 Hz between touches: a touch that comes
      // in the middle of a slice waits for it.
      minOf(frameStart + interval - MARGIN_NS, now + SLICE_NS)
    }
    while (requests.isNotEmpty() && scope.availableTimeNanos() > 0) {
      val started = System.nanoTime()
      val request = requests.first()
      if (with(request) { scope.execute() }) {
        stalled = if (System.nanoTime() - started < STALL_NS) stalled + 1 else 0
        break
      }
      requests.removeFirst()
      stalled = 0
    }
    if (requests.isEmpty()) {
      scheduled = false
    } else {
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  companion object {
    const val MARGIN_NS = 1_000_000L
    const val SLICE_NS = 5_000_000L
    const val STALL_NS = 200_000L
    const val STALL_TURNS = 8
  }
}

/** How long a paging list rests before the page two away against the last swipe is composed. */
private const val REVERSE_IDLE_MS = 1_000L
private const val READY_POLL_MS = 50L

/**
 * A paging `VirtualList` on Compose's `LazyLayout`: each row a page the list's height, keyed by
 * its id, one page per fling. The front page and the pages beside it are composed and laid out
 * (beside it, out of sight), as Compose's pager with `beyondViewportPageCount = 1` and React
 * Native's windowed FlatList do, so a neighbour's video has its surface before it slides in.
 * Once the list comes to rest, the page two away in the way the last swipe went is composed and
 * measured ahead in slices of a frame ([PagingPrefetch]), so the page the next swipe brings into
 * the window is ready: the work is done between swipes, never in one long run as a swipe starts.
 * Once that page is ready and the list has rested a second more, the page two away the other way
 * is composed too, so a swipe back finds its page ready as well.
 */
@Composable
internal fun <T : Identifiable> PagedList(
  items: List<T>,
  state: PagingState,
  modifier: Modifier,
  row: @Composable (VirtualListRow<T>) -> Unit,
) {
  val latest by rememberUpdatedState(items)
  val latestRow by rememberUpdatedState(row)
  state.pageCount = items.size
  val provider by remember(state) {
    derivedStateOf {
      val list = latest
      val draw = latestRow
      object : LazyLayoutItemProvider {
        override val itemCount: Int get() = list.size

        @Composable
        override fun Item(index: Int, key: Any) {
          // Warm about the page it rests on, not the one nearest mid-swipe: the window's videos
          // change their decoders after a settle, never in a frame of the swipe.
          val warm = abs(index - state.settledPage) <= 1
          CompositionLocalProvider(LocalVideoWarm provides warm) {
            draw(VirtualListRow(list[index], index.toLong()))
          }
        }

        override fun getKey(index: Int): Any = list[index].id

        override fun getIndex(key: Any): Int = list.indexOfFirst { it.id == key }
      }
    }
  }
  // The page it rests on keeps its place when rows come or go before it.
  val anchor = remember(state) { arrayOfNulls<String>(1) }
  LaunchedEffect(items) {
    val key = anchor[0] ?: return@LaunchedEffect
    val index = items.indexOfFirst { it.id == key }
    if (index >= 0 && index != state.settledPage && !state.scrollable.isScrollInProgress) {
      state.position = index.toFloat()
      state.settledPage = index
    }
  }
  val view = LocalView.current
  val scheduler = remember(view) { PagingPrefetch(view) }
  val prefetch = remember(scheduler) { LazyLayoutPrefetchState(prefetchScheduler = scheduler) }
  // At rest: the settled page, and the pages two away composed ahead.
  LaunchedEffect(state, prefetch) {
    val handles = HashMap<Int, LazyLayoutPrefetchState.PrefetchHandle>()
    // The pages whose prefetch has composed and measured them.
    val ready = HashSet<Int>()
    // The way the last swipe went (down the list at first): the page two away that way is next.
    // Both ways at each settle composed one more page in the frames after it, and measured worse
    // on the Pixel 8a; the other way's page waits until that one is ready and the list has rested
    // [REVERSE_IDLE_MS], so a reversal finds its page composed without crowding the swipe after.
    var forward = true
    var reverse: Job? = null
    snapshotFlow { state.scrollable.isScrollInProgress to state.position }.collect { (scrolling, position) ->
      reverse?.cancel()
      reverse = null
      if (scrolling) return@collect
      val page = position.roundToInt().coerceIn(0, (state.pageCount - 1).coerceAtLeast(0))
      if (page != state.settledPage) forward = page > state.settledPage
      state.settledPage = page
      anchor[0] = latest.getOrNull(page)?.id
      val next = if (forward) page + 2 else page - 2
      val back = if (forward) page - 2 else page + 2
      for ((index, handle) in handles.entries.toList()) {
        // The other way's page, prefetched at an earlier rest on this page, is kept.
        if (index == next || index == back) continue
        handles.remove(index)
        ready.remove(index)
        // A page the window took is the list's now: cancelling its handle would dispose it.
        if (abs(index - page) > 1) handle.cancel()
      }
      val w = state.pageWidth
      val h = state.pageHeight
      if (w <= 0 || h <= 0) return@collect
      val schedule = { index: Int ->
        if (index in 0 until state.pageCount && index !in handles) {
          handles[index] = prefetch.schedulePrecompositionAndPremeasure(index, Constraints.fixed(w, h)) {
            ready.add(index)
          }
        }
      }
      schedule(next)
      if (back !in 0 until state.pageCount || back in handles) return@collect
      reverse = launch {
        // Ready, or nothing to prefetch that way (the list's end).
        while (next in 0 until state.pageCount && next !in ready) delay(READY_POLL_MS)
        delay(REVERSE_IDLE_MS)
        if (!state.scrollable.isScrollInProgress && state.settledPage == page) schedule(back)
      }
    }
  }
  // While it is on screen the video pool lends up to three decoders: the front page's and its
  // neighbours', each prepared paused (warm), so a page change only plays and pauses.
  DisposableEffect(Unit) {
    VideoPool.pagerShown()
    onDispose { VideoPool.pagerGone() }
  }
  // The pages the window holds: the page it rests on, or the two a swipe is between, and one more
  // each side. Derived, so the list is measured again only when the window changes, never for
  // each frame of a swipe: a swipe only moves the pages (the placement below reads the position).
  val window by remember(state) {
    derivedStateOf {
      val count = state.pageCount
      if (count == 0) IntRange.EMPTY
      else {
        val position = state.resting(count)
        val first = floor(position).toInt()
        val last = if (position - first > 0f) first + 1 else first
        (first - 1).coerceAtLeast(0)..(last + 1).coerceAtMost(count - 1)
      }
    }
  }
  val density = LocalDensity.current
  val fling = remember(state, density) { PagingFling(state, density) }
  val scope = rememberCoroutineScope()
  LazyLayout(
    itemProvider = { provider },
    modifier = modifier
      .fillMaxSize()
      .clipToBounds()
      .semantics {
        verticalScrollAxisRange = ScrollAxisRange(
          value = { state.position },
          maxValue = { (state.pageCount - 1).coerceAtLeast(0).toFloat() },
        )
        pageUp {
          if (state.currentPage <= 0) return@pageUp false
          scope.launch { state.animateScrollToPage(state.currentPage - 1) }
          true
        }
        pageDown {
          if (state.currentPage >= state.pageCount - 1) return@pageDown false
          scope.launch { state.animateScrollToPage(state.currentPage + 1) }
          true
        }
      }
      .bloomEdgeScroll(
        state = state.scrollable,
        orientation = Orientation.Vertical,
        // Down the list as the finger goes up, as a column scrolls.
        reverseDirection = true,
        flingBehavior = fling,
      ),
    prefetchState = prefetch,
  ) { constraints ->
    val w = constraints.maxWidth
    val h = constraints.maxHeight
    state.pageWidth = w
    state.pageHeight = h
    val count = provider.itemCount
    if (count == 0 || h <= 0) return@LazyLayout layout(w, maxOf(h, 0)) {}
    val page = Constraints.fixed(w, h)
    val placed = window.filter { it < count }.map { index -> index to compose(index).map { it.measure(page) } }
    layout(w, h) {
      // Read here, in the placement: a swipe's frame places the pages again, and measures nothing.
      val position = state.resting(count)
      for ((index, placeables) in placed) {
        val y = ((index - position) * h).roundToInt()
        // Each page on its own layer: moving it moves the layer, and nothing of the page is drawn
        // again (placed in the list's own layer, every frame of a swipe recorded all three pages).
        for (placeable in placeables) placeable.placeWithLayer(0, y)
      }
    }
  }
}
