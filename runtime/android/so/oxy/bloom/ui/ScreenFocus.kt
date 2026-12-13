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
 * which a navigation host sets to `false` for the screens it keeps under the top one) and the app is
 * resumed. Outside a navigation host, focused while resumed. The latest [block] is launched afresh
 * at each focus.
 */
@Composable @androidx.compose.ui.UiComposable
fun ScreenFocusEffect(block: suspend CoroutineScope.() -> Unit) {
  val inFront = LocalBackInFront.current
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  var resumed by remember(lifecycle) { mutableStateOf(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
  DisposableEffect(lifecycle) {
    val observer = LifecycleEventObserver { _, _ -> resumed = lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) }
    lifecycle.addObserver(observer)
    onDispose { lifecycle.removeObserver(observer) }
  }
  val latest by rememberUpdatedState(block)
  val focused = inFront && resumed
  LaunchedEffect(focused) {
    if (focused) latest.invoke(this)
  }
}
