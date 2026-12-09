// Two generic pieces of the Compose runtime, as the DOM's `gestures.ts` draws them: a press told as it goes down and comes up
// (`.onPressingChanged`), and a layer placed by a fraction of its stack (`.layerAlignment(x:y:)`).
package so.oxy.bloom.ui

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
 * `.layerAlignment(x:y:)`: in a ZStack the layer fills the stack and its view sits at that fraction of it, the view's own point at
 * the same fractions meeting it (Compose's [BiasAlignment]: 0 the leading or top edge, 1 the trailing or bottom one), so it never
 * leaves the stack. The layer takes no press of its own: only its view does.
 */
fun Modifier.bloomLayerAlignment(x: Double, y: Double): Modifier =
  fillMaxSize().wrapContentSize(
    BiasAlignment((x.coerceIn(0.0, 1.0) * 2.0 - 1.0).toFloat(), (y.coerceIn(0.0, 1.0) * 2.0 - 1.0).toFloat()),
    unbounded = false,
  )
