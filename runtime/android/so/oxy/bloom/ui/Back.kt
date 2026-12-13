package so.oxy.bloom.ui

import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.rememberUpdatedState

/**
 * Whether the screen a view is drawn in is the one in front. A navigation host that keeps the
 * screens under the top one composed provides `false` for them (and for a screen on its way out),
 * so a covered screen's `.onBack` does not take BACK from the screen over it.
 */
val LocalBackInFront = compositionLocalOf { true }

/**
 * `.onBack(action)`: the platform's BACK (the button, the gesture) runs [action] while it is set.
 * `null` (Bloom's `none`) leaves BACK to what is under it: an outer view's `.onBack`, the
 * navigation host's Back (it takes the top screen away), then the activity (it leaves the app).
 *
 * The innermost wins: Compose's back dispatcher runs the enabled handler registered last, and the
 * emit draws a view's `OnBack` before the view, so it registers before its content's.
 *
 * On a screen of a `NavigationStack` the gesture is the stack's own, predictive: the screen
 * follows the finger as it does without an `.onBack`, and once the gesture is let go [action]
 * runs. An action that takes the screen away (`dismiss()`) leaves it from where it is; one that
 * does not (a menu closed, a step back inside the screen) brings it back. The `.onBack` of a
 * screen the stack has not in front, or has sent away, is not in the way ([LocalBackInFront]).
 */
@Composable @androidx.compose.ui.UiComposable
fun OnBack(action: (() -> Unit)?) {
  val enabled = action != null && LocalBackInFront.current
  val current = rememberUpdatedState(action)
  val screen = LocalScreenBack.current
  if (screen == null) {
    BackHandler(enabled = enabled) { current.value?.invoke() }
  } else {
    PredictiveBackHandler(enabled = enabled) { progress -> screen.follow(progress) { current.value?.invoke() } }
  }
}
