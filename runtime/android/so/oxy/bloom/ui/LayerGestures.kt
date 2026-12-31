// Generic pieces of the Compose runtime, as the DOM's `gestures.ts` draws them: a press told as it goes down and comes up
// (`.onPressingChanged`), a layer placed by a fraction of its stack (`.layerAlignment(x:y:)`), a finger dragging the view (`.drag`,
// `.onDragEnded`), two pinching and turning it (`.pinch`, `.onPinchEnded`) and the device shaken (`.onShake`).
package so.oxy.bloom.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.awaitTouchSlopOrCancellation
import androidx.compose.foundation.gestures.awaitVerticalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculateRotation
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.gestures.verticalDrag
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.Velocity
import so.oxy.bloom.std.Tuple6

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.layout.layout
import kotlin.math.roundToInt
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerType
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
fun Modifier.bloomLayerAlignment(x: Double, y: Double, centered: Boolean = false): Modifier {
  // wrapContentSize aligns within the *remaining* space. A projected point uses
  // the whole canvas, independently of its tile or marker size, even in RTL.
  if (centered) return then(StackFill).fillMaxSize().layout { measurable, constraints ->
    val child = measurable.measure(constraints.copy(minWidth = 0, minHeight = 0))
    val width = maxOf(child.width, constraints.minWidth)
    val height = maxOf(child.height, constraints.minHeight)
    layout(width, height) {
      child.place((width * x - child.width * 0.5).roundToInt(), (height * y - child.height * 0.5).roundToInt())
    }
  }
  // An aligned adornment follows the stack's measured content. Giving
  // it the parent's entire proposal would stretch a short bubble to the row.
  return then(StackFill).fillMaxSize().wrapContentSize(
    BiasAlignment((x.coerceIn(0.0, 1.0) * 2.0 - 1.0).toFloat(), (y.coerceIn(0.0, 1.0) * 2.0 - 1.0).toFloat()),
    unbounded = false,
  )
}

/**
 * `.drag { d in … }` with `.onDragEnded { d in … }` (SwiftUI's `DragGesture().onChanged`/`.onEnded`), as the DOM's: [onChange] is told,
 * as a finger moves the view, how far it has gone since it went down, how fast it goes and where it went down from the view's top
 * leading corner, `(x, y, velocityX, velocityY, startX, startY)` in dp and dp a second; [onEnded] the same where it lets go (no speed
 * when the drag was cancelled). [mouse] `false` leaves a mouse's press to the view (`.mouseDrags(false)`). [axis] `"horizontal"` or `"vertical"` drags along
 * that axis only, the other reading 0, and leaves a move along the other to the scroll around the view. The drag starts past the
 * platform's touch slop and consumes its moves, so nothing under it scrolls or presses meanwhile.
 */
fun Modifier.bloomDrag(
  axis: String? = null,
  mouse: Boolean = true,
  fromScrollTop: Boolean = false,
  onChange: ((Tuple6<Double, Double, Double, Double, Double, Double>) -> Unit)? = null,
  onEnded: ((Tuple6<Double, Double, Double, Double, Double, Double>) -> Unit)? = null,
): Modifier = composed {
  val change by rememberUpdatedState(onChange)
  val ended by rememberUpdatedState(onEnded)
  val scroll = LocalScrollOffset.current
  pointerInput(axis, mouse, fromScrollTop) {
    val along = { start: Offset, moved: Offset, speed: Velocity ->
      val dx = (moved.x / density).toDouble()
      val dy = (moved.y / density).toDouble()
      val vx = (speed.x / density).toDouble()
      val vy = (speed.y / density).toDouble()
      val sx = (start.x / density).toDouble()
      val sy = (start.y / density).toDouble()
      when (axis) {
        "horizontal" -> Tuple6(dx, 0.0, vx, 0.0, sx, sy)
        "vertical" -> Tuple6(0.0, dy, 0.0, vy, sx, sy)
        else -> Tuple6(dx, dy, vx, vy, sx, sy)
      }
    }
    awaitEachGesture {
      val down = awaitFirstDown(requireUnconsumed = false)
      // `.mouseDrags(false)`: a mouse's press stays a click (a Chromebook's, a tablet's); a finger and a pen drag.
      if (!mouse && down.type == PointerType.Mouse) return@awaitEachGesture
      // The scroll keeps the entire gesture when it started away from the top.
      if (fromScrollTop && (scroll.px() ?: 0f) > 0f) return@awaitEachGesture
      val tracker = VelocityTracker()
      tracker.addPosition(down.uptimeMillis, down.position)
      val started = when (axis) {
        "horizontal" -> awaitHorizontalTouchSlopOrCancellation(down.id) { c, _ -> c.consume() }
        "vertical" -> awaitVerticalTouchSlopOrCancellation(down.id) { c, over ->
          // A swipe up in an expanded tray belongs to the nested scroll.
          if (!fromScrollTop || over > 0f) c.consume()
        }
        else -> awaitTouchSlopOrCancellation(down.id) { c, _ -> c.consume() }
      } ?: return@awaitEachGesture
      // Coordinates move with a resizable or translated target. Compose
      // expresses each event's two positions in the *same* coordinate space.
      // Accumulate their difference to keep travel in finger coordinates.
      var travel = started.position - down.position
      val tell = { c: PointerInputChange ->
        c.consume()
        if (c !== started) travel += c.position - c.previousPosition
        tracker.addPosition(c.uptimeMillis, down.position + travel)
        change?.invoke(along(down.position, travel, tracker.calculateVelocity()))
      }
      tell(started)
      val released = when (axis) {
        "horizontal" -> horizontalDrag(started.id) { tell(it) }
        "vertical" -> verticalDrag(started.id) { tell(it) }
        else -> drag(started.id) { tell(it) }
      }
      // Cancellation (a parent taking the gesture, multiple pointers, a
      // system interruption) is a rollback, never a full-swipe command.
      if (released) ended?.invoke(along(down.position, travel, tracker.calculateVelocity()))
      else ended?.invoke(along(down.position, Offset.Zero, Velocity.Zero))
    }
  }
}

