// Generic pieces of the Compose runtime, as the DOM's `gestures.ts` draws them: a press told as it goes down and comes up
// (`.onPressingChanged`), a layer placed by a fraction of its stack (`.layerAlignment(x:y:)`), a finger dragging the view (`.drag`,
// `.onDragEnded`) and two pinching it (`.pinch`, `.onPinchEnded`).
package so.oxy.bloom.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.awaitTouchSlopOrCancellation
import androidx.compose.foundation.gestures.awaitVerticalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.gestures.verticalDrag
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.Velocity
import so.oxy.bloom.std.Tuple4

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput

/**
 * `.onPressingChanged { pressing in … }` (SwiftUI's `onLongPressGesture(…, onPressingChanged:)`): `true` when a finger goes down on
 * the view, `false` when the last one comes up or the view leaves while it is held. It reads the pointer before the view's own
 * press does and consumes nothing, so a hold that pauses and a tap that steps are one view.
 */
fun Modifier.bloomOnPressingChanged(action: (Boolean) -> Unit): Modifier = composed {
  val run by rememberUpdatedState(action)
  pointerInput(Unit) {
    var down = false
    try {
      awaitPointerEventScope {
        while (true) {
          val pressed = awaitPointerEvent(PointerEventPass.Initial).changes.any { it.pressed }
          if (pressed != down) {
            down = pressed
            run(pressed)
          }
        }
      }
    } finally {
      if (down) run(false)
    }
  }
}

/**
 * `.onHover(enter, leave)`: [enter] when a pointer comes over the view (a mouse, a stylus held above the screen), [leave] when it
 * goes; a finger never hovers. It reads the pointer before the view does and consumes nothing.
 */
fun Modifier.bloomOnHover(enter: (() -> Unit)?, leave: (() -> Unit)? = null): Modifier = composed {
  val over by rememberUpdatedState(enter)
  val out by rememberUpdatedState(leave)
  pointerInput(Unit) {
    awaitPointerEventScope {
      while (true) {
        when (awaitPointerEvent(PointerEventPass.Initial).type) {
          androidx.compose.ui.input.pointer.PointerEventType.Enter -> over?.invoke()
          androidx.compose.ui.input.pointer.PointerEventType.Exit -> out?.invoke()
          else -> {}
        }
      }
    }
  }
}

/**
 * `.layerAlignment(x:y:)`: in a ZStack the layer fills the stack and its view sits at that fraction of it, the view's own point at
 * the same fractions meeting it (Compose's [BiasAlignment]: 0 the leading or top edge, 1 the trailing or bottom one), so it never
 * leaves the stack. The layer takes no press of its own: only its view does.
 */
fun Modifier.bloomLayerAlignment(x: Double, y: Double): Modifier =
  fillMaxSize().wrapContentSize(
    BiasAlignment((x.coerceIn(0.0, 1.0) * 2.0 - 1.0).toFloat(), (y.coerceIn(0.0, 1.0) * 2.0 - 1.0).toFloat()),
    unbounded = false,
  )

/**
 * `.drag { d in … }` with `.onDragEnded { d in … }` (SwiftUI's `DragGesture().onChanged`/`.onEnded`), as the DOM's: [onChange] is told,
 * as a finger moves the view, how far it has gone since it went down and how fast it goes, `(x, y, velocityX, velocityY)` in dp and dp a
 * second; [onEnded] the same where it lets go (no speed when the drag was cancelled). [axis] `"horizontal"` or `"vertical"` drags along
 * that axis only, the other reading 0, and leaves a move along the other to the scroll around the view. The drag starts past the
 * platform's touch slop and consumes its moves, so nothing under it scrolls or presses meanwhile.
 */
