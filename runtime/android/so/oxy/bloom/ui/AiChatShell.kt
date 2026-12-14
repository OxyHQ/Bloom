package so.oxy.bloom.ui

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Binding
import kotlin.math.abs

/** The chat drawer reveals the navigation behind the same conversation. Only its graphics layer
 * moves during touch or animation; the list, editor and their measured bounds remain in place. */
@Composable @androidx.compose.ui.UiComposable
fun AiChatShell(
  content: @Composable () -> Unit,
  sidebar: @Composable () -> Unit,
  mobileSidebar: (@Composable () -> Unit)? = null,
  navOpen: Binding<Boolean>? = null,
  sidebarWidth: Dp = 260.dp,
  collapsedSidebarWidth: Dp = 80.dp,
  sidebarCollapsed: Boolean = false,
  closeLabel: String? = null,
  modifier: Modifier = Modifier,
  // What the docked sidebar shows instead of `sidebar`: its narrow form (a rail), in a column `railWidth` wide. The drawer shows
  // `mobileSidebar`, else `sidebar` (the DOM's `chat-shell.ts`).
  rail: (@Composable () -> Unit)? = null,
  railWidth: Dp? = null,
  // The room the docked page keeps from the window's edge and from the column (Gemies' 12, Mention's 8): its top, end and
  // bottom, and its start too when the sidebar is folded; the column's top and foot line up with it.
  paneGap: Dp = 0.dp,
  // The docked page is at most this wide, the column and the page centred together (Mention's 620).
  pageMaxWidth: Dp? = null,
  // The page is the window's own colour, not the page fill (a flat shell's: BloomUI's `AppShell(presentation: .flat)`), as the DOM's
  // `.bl-chat-shell[data-plain]` draws it: the theme's background in both schemes.
  plain: Boolean = false,
) {
  var internal by rememberSaveable { mutableStateOf(false) }
  val open = navOpen?.get?.invoke() ?: internal
  val commit by rememberUpdatedState<(Boolean) -> Unit> { next ->
    if (navOpen == null) internal = next else navOpen.set(next)
  }
  val motion = remember { SidebarMotion(open) }
  val scope = rememberCoroutineScope()
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val sign = if (rtl) -1f else 1f
  val sidebarFocus = remember { FocusRequester() }
  val pageFocus = remember { FocusRequester() }
  val density = LocalDensity.current
  val gestures = WindowInsets.systemGestures
  val foreground = if (plain) BloomTheme.palette.background else Colors.page
  // The revealed menu sits on the page's own background, as the web draws it (`--background`); the docked rail of
  // a wide window is the sidebar's colour.
  val background = BloomTheme.palette.background
  val dock = BloomTheme.palette.sidebar
  val closeDescription = closeLabel ?: LocalContext.current.getString(android.R.string.cancel)
  val inFront = LocalBackInFront.current
  val outerVisible = LocalLayerVisible.current
  BoxWithConstraints(modifier.fillMaxSize().clipToBounds().background(background)) {
    val wide = maxWidth >= 1024.dp
    val docked = when {
      sidebarCollapsed -> collapsedSidebarWidth
      rail != null -> railWidth ?: sidebarWidth
      else -> sidebarWidth
    }
    val width = (if (wide) docked else sidebarWidth)
      .coerceIn(0.dp, if (wide) maxWidth else (maxWidth - 56.dp).coerceAtLeast(0.dp))
    // Docked, the column and the page are centred together, the page at most `pageMaxWidth` wide (CSS's
    // `minmax(0, var(--bl-chat-page-max, 1fr))` beside the column, `justify-content: center`).
    val pageRoom = (maxWidth - width).coerceAtLeast(0.dp)
    val page = if (wide && pageMaxWidth != null) minOf(pageRoom, pageMaxWidth) else pageRoom
    val lead = if (wide) (maxWidth - width - page).coerceAtLeast(0.dp) / 2 else 0.dp
    val travel = with(density) { (width + REVEAL_INSET).toPx() }
    var prepared by remember { mutableStateOf(false) }
    // Give the conversation its first frame before measuring the navigation viewport. The
    // covered viewport retains its scroll state and its window lenses stay out of the scene.
    LaunchedEffect(Unit) {
      withFrameNanos { }
      prepared = true
    }
    var entered by remember { mutableStateOf(wide || open) }
    if (!entered && (wide || open)) SideEffect { entered = true }
    val prepareList by rememberUpdatedState(!wide && !open && !entered)
    val firstViewport = remember { { prepareList } }
    val sidebarVisible = remember(outerVisible, wide, motion) {
      { outerVisible() && (wide || motion.progress > 0f) }
    }
    val showRows by remember { derivedStateOf { motion.progress > 0f } }
    var restoreFocus by remember { mutableStateOf(false) }
    LaunchedEffect(wide, open) {
      if (wide) { motion.jump(false); return@LaunchedEffect }
      motion.settle(scope, open)
      if (open) {
        restoreFocus = pageFocus.saveFocusedChild()
        sidebarFocus.requestFocus()
      } else if (restoreFocus) {
        pageFocus.restoreFocusedChild()
        restoreFocus = false
      }
    }
    val close = { commit(false) }
    val gesture = if (wide || width == 0.dp) Modifier else Modifier.pointerInput(travel, rtl, open) {
      awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false)
        val fromStart = if (rtl) size.width - down.position.x else down.position.x
        // Closed, a drag starts just past the system's own Back gesture strip (`systemGestures`: the edge itself is
        // the system's, and a drag there leaves the app), within a thumb's width of it.
        val direction = if (rtl) LayoutDirection.Rtl else LayoutDirection.Ltr
        val strip = (if (rtl) gestures.getRight(this, direction) else gestures.getLeft(this, direction)).toFloat()
        // A stack with a leading page (a camera before Home) takes the swipe towards the end itself: closed, the drawer is its menu
        // button's alone, never a drag that races the pager for the same finger.
        if (!open && LeadingPages.inUse > 0) return@awaitEachGesture
        if ((!open && (fromStart < strip + 2.dp.toPx() || fromStart > strip + 56.dp.toPx())) || (open && fromStart < width.toPx())) {
          return@awaitEachGesture
        }
        var grabbed = false
        val tracker = VelocityTracker()
        tracker.addPosition(down.uptimeMillis, down.position)
        var origin = motion.progress
        try {
          do {
            val event = awaitPointerEvent()
            val point = event.changes.firstOrNull { it.id == down.id } ?: break
            if (point.isConsumed) break
            val shift = point.position - down.position
            if (!grabbed) {
              if (abs(shift.y) > 15.dp.toPx()) break
              if (abs(shift.x) < 10.dp.toPx()) continue
              if ((sign * shift.x > 0f) == open) break
              grabbed = true
              entered = true
              origin = motion.interrupt()
            }
            point.consume()
            tracker.addPosition(point.uptimeMillis, point.position)
            motion.progress = (origin + sign * shift.x / travel).coerceIn(0f, 1f)
            if (!point.pressed) {
              val vx = sign * tracker.calculateVelocity().x
              val next = if (abs(vx) > 500.dp.toPx()) vx > 0f else motion.progress > .5f
              if (next != open) commit(next)
              motion.settle(scope, next)
              grabbed = false
            }
          } while (point.pressed)
        } finally { if (grabbed) motion.settle(scope, open) }
      }
    }
    // A horizontal swipe the content cannot take itself (the app's first tab dragged towards the start, a pager at its first page) reveals
    // the drawer as the finger moves, and a fling or the half way settles it: the drawer is the page's start, as a pager's next page is its end.
    val reveal = remember(travel, rtl, wide, width) {
      object : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {
        var revealing = false
        override fun onPreScroll(available: androidx.compose.ui.geometry.Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource): androidx.compose.ui.geometry.Offset {
          // Half revealed, a swipe back towards the end closes it before the content moves.
          if (!revealing || wide || width == 0.dp || source != androidx.compose.ui.input.nestedscroll.NestedScrollSource.UserInput) return androidx.compose.ui.geometry.Offset.Zero
          val dx = sign * available.x
          if (dx >= 0f) return androidx.compose.ui.geometry.Offset.Zero
          val before = motion.progress
          motion.progress = (before + dx / travel).coerceIn(0f, 1f)
          return androidx.compose.ui.geometry.Offset(sign * (motion.progress - before) * travel, 0f)
        }
        override fun onPostScroll(consumed: androidx.compose.ui.geometry.Offset, available: androidx.compose.ui.geometry.Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource): androidx.compose.ui.geometry.Offset {
          if (wide || width == 0.dp || open || source != androidx.compose.ui.input.nestedscroll.NestedScrollSource.UserInput) return androidx.compose.ui.geometry.Offset.Zero
          val dx = sign * available.x
          if (dx <= 0f && !revealing) return androidx.compose.ui.geometry.Offset.Zero
          if (!revealing) {
            revealing = true
            entered = true
            motion.interrupt()
          }
          val before = motion.progress
          motion.progress = (before + dx / travel).coerceIn(0f, 1f)
          return androidx.compose.ui.geometry.Offset(sign * (motion.progress - before) * travel, 0f)
        }
        override suspend fun onPreFling(available: androidx.compose.ui.unit.Velocity): androidx.compose.ui.unit.Velocity {
          if (!revealing) return androidx.compose.ui.unit.Velocity.Zero
          revealing = false
          val vx = sign * available.x
          val next = if (abs(vx) > 500.dp.value * density.density) vx > 0f else motion.progress > .5f
          if (next != open) commit(next)
          motion.settle(scope, next)
          return available
        }
      }
    }
    Box(gesture.fillMaxSize().nestedScroll(reveal)) {
      if (wide || open || prepared || showRows) {
        val available = wide || open
        val accessibility = if (available) Modifier.semantics { if (!wide) dismiss { close(); true } }
          else Modifier.clearAndSetSemantics {}
        // The drawer's room is the shell's, never the sidebar's (the kit's reveal host, AppShellEngine.tsx): 12 from the window's top and bottom and the
        // device's bars, and 6 across, so the sidebar sits in the 272 the page slides by. Docked, the column is the sidebar's own.
        val room = if (wide) Modifier.padding(vertical = paneGap) else Modifier.windowInsetsPadding(WindowInsets.systemBars.only(WindowInsetsSides.Vertical))
          .padding(horizontal = REVEAL_INSET / 2, vertical = REVEAL_INSET)
        Box(Modifier.padding(start = lead).width(if (wide) width else width + REVEAL_INSET).fillMaxHeight().then(if (wide) Modifier.background(dock) else Modifier).then(room)
          .graphicsLayer { alpha = if (wide || motion.progress > 0f) 1f else 0f }
          .then(accessibility).focusProperties { onEnter = { if (!available) cancelFocusChange() } }
          .focusRequester(sidebarFocus).focusGroup()) {
          CompositionLocalProvider(
            LocalBackInFront provides (inFront && available),
            LocalLayerVisible provides sidebarVisible,
            LocalSidebarPreparation provides firstViewport,
          ) {
            when {
              !wide && mobileSidebar != null -> mobileSidebar()
              wide && rail != null -> rail()
              else -> sidebar()
            }
          }
        }
      }
      val pageSemantics = if (!wide && open) Modifier.clearAndSetSemantics {} else Modifier
      val gap = if (wide) paneGap else 0.dp
      Box(Modifier.fillMaxSize().padding(start = if (wide) lead + width + (if (sidebarCollapsed) gap else 0.dp) else 0.dp)
        .then(if (wide) Modifier.width(page).padding(top = gap, end = gap, bottom = gap) else Modifier)
        .graphicsLayer {
          val fraction = if (wide) 0f else motion.progress
          translationX = sign * travel * fraction
          val scale = 1f - (24.dp.toPx() / size.height.coerceAtLeast(1f)).coerceAtMost(.3f) * fraction
          scaleX = scale; scaleY = scale
          transformOrigin = TransformOrigin(if (rtl) 1f else 0f, .5f)
          clip = fraction > 0f
          if (clip) shape = RoundedCornerShape(CARD_RADIUS * fraction)
        }.background(foreground)) {
        Box(Modifier.fillMaxSize().then(pageSemantics).focusRequester(pageFocus).focusGroup()) {
          CompositionLocalProvider(LocalBackInFront provides (inFront && (wide || !open))) { content() }
        }
        // The card steps back as the menu opens: a tenth of black over it (the web's, measured: every channel of
        // the page's colour times 0.897).
        if (!wide) Box(Modifier.fillMaxSize().drawBehind {
          val dim = CARD_DIM * motion.progress
          if (dim > 0f) drawRect(Color.Black.copy(alpha = dim))
        })
        if (!wide && open) Box(Modifier.fillMaxSize().semantics { contentDescription = closeDescription }.clickable(
          interactionSource = remember { MutableInteractionSource() }, indication = null,
          onClick = close,
        ))
      }
    }
    PredictiveBackHandler(enabled = inFront && open && !wide) { events ->
      val from = motion.interrupt()
      try {
        events.collect { motion.progress = from * (1f - it.progress) }
        close()
      } catch (cancelled: CancellationException) {
        motion.settle(scope, true)
        throw cancelled
      }
    }
  }
}

