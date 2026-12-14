package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CoroutineScope

/**
 * `.onScreenFocus` / `.onScreenBlur` (expo-router's `useFocusEffect`): runs [block] each time the
 * screen holding it comes into focus, and cancels it when the screen loses focus (an `.onScreenBlur`
 * body runs in the block's `finally`). Focused: the screen is the one in front ([LocalBackInFront],
 * which a navigation host sets to `false` for the screens it keeps under the top one and for the
 * tabs it keeps while another is shown) and the app is resumed. Outside a navigation host, focused
 * while resumed. The latest [block] is launched afresh at each focus.
 *
 * With [initial] false (`.onScreenFocus(initial: false)`), the first focus since the view was
 * composed is skipped: [block] runs only each time the screen comes into focus again (popped back
 * to, its tab chosen again, the app resumed while it is in front), never at its first appearance,
 * whose own load reads what it shows.
 */
@Composable @androidx.compose.ui.UiComposable
fun ScreenFocusEffect(initial: Boolean = true, block: suspend CoroutineScope.() -> Unit) {
  val focused = rememberScreenFocused()
  val latest by rememberUpdatedState(block)
  // Whether the screen has had the focus since this view was composed: kept across focus changes.
  val seen = remember { booleanArrayOf(false) }
  LaunchedEffect(focused) {
    if (!focused) return@LaunchedEffect
    val first = !seen[0]
    seen[0] = true
    if (first && !initial) return@LaunchedEffect
    latest.invoke(this)
  }
}

/** Whether the screen this view is drawn in is the one in front ([LocalBackInFront]) and the app is resumed. */
@Composable @androidx.compose.ui.UiComposable
internal fun rememberScreenFocused(): Boolean {
  val inFront = LocalBackInFront.current
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  var resumed by remember(lifecycle) { mutableStateOf(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
  DisposableEffect(lifecycle) {
    val observer = LifecycleEventObserver { _, _ -> resumed = lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) }
    lifecycle.addObserver(observer)
    onDispose { lifecycle.removeObserver(observer) }
  }
  return inFront && resumed
}