fun Modifier.bloomDrag(
  axis: String? = null,
  onChange: ((Tuple4<Double, Double, Double, Double>) -> Unit)? = null,
  onEnded: ((Tuple4<Double, Double, Double, Double>) -> Unit)? = null,
): Modifier = composed {
  val change by rememberUpdatedState(onChange)
  val ended by rememberUpdatedState(onEnded)
  pointerInput(axis) {
    val along = { moved: Offset, speed: Velocity ->
      val dx = (moved.x / density).toDouble()
      val dy = (moved.y / density).toDouble()
      val vx = (speed.x / density).toDouble()
      val vy = (speed.y / density).toDouble()
      when (axis) {
        "horizontal" -> Tuple4(dx, 0.0, vx, 0.0)
        "vertical" -> Tuple4(0.0, dy, 0.0, vy)
        else -> Tuple4(dx, dy, vx, vy)
      }
    }
    awaitEachGesture {
      val down = awaitFirstDown(requireUnconsumed = false)
      val tracker = VelocityTracker()
      tracker.addPosition(down.uptimeMillis, down.position)
      val started = when (axis) {
        "horizontal" -> awaitHorizontalTouchSlopOrCancellation(down.id) { c, _ -> c.consume() }
        "vertical" -> awaitVerticalTouchSlopOrCancellation(down.id) { c, _ -> c.consume() }
        else -> awaitTouchSlopOrCancellation(down.id) { c, _ -> c.consume() }
      } ?: return@awaitEachGesture
      var last = started.position
      val tell = { c: PointerInputChange ->
        c.consume()
        last = c.position
        tracker.addPosition(c.uptimeMillis, c.position)
        change?.invoke(along(c.position - down.position, tracker.calculateVelocity()))
      }
      tell(started)
      val released = when (axis) {
        "horizontal" -> horizontalDrag(started.id) { tell(it) }
        "vertical" -> verticalDrag(started.id) { tell(it) }
        else -> drag(started.id) { tell(it) }
      }
      ended?.invoke(along(last - down.position, if (released) tracker.calculateVelocity() else Velocity.Zero))
    }
  }
}

/**
 * `.pinch { p in … }` with `.onPinchEnded { p in … }` (`MagnifyGesture`), as the DOM's: [onChange] is told, as two fingers pinch the view,
 * their spread as a factor of where it began and how fast it changes, `(scale, velocity)` (a second, over the last 100 ms); [onEnded] the
 * same once fewer than two remain. Its moves are consumed while it pinches.
 */
fun Modifier.bloomPinch(
  onChange: ((Pair<Double, Double>) -> Unit)? = null,
  onEnded: ((Pair<Double, Double>) -> Unit)? = null,
): Modifier = composed {
  val change by rememberUpdatedState(onChange)
  val ended by rememberUpdatedState(onEnded)
  pointerInput(Unit) {
    awaitEachGesture {
      awaitFirstDown(requireUnconsumed = false)
      var scale = 1.0
      var pinching = false
      val samples = ArrayDeque<Pair<Long, Double>>()
      val speed = {
        val first = samples.firstOrNull()
        val last = samples.lastOrNull()
        if (first == null || last == null || last.first <= first.first) 0.0
        else (last.second - first.second) / (last.first - first.first) * 1000.0
      }
      while (true) {
        val event = awaitPointerEvent()
        val pressed = event.changes.count { it.pressed }
        if (pressed < 2) {
          if (pinching || pressed == 0) break
          continue
        }
        val zoom = event.calculateZoom()
        if (zoom == 1f) continue
        if (!pinching) samples.addLast(event.changes.maxOf { it.previousUptimeMillis } to 1.0)
        pinching = true
        scale *= zoom
        val t = event.changes.maxOf { it.uptimeMillis }
        samples.addLast(t to scale)
        while (samples.size > 2 && t - samples.first().first > 100) samples.removeFirst()
        event.changes.forEach { if (it.positionChanged()) it.consume() }
        change?.invoke(Pair(scale, speed()))
      }
      if (pinching) ended?.invoke(Pair(scale, speed()))
    }
  }
}