/** The revealed card's corner radius before the card is scaled down, in dp: 30 dp drawn, as gemies.ai draws it. */
private val CARD_RADIUS = 31.dp
/** The drawer's room around the sidebar and the page's beside it (the web's `--bl-chat-reveal-inset`): 12, the distance the page slides past the sidebar. */
private val REVEAL_INSET = 12.dp

/** The black over the card at rest in the reveal: 10.3 %, so each channel is 0.897 of the page's. */
private const val CARD_DIM = 0.103f

private class SidebarMotion(open: Boolean) {
  var progress by mutableFloatStateOf(if (open) 1f else 0f)
  private var job: Job? = null
  fun interrupt(): Float { job?.cancel(); return progress }
  fun jump(open: Boolean) { interrupt(); progress = if (open) 1f else 0f }
  fun settle(scope: CoroutineScope, open: Boolean) {
    interrupt()
    val target = if (open) 1f else 0f
    if (progress != target) job = scope.launch(start = CoroutineStart.UNDISPATCHED) {
      animate(progress, target, animationSpec = tween(210, easing = FastOutSlowInEasing)) { value, _ ->
        progress = value
      }
    }
  }
}

// In the covered drawer, let the native lazy scheduler precompose and measure the upcoming
// viewport between frames. Opening always unlocks the normal full-height measure immediately.
internal val LocalSidebarPreparation = staticCompositionLocalOf<(() -> Boolean)?> { null }

