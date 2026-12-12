// `.documentTitle("Pepe · Mention")` on Android: the title of the app's window while the view is composed.
//
// The web's document has a head (`.documentMeta`, `.documentLink`, `.documentLanguage`, `.documentStructuredData`); Android has none, so those
// modifiers draw nothing here. The title is the activity's: it is the window's title, which TalkBack reads when a window changes, and what
// the system shows where it asks the window for one. It is let go with the view, and the title the activity had comes back
// (`runtime/web/src/document-head.ts` makes the same promise for the page).
package so.oxy.bloom.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalContext

private tailrec fun Context.hostActivity(): Activity? = when (this) {
  is Activity -> this
  is ContextWrapper -> baseContext.hostActivity()
  else -> null
}

/**
 * The title `title` reads, read here, in a scope of its own: a state it reads (the page in front) recomposes this alone, not the view the
 * modifier is on (`.documentTitle(head(current).title)`).
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomDocumentTitle(title: () -> String?) {
  BloomDocumentTitle(title())
}

/** The activity's title is `title` while this is composed; `null` claims nothing. */
@Composable @androidx.compose.ui.UiComposable
fun BloomDocumentTitle(title: String?) {
  val context = LocalContext.current
  DisposableEffect(title) {
    val activity = context.hostActivity()
    val before = activity?.title
    if (activity != null && title != null) activity.title = title
    onDispose { if (activity != null && title != null) activity.title = before }
  }
}
