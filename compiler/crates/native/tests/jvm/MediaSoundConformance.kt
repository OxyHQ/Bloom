// Who has the sound among the app's videos on Kotlin (runtime/android/so/oxy/bloom/ui/MediaSound.kt): the dock (a kept player) plays on
// with its sound as a feed video autoplays into view (that preview plays silent beside it and never supersedes it), and only a video the
// reader starts with its sound takes it. Run by scripts/media-sound-conformance.sh.
import so.oxy.bloom.ui.MediaSound
import so.oxy.bloom.ui.SoundMedia

var failed = 0
var cases = 0

fun check(what: String, got: Any?, want: Any?) {
  cases++
  if (got != want) {
    failed++
    println("media-sound-conformance: $what: got $got, want $want")
  }
}

/** A player as VideoPlayer drives it: `play()` is the reader's, `autoplay()` a preview's. */
internal class Player(override var muted: Boolean = false) : SoundMedia {
  override var kept = false
  override var playing = false
  override var preview = false
  var supersededTimes = 0

  override fun superseded() {
    supersededTimes++
  }

  fun keepAlive(on: Boolean) {
    kept = on
    if (on) preview = false
    MediaSound.keep(this, on)
  }

  fun play() {
    preview = false
    MediaSound.starting(this)
    playing = true
  }

  fun autoplay() {
    if (!playing) preview = true
    MediaSound.starting(this)
    playing = true
  }

  fun pause() {
    playing = false
  }
}

fun main() {
  // The reader watched a video with its sound and went elsewhere: the dock keeps it, playing.
  val dock = Player()
  dock.play()
  dock.keepAlive(true)
  check("the dock sounds", MediaSound.silent(dock), false)

  // A feed video with its sound autoplays into view: silent beside the dock, which plays on and is never superseded.
  val preview = Player()
  preview.autoplay()
  check("the preview plays", preview.playing, true)
  check("the preview is silent beside the dock", MediaSound.silent(preview), true)
  check("the dock plays on", dock.playing, true)
  check("the dock is not superseded by a preview", dock.supersededTimes, 0)

  // The app's sound turned on again (any video's speaker) while the preview plays: still the dock's.
  MediaSound.soundOn(listOf(preview))
  check("sound on: a preview takes nothing", dock.supersededTimes, 0)

  // Autoplay again on the same preview (scrolled away and back): still a preview.
  preview.autoplay()
  check("a preview started again", dock.supersededTimes, 0)

  // The reader taps the feed video: theirs now, with its sound, and the dock is told.
  preview.play()
  check("the reader's tap takes the sound", MediaSound.silent(preview), false)
  check("the dock is superseded once", dock.supersededTimes, 1)
  // The dock closes as it is told (MediaDock.superseded): paused and let go.
  dock.pause()
  dock.keepAlive(false)
  preview.pause()

  // With the dock paused, a preview has the sound as any video (nothing to yield to), and supersedes nothing.
  val paused = Player()
  paused.play()
  paused.keepAlive(true)
  paused.pause()
  val next = Player()
  next.autoplay()
  check("beside a paused dock a preview sounds", MediaSound.silent(next), false)
  check("a paused dock is never told", paused.supersededTimes, 0)

  // A muted dock (the reader turned it off) leaves the sound to the preview.
  val mutedDock = Player(muted = true)
  mutedDock.play()
  mutedDock.keepAlive(true)
  next.pause()
  val beside = Player()
  beside.autoplay()
  check("beside a silent dock a preview sounds", MediaSound.silent(beside), false)

  // A kept player is never a preview, whatever started it.
  val kept = Player()
  kept.autoplay()
  kept.keepAlive(true)
  check("kept, it is the reader's", kept.preview, false)

  if (failed > 0) {
    println("media-sound-conformance: $failed of $cases cases differ")
    kotlin.system.exitProcess(1)
  }
  println("media-sound-conformance: $cases cases hold")
}
