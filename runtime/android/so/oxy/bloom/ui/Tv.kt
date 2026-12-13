package so.oxy.bloom.ui

// The TV host (`docs/tv.mdx` §1 and §3): what the generated `MainActivity` of the TV bundle (`bloom build android --tv`) puts around the
// app. A TV may crop the edges of the picture (overscan), so inside the host [TvScreen.overscan] of each side is part of the safe area
// ([bloomSafeDrawing]): every `.safeAreaPadding()` and every read of the safe area keeps content inside it, while the page's colour
// reaches the edges.

import android.view.KeyEvent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.focus.focusProperties
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.union
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp

/**
 * The safe area as Bloom reads it (`.safeAreaPadding()`, `@Environment(\.safeAreaInsets)`): the window's (bars, cutout, keyboard) and, in
 * the TV host, the TV's overscan, [TvScreen.overscan] of the window on each side (48 × 27 dp on a 1080p TV). It is computed from the
 * window's size, never from what the platform reports, which a TV leaves at none and some TVs' Android never dispatches: content stays
 * inside what every TV shows, while a page's colour and a row's scroll still reach the screen's edges.
 */
val bloomSafeDrawing: WindowInsets
  @Composable get() {
    val window = WindowInsets.safeDrawing
    if (!LocalTv.current) return window
    val screen = LocalConfiguration.current
    val x = (screen.screenWidthDp * TvScreen.overscan).dp
    val y = (screen.screenHeightDp * TvScreen.overscan).dp
    return window.union(WindowInsets(left = x, top = y, right = x, bottom = y))
  }

/** Inside the TV host: what is drawn is the TV's (the player's remote, §4). The host chooses it, never the app. */
val LocalTv = staticCompositionLocalOf { false }

/**
 * The TV bundle's page: [Colors.page] to the screen's edges, overscan and all, with the app on it, and no system bars (a TV draws none;
 * a device that has them, a tablet running the TV bundle, shows them while a swipe asks for them).
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomTvHost(content: @Composable () -> Unit) {
  val view = androidx.compose.ui.platform.LocalView.current
  androidx.compose.runtime.DisposableEffect(view) {
    val window = view.context.activity()?.window
    if (window != null) {
      androidx.core.view.WindowCompat.getInsetsController(window, view).apply {
        systemBarsBehavior = androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        hide(androidx.core.view.WindowInsetsCompat.Type.systemBars())
      }
    }
    onDispose {}
  }
  CompositionLocalProvider(LocalTv provides true) {
    // The focus a window starts with is the system's pick of the first view drawn (the rail, while the page's rows are still read): on a
    // TV it waits for the app's start instead (a `.defaultFocus()` that starts every section, `BloomFocusStart`), or the first key, so no
    // section remembers a place the person never chose.
    Box(
      Modifier.fillMaxSize().background(Colors.page)
        .focusProperties { onEnter = { if (!BloomFocusStart.moved && !BloomFocusStart.taking) cancelFocusChange() } }
        .focusGroup(),
    ) { content() }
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
