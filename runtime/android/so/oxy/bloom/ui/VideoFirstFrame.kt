package so.oxy.bloom.ui

import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf

// A video view's first frame ([Video]), with no Android in it, so the JVM holds it (scripts/video-first-frame-conformance.sh,
// tests/jvm/VideoFirstFrameConformance.kt).

/** What a video view draws over its surface: nothing (the surface's frame), the frame of the view its decoder came from, or the poster. */
internal enum class VideoCover { Surface, Bridge, Poster }

/**
 * Whether a video view has drawn its media's first frame: the view and its player are one media item ([VideoSlot] is remembered per
 * player), and once media3 has rendered a frame of it on the view's TextureView (`onRenderedFirstFrame`) the picture is the surface's for
 * good. The poster never comes back: not on a pause, a loop, a seek or buffering (the surface keeps its last frame), nor when the pool
 * takes the decoder away (a covered screen, another page that plays, a hand-off to another view of the player) and lends it again, since
 * the TextureView keeps the last frame it was given until the decoder draws the next one there. Before it, the frame of the view the
 * decoder came from stands in when there is one, else the poster.
 */
internal class VideoFirstFrame {
  private val state: MutableState<Boolean> = mutableStateOf(false)

  /** Whether the view's surface has had a frame of its media. */
  val drawn: Boolean get() = state.value

  /** media3 rendered a frame on the view's surface (its first after a source, a seek or a new surface): the surface shows the media. */
  fun rendered() {
    if (!state.value) state.value = true
  }

  /**
   * Whether a decoder handed over from [from] (another view of the player: the feed's video opening its page, the shell's dock) brings
   * its frame along to stand in here until it draws: only when [from] drew the media and this view has not (one that has keeps its own).
   */
  fun bridgesFrom(from: VideoFirstFrame): Boolean = from.drawn && !drawn

  /** What covers the surface now: nothing once a frame was drawn; before, the [bridge] frame when there is one, else the [poster]. */
  fun cover(poster: Boolean, bridge: Boolean): VideoCover = when {
    state.value -> VideoCover.Surface
    bridge -> VideoCover.Bridge
    poster -> VideoCover.Poster
    else -> VideoCover.Surface
  }
}
