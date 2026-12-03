package so.oxy.bloom.ui

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf

/**
 * Whether the screen a view is drawn in is the one in front. A navigation host that keeps the
 * screens under the top one composed provides `false` for them, so a covered screen's `.onBack`
 * does not take BACK from the screen over it.
 */
val LocalBackInFront = compositionLocalOf { true }

/**
 * `.onBack(action)`: the platform's BACK (the button, the gesture) runs [action] while it is set.
 * `null` (Bloom's `none`) leaves BACK to what is under it: an outer view's `.onBack`, the
 * navigation host's Back (it takes the top screen away), then the activity (it leaves the app).
 *
 * The innermost wins: Compose's back dispatcher runs the enabled handler registered last, and the
 * emit draws a view's `OnBack` before the view, so it registers before its content's.
 */
@Composable
fun OnBack(action: (() -> Unit)?) {
  BackHandler(enabled = action != null && LocalBackInFront.current) { action?.invoke() }
}