@OptIn(ExperimentalFoundationApi::class)
internal class SidebarListPrefetch(
  private val preparing: () -> Boolean,
  private val normal: LazyListPrefetchStrategy = LazyListPrefetchStrategy(),
) : LazyListPrefetchStrategy by normal {
  private var viewport = 0
  private var scheduled = false

  fun viewportModifier() = Modifier.layout { measurable, constraints ->
    viewport = constraints.maxHeight
    val covered = preparing() && constraints.hasBoundedHeight
    val placeable = measurable.measure(if (covered) constraints.copy(minHeight = 0, maxHeight = 1) else constraints)
    layout(placeable.width, if (covered) constraints.fillHeight() else placeable.height) {
      if (!covered) placeable.placeRelative(0, 0)
    }
  }

  override fun LazyListPrefetchScope.onVisibleItemsUpdated(layoutInfo: LazyListLayoutInfo) {
    if (!preparing()) {
      with(normal) { onVisibleItemsUpdated(layoutInfo) }
      return
    }
    val first = layoutInfo.visibleItemsInfo.lastOrNull() ?: return
    if (scheduled || viewport <= 0) return
    scheduled = true
    fun next(index: Int, occupied: Int) {
      if (!preparing() || index >= layoutInfo.totalItemsCount || occupied >= viewport) return
      schedulePrefetch(index) {
        if (mainAxisSize > 0) next(index + 1, occupied + mainAxisSize + layoutInfo.mainAxisItemSpacing)
      }
    }
    next(first.index + 1, first.offset + first.size)
  }
}
