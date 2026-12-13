// Picture in picture on Android, the web's browser picture in picture: the video playing in front that allows it (`Video(…)
// .allowsPictureInPicture(true)`, the default; the media dock's kept player too) floats in its own small window when the reader leaves the
// app while it plays, and comes back in place when they return. One contract for every app: the generated activity declares
// `android:supportsPictureInPicture` and hands its leaving and its mode changes here ([BloomPictureInPicture.leaving],
// [BloomPictureInPicture.changed]); a `Video` offers itself while it plays ([BloomPictureInPicture.offer]) and withdraws when it stops.
//
// - Android 12 and later enter on their own as the reader goes home (`setAutoEnterEnabled`), from the video's own place on screen (its
//   source rect hint), at its shape; the params follow the video offered.
// - Android 8 to 11 enter from `onUserLeaveHint` (the reader pressed Home or switched apps), with the same params.
// - In the window, the app draws the video alone ([PictureInPictureHost]): the same player and decoder on a picture of its own, the page's
//   composition kept as it was under it (no state lost), the video's place in the page left black, as full screen leaves it.
// - The window has play and pause, and the app's previous and next when the video gives them (`.onPreviousVideo`, `.onNextVideo`, the
//   original's `usePipTransportActions`), as many as the device shows (`maxNumPictureInPictureActions`): play and pause first, then next,
//   then previous, laid out previous, play or pause, next.
// - Closing the window stops the activity: the video pauses. Expanding it brings the app back with the video playing in its place.
package so.oxy.bloom.ui

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Rect
import android.os.Build
import android.util.Rational
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.lang.ref.WeakReference

/** A floating video's window buttons: play and pause's names, and the app's previous and next with theirs (none: no button). */
internal class PictureInPictureTransport(
  val play: String,
  val pause: String,
  val previous: Pair<String, () -> Unit>?,
  val next: Pair<String, () -> Unit>?,
)

/** The app's picture in picture: the video offered, its place on screen, and whether the activity is in the window now. */
object BloomPictureInPicture {
  /** The window's buttons, by what they do. */
  const val PREVIOUS = "previous"
  const val PLAY_PAUSE = "playPause"
  const val NEXT = "next"

  /** The broadcast a window button sends the app (to its own package only). */
  internal const val ACTION = "so.oxy.bloom.PICTURE_IN_PICTURE_ACTION"

  /**
   * The window's buttons for a device that shows at most [max]: kept by worth (play and pause, then next, then previous: a reel is
   * watched forwards), laid out in transport order (previous, play or pause, next). Pure, so a test reads it.
   */
  fun buttons(max: Int, previous: Boolean, next: Boolean): List<String> {
    val worth = listOfNotNull(PLAY_PAUSE, NEXT.takeIf { next }, PREVIOUS.takeIf { previous })
    val kept = worth.take(max.coerceAtLeast(0)).toSet()
    return listOf(PREVIOUS, PLAY_PAUSE, NEXT).filter { it in kept }
  }

  /** The offered video's buttons (read as one is pressed: the latest the view gave). */
  internal var transport: PictureInPictureTransport? = null
    private set

  /** The video that would float: playing, in front, allowing it. None: leaving the app floats nothing. */
  internal var offered: VideoSlot? by mutableStateOf(null)
    private set

  /** The offered video's bounds in the window, in px: where the window grows out of. */
  internal var bounds: Rect? by mutableStateOf(null)
    private set

  /** Whether the activity is in the picture-in-picture window now. */
  var active: Boolean by mutableStateOf(false)
    private set

  private var activity: WeakReference<Activity>? = null

  /** A playing video that allows it, with its place on screen: the one that floats if the reader leaves now. */
  internal fun offer(slot: VideoSlot, rect: Rect?, buttons: PictureInPictureTransport) {
    if (offered !== slot) offered = slot
    if (rect != null && rect != bounds) bounds = rect
    val had = transport
    transport = buttons
    // A button that comes or goes (the next reel has none before it): the window's list again.
    if (had == null || (had.previous == null) != (buttons.previous == null) || (had.next == null) != (buttons.next == null)) update()
  }

  /** The video stopped, left the front or went: it no longer floats (unless another offered itself since). */
  internal fun withdraw(slot: VideoSlot) {
    if (offered === slot && !active) {
      offered = null
      bounds = null
      transport = null
    }
  }

  /** Whether `slot` is the video drawn in the window now: its place in the page stays black meanwhile. */
  internal fun shows(slot: VideoSlot): Boolean = active && offered === slot

  /**
   * The window's shape from a video's (`width / height`), within what Android takes (2.39:1 to 1:2.39): a tall reel floats tall, a wide
   * video wide, and an unknown shape at 16:9. Pure, so a test reads it.
   */
  fun aspect(ratio: Float): Pair<Int, Int> {
    if (!(ratio > 0f) || ratio.isNaN() || ratio.isInfinite()) return 16 to 9
    val clamped = ratio.coerceIn(1f / 2.39f, 2.39f)
    return (clamped * 1000).toInt() to 1000
  }

  /** A window button's press, from the app's broadcast: play or pause the floating video, or the app's previous or next. */
  internal fun press(id: String?) {
    val buttons = transport
    when (id) {
      PLAY_PAUSE -> offered?.player?.let { player ->
        // As the controls' play button: a pause the reader chose stays (autoplay leaves it paused).
        if (player.isPlaying) {
          player.held = true
          player.pause()
        } else {
          player.held = false
          player.play()
        }
      }
      PREVIOUS -> buttons?.previous?.second?.invoke()
      NEXT -> buttons?.next?.second?.invoke()
    }
    update()
  }

