// The app's media and the front on Kotlin (runtime/android/so/oxy/bloom/ui/MediaLifecycle.kt, no Android): leaving the front pauses every
// media playing but what plays behind, nothing starts behind the app, and coming back tells only what was paused so, once, which plays
// again only if it would start on its own. Run by scripts/media-lifecycle-conformance.sh.
import so.oxy.bloom.ui.LifecycleMedia
import so.oxy.bloom.ui.MediaLifecycle
import kotlin.system.exitProcess

private var failures = 0

private fun expect(what: String, got: Any?, wanted: Any?) {
  if (got != wanted) {
    failures++
    println("FAIL $what: $got, wanted $wanted")
  }
}

/** A player as the runtime's are: it registers as it plays and leaves as it pauses; [silentAutoplay] starts again on its own. */
private class Fake(val silentAutoplay: Boolean = false, override val playsBehind: Boolean = false) : LifecycleMedia {
  var playing = false
  var pausedBehind = 0
  var resumed = 0

  fun play(): Boolean {
    if (!MediaLifecycle.starting(this)) return false
    playing = true
    return true
  }

  fun pause() {
    MediaLifecycle.stopped(this)
    playing = false
  }

  override fun pauseBehind() {
    pausedBehind++
    pause()
  }

  override fun resumeInFront() {
    resumed++
    if (silentAutoplay) play()
  }
}

fun main() {
  val film = Fake()
  val preview = Fake(silentAutoplay = true)
  val idle = Fake()
  val radio = Fake(playsBehind = true)
  film.play()
  preview.play()
  radio.play()
  idle.play()
  idle.pause()

  // Leaving the front pauses every registered player that plays, and only those.
  MediaLifecycle.moved(false)
  expect("in front", MediaLifecycle.inFront, false)
  expect("the film paused", film.playing to film.pausedBehind, false to 1)
  expect("the preview paused", preview.playing to preview.pausedBehind, false to 1)
  expect("a paused player is left as it is", idle.pausedBehind, 0)
  expect("what plays behind plays on", radio.playing to radio.pausedBehind, true to 0)

  // Told again, nothing more happens.
  MediaLifecycle.moved(false)
  expect("left once", film.pausedBehind + preview.pausedBehind, 2)

  // Nothing starts behind the app (an ended video's next one, a timer): it waits for the front.
  val next = Fake()
  expect("a start behind the app", next.play(), false)
  expect("it did not play", next.playing, false)
  expect("what plays behind may start", Fake(playsBehind = true).play(), true)

  // Back in front: what was paused (or kept from starting) is told once; only a silent autoplay plays again, nothing with its sound.
  MediaLifecycle.moved(true)
  expect("in front again", MediaLifecycle.inFront, true)
  expect("the film told", film.resumed, 1)
  expect("the film stays paused", film.playing, false)
  expect("the preview plays again", preview.playing, true)
  expect("the waiting start told", next.resumed to next.playing, 1 to false)
  expect("a player paused before leaving is not told", idle.resumed, 0)
  expect("what played behind is not told", radio.resumed, 0)

  // A player the reader paused while it was paused behind the app is not told when the app comes back.
  MediaLifecycle.moved(false)
  expect("the preview paused again", preview.pausedBehind, 2)
  preview.pause()
  MediaLifecycle.moved(true)
  expect("paused since: not told", preview.resumed, 1)
  expect("the film was not paused again", film.pausedBehind, 1)

  if (failures > 0) {
    println("media-lifecycle-conformance: $failures failed")
    exitProcess(1)
  }
  println("media-lifecycle-conformance: ok")
}
