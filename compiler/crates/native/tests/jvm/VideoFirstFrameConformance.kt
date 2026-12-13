// A video view's first frame on Kotlin (runtime/android/so/oxy/bloom/ui/VideoFirstFrame.kt): the poster until media3 has drawn the media's
// first frame on the view's surface, then the surface for good. The pool's detach, unbind and re-bind (a covered screen, a page that
// takes the decoder, the decoder lent again), a pause, a loop, a seek and buffering leave the view's frame as it is; a hand-off brings the
// frame of the view it came from only to a view that never drew. Run by scripts/video-first-frame-conformance.sh.
import so.oxy.bloom.ui.VideoCover
import so.oxy.bloom.ui.VideoFirstFrame

var failed = 0
var cases = 0

fun check(what: String, got: Any?, want: Any?) {
  cases++
  if (got != want) {
    failed++
    println("video-first-frame-conformance: $what: got $got, want $want")
  }
}

/** A view of one media item as the pool drives it: its first frame, and the frame a hand-off left it ([VideoPool.handOff]). */
internal class View {
  val frame = VideoFirstFrame()
  var bridge = false
  var decoder = false

  fun cover() = frame.cover(poster = true, bridge = bridge)

  /** The pool lends it a decoder (bind, or attach of a kept player's). */
  fun bound() {
    decoder = true
  }

  /** media3's `onRenderedFirstFrame` for its surface. */
  fun rendered() {
    frame.rendered()
    bridge = false
  }

  /** The pool takes its decoder away (detach or unbind): the bridge goes, the surface keeps its last frame. */
  fun lost() {
    decoder = false
    bridge = false
  }
}

/** The pool hands [from]'s decoder to [to] as it plays ([VideoPool.handOff]). */
internal fun handOff(from: View, to: View) {
  if (to.frame.bridgesFrom(from.frame)) to.bridge = true
  from.lost()
  to.bound()
}

fun main() {
  // A new page: its poster until the first frame, then never again.
  val page = View()
  check("a view with no frame yet", page.cover(), VideoCover.Poster)
  page.bound()
  check("bound, still loading", page.cover(), VideoCover.Poster)
  page.rendered()
  check("its first frame on the surface", page.cover(), VideoCover.Surface)
  // A pause, a loop, a seek, buffering and a recomposition call nothing: the first frame was drawn.
  page.rendered()
  check("a loop's or a seek's first frame again", page.cover(), VideoCover.Surface)

  // The decoder taken away (a covered screen, another page that plays) and lent again: the surface's last frame, never the poster.
  page.lost()
  check("detached: the surface keeps its last frame", page.cover(), VideoCover.Surface)
  page.bound()
  check("re-bound, before the new decoder draws", page.cover(), VideoCover.Surface)
  page.rendered()
  check("re-bound and drawn", page.cover(), VideoCover.Surface)

  // A hand-off to a view that never drew (the feed's video opening its page): the frame it came from, then its own.
  val opened = View()
  handOff(page, opened)
  check("the page handed in the frame it showed", opened.cover(), VideoCover.Bridge)
  check("the view it came from keeps its own frame", page.cover(), VideoCover.Surface)
  opened.rendered()
  check("the page drew", opened.cover(), VideoCover.Surface)

  // Back: the feed's view takes the decoder again; it drew before, so no bridge and no poster.
  handOff(opened, page)
  check("back to a view that drew: no bridge", page.bridge, false)
  check("back to a view that drew: its frame", page.cover(), VideoCover.Surface)
  check("the page let go keeps its frame", opened.cover(), VideoCover.Surface)

  // A hand-off from a view that never drew brings nothing: the poster until the first frame.
  val a = View()
  val b = View()
  a.bound()
  handOff(a, b)
  check("nothing drawn to hand in", b.cover(), VideoCover.Poster)

  // A view with no poster shows its surface (nothing over it) before its frame, and a bridge when one is handed in.
  check("no poster, nothing drawn", VideoFirstFrame().cover(poster = false, bridge = false), VideoCover.Surface)
  check("no poster, a bridge", VideoFirstFrame().cover(poster = false, bridge = true), VideoCover.Bridge)

  if (failed > 0) {
    println("video-first-frame-conformance: $failed of $cases cases differ")
    kotlin.system.exitProcess(1)
  }
  println("video-first-frame-conformance: $cases cases hold")
}