  private fun actions(host: Activity, slot: VideoSlot): List<android.app.RemoteAction> {
    val buttons = transport ?: return emptyList()
    val max = runCatching { host.maxNumPictureInPictureActions }.getOrDefault(3)
    return buttons(max, buttons.previous != null, buttons.next != null).mapIndexed { i, id ->
      val playing = slot.player.isPlaying
      val (glyph, title) = when (id) {
        PREVIOUS -> android.R.drawable.ic_media_previous to buttons.previous!!.first
        NEXT -> android.R.drawable.ic_media_next to buttons.next!!.first
        else -> if (playing) android.R.drawable.ic_media_pause to buttons.pause else android.R.drawable.ic_media_play to buttons.play
      }
      val intent = android.content.Intent(ACTION).setPackage(host.packageName).putExtra("id", id)
      val pending = android.app.PendingIntent.getBroadcast(
        host, i, intent, android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT,
      )
      android.app.RemoteAction(android.graphics.drawable.Icon.createWithResource("android", glyph), title, title, pending)
    }
  }

  private fun params(): PictureInPictureParams? {
    val slot = offered
    val builder = PictureInPictureParams.Builder()
    if (slot != null) {
      val (w, h) = aspect(slot.ratio)
      builder.setAspectRatio(Rational(w, h))
      bounds?.let { builder.setSourceRectHint(it) }
      activity?.get()?.let { host -> builder.setActions(actions(host, slot)) }
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setAutoEnterEnabled(slot != null)
      builder.setSeamlessResizeEnabled(true)
    }
    return runCatching { builder.build() }.getOrNull()
  }

  /** The activity's params as the offered video changes (Android 12+ enters on its own from them). */
  internal fun update() {
    val host = activity?.get() ?: return
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val p = params() ?: return
    runCatching { host.setPictureInPictureParams(p) }
  }

  /** The activity's `onUserLeaveHint`: before Android 12, the offered video floats as the reader leaves. */
  fun leaving(host: Activity) {
    activity = WeakReference(host)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return
    if (offered == null || !host.packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_PICTURE_IN_PICTURE)) return
    val p = params() ?: return
    runCatching { host.enterPictureInPictureMode(p) }
  }

  /** The activity's `onPictureInPictureModeChanged`. */
  fun changed(inWindow: Boolean) {
    if (active == inWindow) return
    active = inWindow
    // The window's glass (a tab bar, an island) draws over the page in the root's overlay: it hides in the window and comes back after.
    invalidateWindowGlass()
  }

  internal fun attach(host: Activity) {
    activity = WeakReference(host)
    update()
  }
}

private tailrec fun Context.pipActivity(): Activity? = when (this) {
  is Activity -> this
  is ContextWrapper -> baseContext.pipActivity()
  else -> null
}

/**
 * The activity's root in picture in picture ([BloomPictureInPicture]): the app as always, and over it, while the activity is in the
 * window, the offered video alone on black. The generated activity places it around the app. Closing the window (the activity stops while
 * in it) pauses the video.
 */
@Composable @androidx.compose.ui.UiComposable
fun PictureInPictureHost(content: @Composable () -> Unit) {
  // The activity under the theme's and the locale's wrappers.
  val host = LocalContext.current.pipActivity()
  if (host != null) {
    LaunchedEffect(host) {
      BloomPictureInPicture.attach(host)
      // The params follow the offered video and its place: Android 12+ enters from them as the reader goes home.
      snapshotFlow {
        Triple(BloomPictureInPicture.offered, BloomPictureInPicture.bounds, BloomPictureInPicture.offered?.player?.isPlaying)
      }.collect { BloomPictureInPicture.update() }
    }
    // The window's buttons, as broadcasts to this app alone.
    DisposableEffect(host) {
      val receiver = object : android.content.BroadcastReceiver() {
        override fun onReceive(context: Context, intent: android.content.Intent) {
          BloomPictureInPicture.press(intent.getStringExtra("id"))
        }
      }
      androidx.core.content.ContextCompat.registerReceiver(
        host, receiver, android.content.IntentFilter(BloomPictureInPicture.ACTION), androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED,
      )
      onDispose { runCatching { host.unregisterReceiver(receiver) } }
    }
  }
  // The window's comings and goings, as androidx hands them to the activity's listeners.
  val modes = host as? androidx.core.app.OnPictureInPictureModeChangedProvider
  if (modes != null) {
    DisposableEffect(modes) {
      val listener = androidx.core.util.Consumer<androidx.core.app.PictureInPictureModeChangedInfo> { info ->
        BloomPictureInPicture.changed(info.isInPictureInPictureMode)
      }
      modes.addOnPictureInPictureModeChangedListener(listener)
      onDispose { modes.removeOnPictureInPictureModeChangedListener(listener) }
    }
  }
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  DisposableEffect(lifecycle) {
    val observer = LifecycleEventObserver { _, event ->
      // The window closed: the activity stops while in it. The video it showed pauses, as the web's does when its window is closed.
      if (event == Lifecycle.Event.ON_STOP && BloomPictureInPicture.active) BloomPictureInPicture.offered?.player?.pause()
    }
    lifecycle.addObserver(observer)
    onDispose { lifecycle.removeObserver(observer) }
  }
  Box(Modifier.fillMaxSize()) {
    content()
    val slot = BloomPictureInPicture.offered
    if (BloomPictureInPicture.active && slot != null) {
      // A picture of its own per video: the app's next or previous swaps the one shown.
      Box(Modifier.fillMaxSize().background(Color.Black)) { androidx.compose.runtime.key(slot) { VideoPicture(slot, Modifier.fillMaxSize()) } }
    }
  }
}
