package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The refresh disc: its side, its spinner's box and its fill. */
private val DISC = 40.dp
private val ARC_RADIUS = 8.75.dp
private val ARC_STROKE = 2.5.dp
/** How far the disc rests below the list's top once let go (`mSpinnerOffsetEnd`). */
private val REST = 64.dp
/** The disc's fill (`CIRCLE_BG_LIGHT`); it casts no shadow (ADR 0015). */
private val DISC_FILL = Color(0xFFFAFAFA)
/** A pull drags the disc at half the finger's travel (`DRAG_RATE`). */
private const val DRAG_RATE = 0.5f

/**
 * `.refreshable({ refreshing, onRefresh })` on a VirtualList: pull to refresh as React Native's
 * `RefreshControl` draws it on Android (Bloom's VirtualList hands it the primary colour). A pull
 * past the list's top brings a disc down from above it, its arc growing with the pull; let go past
 * [REST] it runs `onRefresh` and spins at [REST] below `inset` (`progressViewOffset`) until
 * `refreshing` turns false, then shrinks away. A pull let go short of it springs back.
 *
 * `inset` is the screen's top room as the list keeps it ([ChromeInsets.top]: the status bar and the floating top toolbar, the
 * whole toolbar too when it overlays the content or a cover runs under it): the disc comes out of the toolbar's foot, and what
 * of it is still above that line is clipped, never drawn under the toolbar's glass ([refreshDiscTop], [refreshDiscHidden]).
 *
 * The app owns `refreshing`: the disc spins from the release, and stays while `refreshing` is
 * true; if the app never sets it, it goes after a moment (an action that finished at once).
 *
 * `onPull` (`.refreshable({ …, onPull: { p in … } })`): the app draws the pull with a view of its own (a toolbar's logo), and the list
 * draws no disc. It is told the pull's progress as it changes ([refreshPullProgress]): 0 to 1 at [REST], held at 1 from a release past it
 * until the app says it is `refreshing`, 0 then and after; never at the first frame. The rows move for it with the screen's top toolbar: the pull
 * stretches the toolbar's band ([ChromeStack.stretch]) and the content flows down under it by as much.
 *
 * Crossing [REST] under the finger ticks a haptic (the gesture's threshold). Under reduced motion (animations off) the disc's spinner fades
 * in with the pull instead of turning, and a pull let go short is gone at once.
 */
