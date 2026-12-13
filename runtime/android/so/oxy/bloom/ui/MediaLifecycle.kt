// The app's media and the front (no Android here, so a JVM test reads it: tests/jvm/MediaLifecycleConformance.kt). One rule for every
// player, kept once: what plays pauses as the app leaves the front (home, another app, the screen off), and nothing starts while it is
// behind. When the app comes back, nothing plays again with its sound: only what may start on its own does (a silent autoplaying preview
// on screen, as autoplay starts it). A floating video's window keeps the app in front, so the video in it plays on.
//
// Media that should play on behind the app (background audio) says so per player ([LifecycleMedia.playsBehind]), through an API the app
// declares; none does yet.
package so.oxy.bloom.ui

/** Media the app plays: what leaving the front pauses. Its calls are the main thread's. */
internal interface LifecycleMedia {
  /** Whether it plays on behind the app (background audio, declared by the app per player). */
  val playsBehind: Boolean get() = false

  /** The app left the front while it played: it pauses now, its position kept (not the reader's pause: autoplay may start it again). */
  fun pauseBehind()

  /** The app is in front again after [pauseBehind]: it plays again only if it would start on its own, never with its sound. */
  fun resumeInFront()
}

internal object MediaLifecycle {
  /** The media playing now. */
  private val playing = LinkedHashSet<LifecycleMedia>()

  /** The media paused as the app left the front (or kept from starting behind it), told when it comes back. */
  private val paused = LinkedHashSet<LifecycleMedia>()

  /** Whether the app is in front, as last told ([moved]). */
  var inFront = true
    private set

  /** [media] starts: false, and it starts nothing, while the app is behind and it does not play there (it is told when the app is back). */
  fun starting(media: LifecycleMedia): Boolean {
    if (!inFront && !media.playsBehind) {
      paused.add(media)
      return false
    }
    paused.remove(media)
    playing.add(media)
    return true
  }

  /** [media] stopped (paused, ended, its decoder taken): leaving the front has nothing of it to pause, and coming back nothing to resume. */
  fun stopped(media: LifecycleMedia) {
    playing.remove(media)
    paused.remove(media)
  }

  /** The app came to the front ([front]) or left it: leaving pauses every media playing but what plays behind; coming back tells them. */
  fun moved(front: Boolean) {
    if (front == inFront) return
    inFront = front
    if (!front) {
      for (media in playing.toList()) {
        if (media.playsBehind) continue
        playing.remove(media)
        media.pauseBehind()
        paused.add(media)
      }
    } else {
      val back = paused.toList()
      paused.clear()
      for (media in back) media.resumeInFront()
    }
  }
}