/**
 * [onBegan] receives the midpoint in local dp before the first scale or rotation change.
 * `.pinch { p in … }` with `.onPinchEnded { p in … }` (`MagnifyGesture`), as the DOM's: [onChange] is told, as two fingers pinch the view,
 * their spread as a factor of where it began, how fast it changes and their turn since it began, `(scale, velocity, rotation)` (a second,
 * over the last 100 ms; degrees, clockwise); [onEnded] the same once fewer than two remain. Its moves are consumed while it pinches.
 */
fun Modifier.bloomPinch(
  onChange: ((Triple<Double, Double, Double>) -> Unit)? = null,
  onEnded: ((Triple<Double, Double, Double>) -> Unit)? = null,
  onBegan: ((Pair<Double, Double>) -> Unit)? = null,
): Modifier = composed {
  val began by rememberUpdatedState(onBegan)
  val change by rememberUpdatedState(onChange)
  val ended by rememberUpdatedState(onEnded)
  pointerInput(Unit) {
    awaitEachGesture {
      awaitFirstDown(requireUnconsumed = false)
      var scale = 1.0
      var turn = 0.0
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
        val rotation = event.calculateRotation()
        if (zoom == 1f && rotation == 0f) continue
        if (!pinching) {
          pinching = true
          samples.addLast(event.changes.maxOf { it.previousUptimeMillis } to 1.0)
          began?.let { start ->
            // Zoom and rotation are relative to the previous sample.
            val origin = event.calculateCentroid(useCurrent = false)
            start((origin.x / density).toDouble() to (origin.y / density).toDouble())
          }
        }
        scale *= zoom
        turn += rotation
        val t = event.changes.maxOf { it.uptimeMillis }
        samples.addLast(t to scale)
        while (samples.size > 2 && t - samples.first().first > 100) samples.removeFirst()
        event.changes.forEach { if (it.positionChanged()) it.consume() }
        change?.invoke(Triple(scale, speed(), turn))
      }
      if (pinching) ended?.invoke(Triple(scale, speed(), turn))
    }
  }
}

/** The acceleration past which a move of the device is a shake, gravity included: 2.5 g (the DOM's `SHAKE_THRESHOLD`). */
const val SHAKE_THRESHOLD_G = 2.5

/** A shake is told once a second at most. */
const val SHAKE_DEBOUNCE_MS = 1000L

/** Whether one accelerometer reading (m/s², gravity included) is a shake. */
fun shaken(x: Float, y: Float, z: Float): Boolean =
  kotlin.math.sqrt((x * x + y * y + z * z).toDouble()) / android.hardware.SensorManager.GRAVITY_EARTH > SHAKE_THRESHOLD_G

/**
 * `.onShake { … }`: [action] when the device is shaken while the view is in the composition (a Frames photo that develops). The
 * accelerometer is listened to only while the view is drawn, at the UI rate, and let go when it leaves; a device without one never
 * tells.
 */
fun Modifier.bloomOnShake(action: () -> Unit): Modifier = composed {
  val run by rememberUpdatedState(action)
  val context = androidx.compose.ui.platform.LocalContext.current
  androidx.compose.runtime.DisposableEffect(context) {
    val sensors = context.getSystemService(android.content.Context.SENSOR_SERVICE) as? android.hardware.SensorManager
    val accelerometer = sensors?.getDefaultSensor(android.hardware.Sensor.TYPE_ACCELEROMETER)
    var last = 0L
    val listener = object : android.hardware.SensorEventListener {
      override fun onSensorChanged(event: android.hardware.SensorEvent) {
        val v = event.values
        if (v.size < 3 || !shaken(v[0], v[1], v[2])) return
        val now = android.os.SystemClock.uptimeMillis()
        if (now - last < SHAKE_DEBOUNCE_MS) return
        last = now
        run()
      }

      override fun onAccuracyChanged(sensor: android.hardware.Sensor?, accuracy: Int) {}
    }
    if (sensors != null && accelerometer != null) {
      sensors.registerListener(listener, accelerometer, android.hardware.SensorManager.SENSOR_DELAY_UI)
    }
    onDispose { sensors?.unregisterListener(listener) }
  }
  this
}
