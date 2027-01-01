package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.Modifier

/** Video sinks belong to a live session. Disposing a tile only detaches its renderer.
 * The media implementation is compiled only for apps using PeerMedia. */
internal object PeerFeeds {
  private val views = mutableStateMapOf<String, @Composable (Modifier) -> Unit>()
  private var next = 0L

  fun register(view: @Composable (Modifier) -> Unit): String {
    val id = "video-${++next}"
    views[id] = view
    return id
  }

  fun remove(id: String) { views.remove(id) }

  @Composable @androidx.compose.ui.UiComposable
  fun Draw(id: String, modifier: Modifier) {
    val view = views[id]
    if (view == null) Box(modifier) else key(id) { view(modifier) }
  }
}

@Composable @androidx.compose.ui.UiComposable
fun PeerVideo(track: String, modifier: Modifier = Modifier) {
  PeerFeeds.Draw(track, modifier)
}
