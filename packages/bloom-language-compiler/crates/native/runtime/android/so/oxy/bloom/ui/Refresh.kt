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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** Android's refresh spinner (`SwipeRefreshLayout`'s `CircularProgressDrawable`, DEFAULT). */
private val DISC = 40.dp
private val ARC_RADIUS = 8.75.dp
private val ARC_STROKE = 2.5.dp
/** How far the disc rests below the list's top once let go (`mSpinnerOffsetEnd`). */
private val REST = 64.dp
/** The disc's fill (`CIRCLE_BG_LIGHT`) and its shadow (`CIRCLE_SHADOW_ELEVATION`). */
private val DISC_FILL = Color(0xFFFAFAFA)
private val DISC_SHADOW = 4.dp
/** A pull drags the disc at half the finger's travel (`DRAG_RATE`). */
private const val DRAG_RATE = 0.5f

/**
 * `.refreshable({ refreshing, onRefresh })` on a VirtualList: pull to refresh as React Native's
 * `RefreshControl` draws it on Android (Bloom's VirtualList hands it the primary colour). A pull
 * past the list's top brings a disc down from above it, its arc growing with the pull; let go past
 * [REST] it runs `onRefresh` and spins at [REST] below `inset` (`progressViewOffset`) until
 * `refreshing` turns false, then shrinks away. A pull let go short of it springs back.
 *
 * The app owns `refreshing`: the disc spins from the release, and stays while `refreshing` is
 * true; if the app never sets it, it goes after a moment (an action that finished at once).
 */
@Composable
fun PullToRefresh(
  refreshing: Boolean,
  onRefresh: () -> Unit,
  modifier: Modifier = Modifier,
  inset: Double = 0.0,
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
        pull.animateTo(0f, tween(250))
      }
    }
  }

  val connection = remember(restPx, maxPx) {
    object : NestedScrollConnection {
      override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
        // Pushing back up while the disc is out takes it back first.
        if (source == NestedScrollSource.UserInput && available.y < 0f && pull.value > 0f && !spinning && !requested) {
          val next = (pull.value + available.y * DRAG_RATE).coerceAtLeast(0f)
          val used = (next - pull.value) / DRAG_RATE
          scope.launch { pull.snapTo(next) }
          return Offset(0f, used)
        }
        return Offset.Zero
      }

      override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        // What the list could not scroll past its top is the pull.
        if (source == NestedScrollSource.UserInput && available.y > 0f && !spinning && !requested) {
          val next = (pull.value + available.y * DRAG_RATE).coerceAtMost(maxPx)
          scope.launch { pull.snapTo(next) }
          return Offset(0f, available.y)
        }
        return Offset.Zero
      }

      override suspend fun onPreFling(available: Velocity): Velocity {
        if (spinning || requested || pull.value == 0f) return Velocity.Zero
        if (pull.value >= restPx) {
          requested = true
          refresh()
          pull.animateTo(restPx, tween(200))
        } else {
          pull.animateTo(0f, tween(200))
        }
        return available
      }
    }
  }

  Box(modifier.nestedScroll(connection)) {
    content()
    val shown = pull.value
    if (shown > 0f || spinning || requested) {
      val insetPx = with(density) { inset.dp.toPx() }
      val y = (insetPx + shown - discPx).roundToInt()
      val progress = (shown / restPx).coerceIn(0f, 1f)
      Box(
        Modifier
          .align(Alignment.TopCenter)
          .offset { IntOffset(0, y) }
          .size(DISC)
          .scale(if (spinning || requested) 1f else 0.4f + 0.6f * progress)
          .shadow(DISC_SHADOW, CircleShape)
          .background(DISC_FILL, CircleShape),
        contentAlignment = Alignment.Center,
      ) {
        RefreshArc(Colors.primary, progress, spinning || requested)
      }
    }
  }
}

/** The disc's arc: while pulled, growing with the pull and turning with it; refreshing, spinning. */
@Composable
private fun RefreshArc(color: Color, progress: Float, spin: Boolean) {
  val turn = rememberInfiniteTransition(label = "refresh")
  // The spinning angle and sweep change every frame: they are read in the layer and the draw scope, never while composing.
  val angle = turn.animateFloat(0f, 360f, infiniteRepeatable(tween(1332, easing = LinearEasing)), label = "angle")
  val sweep = turn.animateFloat(20f, 270f, infiniteRepeatable(tween(666, easing = LinearEasing), RepeatMode.Reverse), label = "sweep")
  Canvas(
    Modifier
      .size(ARC_RADIUS * 2 + ARC_STROKE)
      .graphicsLayer {
        rotationZ = if (spin) angle.value else progress * 288f - 90f
        alpha = if (spin) 1f else (0.3f + 0.7f * progress)
      },
  ) {
    val arc = if (spin) sweep.value else 288f * progress * 0.8f
    val stroke = ARC_STROKE.toPx()
    val inset = stroke / 2f
    drawArc(
      color,
      startAngle = 0f,
      sweepAngle = arc,
      useCenter = false,
      topLeft = Offset(inset, inset),
      size = Size(size.width - stroke, size.height - stroke),
      style = Stroke(stroke, cap = StrokeCap.Square),
    )
  }
}