@Composable @androidx.compose.ui.UiComposable
fun PullToRefresh(
  refreshing: Boolean,
  onRefresh: () -> Unit,
  modifier: Modifier = Modifier,
  inset: Dp = LocalChromeInsets.current.top,
  onPull: ((Double) -> Unit)? = null,
  content: @Composable () -> Unit,
) {
  val density = LocalDensity.current
  val restPx = with(density) { REST.toPx() }
  val discPx = with(density) { DISC.toPx() }
  val maxPx = restPx * 1.6f
  val scope = rememberCoroutineScope()
  val pull = remember { Animatable(0f) }
  // Released past the rest, waiting for the app's `refreshing`.
  var requested by remember { mutableStateOf(false) }
  var spinning by remember { mutableStateOf(false) }
  val refresh by rememberUpdatedState(onRefresh)
  val tell by rememberUpdatedState(onPull)
  val tick = rememberThresholdTick()
  val context = LocalContext.current
  val still = remember(context) {
    android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
  }
  val settle = if (still) androidx.compose.animation.core.snap<Float>() else tween<Float>(250)
  // A pull its own view draws (`onPull`) stretches the screen's top chrome stack at its foot (ADR 0020): the toolbar's band grows by it and the
  // content flows down with it, and both go back once it is let go; not with animations off. The pull's own scroll is consumed here (the
  // connection below takes what the list could not scroll past its top, and the fling once pulled), so the platform's overscroll stretch never
  // runs beside it.
  val stretch = if (onPull != null && !still) LocalChromeStack.current?.stretch else null
  val stretchBack: () -> Unit = {
    if (stretch != null && stretch.value > 0f) {
      scope.launch { stretch.animateTo(0f, tween(300, easing = androidx.compose.animation.core.CubicBezierEasing(0.33f, 1f, 0.68f, 1f))) }
    }
  }
  androidx.compose.runtime.DisposableEffect(stretch) { onDispose { stretch?.let { s -> scope.launch { s.snapTo(0f) } } } }

  // The app's own indicator is told the progress as it changes, never at the first frame (it starts at 0).
  if (onPull != null) {
    LaunchedEffect(restPx) {
      var told = 0.0
      snapshotFlow { refreshPullProgress(pull.value, restPx, requested, spinning) }.collect { now ->
        if (now != told) {
          told = now
          tell?.invoke(now)
        }
      }
    }
  }

  LaunchedEffect(refreshing, requested) {
    when {
      refreshing -> {
        spinning = true
        requested = false
        if (pull.value != restPx) pull.animateTo(restPx, tween(200))
      }
      requested -> {
        // The app may never say it is refreshing (an action done at once): not forever.
        delay(1000)
        requested = false
      }
      spinning || pull.value > 0f -> {
        spinning = false
        pull.animateTo(0f, settle)
      }
    }
  }

  val connection = remember(restPx, maxPx, stretch) {
    object : NestedScrollConnection {
      override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
        // Pushing back up while the disc is out takes it back first.
        if (source == NestedScrollSource.UserInput && available.y < 0f && pull.value > 0f && !spinning && !requested) {
          val next = (pull.value + available.y * DRAG_RATE).coerceAtLeast(0f)
          val used = (next - pull.value) / DRAG_RATE
          scope.launch { pull.snapTo(next) }
          if (stretch != null) scope.launch { stretch.snapTo(refreshPullStretch(next, restPx)) }
          return Offset(0f, used)
        }
        return Offset.Zero
      }

      override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        // What the list could not scroll past its top is the pull.
        if (source == NestedScrollSource.UserInput && available.y > 0f && !spinning && !requested) {
          val next = (pull.value + available.y * DRAG_RATE).coerceAtMost(maxPx)
          // The threshold crossed under the finger: a tick.
          if (refreshPullCrosses(pull.value, next, restPx)) tick()
          scope.launch { pull.snapTo(next) }
          if (stretch != null) scope.launch { stretch.snapTo(refreshPullStretch(next, restPx)) }
          return Offset(0f, available.y)
        }
        return Offset.Zero
      }

      override suspend fun onPreFling(available: Velocity): Velocity {
        stretchBack()
        if (spinning || requested || pull.value == 0f) return Velocity.Zero
        if (pull.value >= restPx) {
          requested = true
          refresh()
          pull.animateTo(restPx, tween(200))
        } else {
          pull.animateTo(0f, if (still) androidx.compose.animation.core.snap() else tween(200))
        }
        return available
      }
    }
  }

  Box(modifier.nestedScroll(connection)) {
    content()
    val shown = pull.value
    if (onPull == null && (shown > 0f || spinning || requested)) {
      val insetPx = with(density) { inset.toPx() }
      val y = refreshDiscTop(insetPx, shown, discPx)
      val hidden = refreshDiscHidden(insetPx, y, discPx)
      val progress = (shown / restPx).coerceIn(0f, 1f)
      Box(
        Modifier
          .align(Alignment.TopCenter)
          .offset { IntOffset(0, y) }
          .size(DISC)
          // Clipped at the toolbar's foot before it is scaled: the line stays where the toolbar ends.
          .drawWithContent { clipRect(top = hidden) { this@drawWithContent.drawContent() } }
          .scale(if (spinning || requested) 1f else 0.4f + 0.6f * progress)
          .background(DISC_FILL, CircleShape),
        contentAlignment = Alignment.Center,
      ) {
        RefreshArc(Colors.primary, progress, spinning || requested, still)
      }
    }
  }
}

/**
 * The disc's spinner, Bloom's one (`BloomSpinner`): while pulled, its first shape turning with the pull
 * and fading in; refreshing, the spinner itself, morphing and turning.
 */
@Composable @androidx.compose.ui.UiComposable
private fun RefreshArc(color: Color, progress: Float, spin: Boolean, still: Boolean) {
  val side = ARC_RADIUS * 2 + ARC_STROKE
  if (spin) {
    BloomSpinner(side, color)
    return
  }
  BloomSpinnerStill(
    side,
    color,
    0f,
    Modifier.graphicsLayer {
      rotationZ = if (still) 0f else progress * 288f - 90f
      alpha = 0.3f + 0.7f * progress
    },
  )
}
