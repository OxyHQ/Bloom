// Who has the sound among the app's videos (no Android here, so a JVM test reads it: tests/jvm/MediaSoundConformance.kt). The reader's
// playback has it: a kept player (the shell's dock, `keepAlive`) plays on with its sound as they move through the app, and a video that
// starts on its own as it comes on screen (`.autoplay()`, a feed's preview) plays silent beside it and never supersedes it. Only a video
// the reader or the app starts (`play()`) with its sound takes it, and the dock goes ([SoundMedia.superseded]).
package so.oxy.bloom.ui

/** A player as the sound sees it. Its calls are the main thread's. */
internal interface SoundMedia {
  /** Kept alive (`keepAlive(true)`, the shell's dock): the reader's playback, playing on as they move through the app. */
  val kept: Boolean

  /** Whether it plays now. */
  val playing: Boolean

  /** Silent of its own: `.muted()`, or the app's sound off. */
  val muted: Boolean

  /** Started by autoplay as its view came on screen (a feed's preview), not by the reader or the app. */
  val preview: Boolean

  /** Another video took the sound while it played kept (`keepAlive`'s `onSuperseded`): the dock closes. */
  fun superseded()
}

internal object MediaSound {
  /** The kept players. */
  private val kept = LinkedHashSet<SoundMedia>()

  /** [media] is kept ([on]) or an ordinary player again. */
  fun keep(media: SoundMedia, on: Boolean) {
    if (on) kept.add(media) else kept.remove(media)
  }

  /** Whether a kept player plays now (what the volume keys act on). */
  fun keptPlaying(): Boolean = kept.any { it.playing }

  /** Whether a kept player other than [media] plays with its sound now. */
  private fun keptSounds(media: SoundMedia): Boolean = kept.any { it !== media && it.playing && !it.muted }

  /** Whether [media] plays silent: of its own, or as a preview while a kept player plays with its sound (it takes nothing from it). */
  fun silent(media: SoundMedia): Boolean = media.muted || (media.preview && !media.kept && keptSounds(media))

  /** [media] starts: with its sound and not kept, it takes the sound, and the kept players playing are told. A preview beside one does not. */
  fun starting(media: SoundMedia) {
    if (!media.kept && !silent(media)) supersede(media)
  }

  /** The app's sound turned on while [playing] play: one that now sounds (not kept, not a preview beside the dock) takes it. */
  fun soundOn(playing: Collection<SoundMedia>) {
    playing.firstOrNull { !it.kept && !silent(it) }?.let { supersede(it) }
  }

  private fun supersede(by: SoundMedia) {
    for (media in kept.toList()) if (media !== by && media.playing) media.superseded()
  }
}
