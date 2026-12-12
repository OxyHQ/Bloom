package so.oxy.bloom.ui

// The TV host (`docs/tv.mdx` §1 and §3): what the generated `MainActivity` of the TV bundle (`bloom build android --tv`) puts around the
// app. A TV may crop the edges of the picture (overscan), so the host makes [TvScreen.overscan] of each side the window's safe area: every
// `.safeAreaPadding()`, every Bloom bar and every read of the safe area keeps content inside it, while the page's colour reaches the edges.

import android.view.KeyEvent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

object BloomTv {
  /**
   * The window's safe area on a TV: the system bars' insets raised to [TvScreen.overscan] of the screen on each side (48 × 27 dp on a
   * 1080p TV), as the activity's content and everything in it (Compose's `WindowInsets.safeDrawing`) receive them. Called once in
   * `onCreate`, before `setContent`.
   */
  fun install(activity: android.app.Activity) {
    val content = activity.findViewById<android.view.View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val screen = view.resources.displayMetrics
      val x = (screen.widthPixels * TvScreen.overscan).roundToInt()
      val y = (screen.heightPixels * TvScreen.overscan).roundToInt()
      val overscan = Insets.of(x, y, x, y)
      val bars = WindowInsetsCompat.Type.systemBars()
      WindowInsetsCompat.Builder(insets)
        .setInsets(bars, Insets.max(insets.getInsets(bars), overscan))
        .setInsetsIgnoringVisibility(bars, Insets.max(insets.getInsetsIgnoringVisibility(bars), overscan))
        .build()
    }
  }
}

/** Inside the TV host: what is drawn is the TV's (the player's remote, §4). The host chooses it, never the app. */
val LocalTv = staticCompositionLocalOf { false }

/** The TV bundle's page: [Colors.page] to the screen's edges, overscan and all, with the app on it. */
@Composable
fun BloomTvHost(content: @Composable () -> Unit) {
  CompositionLocalProvider(LocalTv provides true) {
    Box(Modifier.fillMaxSize().background(Colors.page)) { content() }
  }
}

/** What a key of the remote does to the TV player (`docs/tv.mdx` §4). */
internal enum class RemoteAction { playPause, play, pause, back, forward, previous, next, captions, show }

/**
 * The TV player's remote (`docs/tv.mdx` §4): what [keyCode] does, or none where the key is not the player's (the focus moves, the volume
 * changes, a control of the bar takes it). The media keys are the player's wherever its focus is; the D-pad only on the picture
 * ([onPicture]): the centre plays or pauses, left and right seek, and with the controls hidden up and down are the previous and next
 * videos (else they show the controls); with the controls shown, down goes into their bar.
 */
internal fun remoteAction(keyCode: Int, onPicture: Boolean, shown: Boolean, hasPrevious: Boolean, hasNext: Boolean): RemoteAction? {
  when (keyCode) {
    KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> return RemoteAction.playPause
    KeyEvent.KEYCODE_MEDIA_PLAY -> return RemoteAction.play
    KeyEvent.KEYCODE_MEDIA_PAUSE -> return RemoteAction.pause
    KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> return RemoteAction.forward
    KeyEvent.KEYCODE_MEDIA_REWIND -> return RemoteAction.back
    KeyEvent.KEYCODE_MEDIA_NEXT -> return if (hasNext) RemoteAction.next else null
    KeyEvent.KEYCODE_MEDIA_PREVIOUS -> return if (hasPrevious) RemoteAction.previous else null
    KeyEvent.KEYCODE_CAPTIONS -> return RemoteAction.captions
  }
  if (!onPicture) return null
  return when (keyCode) {
    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> RemoteAction.playPause
    KeyEvent.KEYCODE_DPAD_LEFT -> RemoteAction.back
    KeyEvent.KEYCODE_DPAD_RIGHT -> RemoteAction.forward
    KeyEvent.KEYCODE_DPAD_UP -> if (!shown && hasPrevious) RemoteAction.previous else RemoteAction.show
    KeyEvent.KEYCODE_DPAD_DOWN -> when {
      shown -> null
      hasNext -> RemoteAction.next
      else -> RemoteAction.show
    }
    else -> null
  }
}
