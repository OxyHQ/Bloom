package so.oxy.bloom.ui

import android.content.Context
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.view.Surface
import android.view.TextureView
import androidx.compose.foundation.background
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import kotlinx.coroutines.delay

/**
 * `VideoPlayer(url:)` (the stdlib's `@Observable` player, AVPlayer's shape): what plays, muted or
 * not, looping or not, whether it is playing, and where. The picture and the decoder are the
 * [Video] that shows it: a player holds no decoder of its own, so a feed's players cost nothing
 * until one plays, and one that gives its decoder up keeps its position and resumes from there.
 * It is the Kotlin runtime's: the stdlib's `url` is a `URL`, and the backend passes its text.
 */
@Stable
class VideoPlayer(val url: String) {
  var isMuted by mutableStateOf(false)
  var loops by mutableStateOf(false)

  /** Whether it is playing (asked to play and holding a decoder, or about to take one). */
  var isPlaying by mutableStateOf(false)
    private set

  /** The position, in seconds from the start. */
  var currentTime by mutableStateOf(0.0)
    internal set

  /** The video's length in seconds, once known (0 before). */
  var duration by mutableStateOf(0.0)
    internal set

  /** The decoder it is bound to now, lent by [VideoPool] to its [Video] (main thread). */
  internal var decoder: VideoDecoder? = null

  /** Paused by the reader with the controls: autoplay leaves it paused until they play it again. */
  internal var held = false

  /** Where a decoder that takes it up starts, in ms: written where it was let go or sought. */
  @Volatile internal var resumeMs = 0L

  /** The original file behind an HLS playlist (`.fallback(…)`), played once the playlist fails. */
  internal var fallback: String? = null

  /** Whether it plays [fallback] now (its playlist failed). */
  internal var failedOver = false

  /** What it says is playing to the system's media controls (`.nowPlaying(…)`): a media session while a decoder plays it. */
  internal var nowPlaying: VideoNowPlaying? = null

  /** Its caption tracks (`.captions([…])`), given to the source as side-loaded subtitles. */
  internal var captions: List<VideoCaption> = emptyList()

  /** The language the app says the reader hears by default (`.audioLanguage(…)`): read as a decoder takes the source up ([audioParameters]). */
  internal var audioLanguage: String? = null

  /** What a decoder that takes it up plays: its URL, or its fallback once the URL failed. */
  internal val source: String get() = fallback?.takeIf { failedOver } ?: url

  /**
   * Kept alive (`keepAlive(true)`, the shell's media dock): it plays on as the reader moves through the app. Its decoder is never
   * another player's, does not count against the pool's bound, and goes from the view that let it go to the next view of it as it is
   * (the same media3 player, its position and its buffer: [VideoPool.adopt]).
   */
  internal var kept = false

  /** Told when another player starts with its sound while this one is kept and playing (`keepAlive`'s `onSuperseded`). */
  internal var superseded: (() -> Unit)? = null

  /**
   * The views drawn of it now, the newest last. One player is one playback wherever it is drawn: the newest view shows it (a page opened
   * from the feed's video, the shell's dock) with the same media3 player, and the others draw nothing of it and leave it as it is.
   */
  internal val views = LinkedHashSet<VideoSlot>()

  /** Whether a view newer than [slot] shows it now: [slot]'s place on screen or its screen no longer says whether it plays. */
  internal fun shownElsewhere(slot: VideoSlot): Boolean = views.any { it !== slot && it.born > slot.born }

  /** Whether it plays without sound: it says so (`.muted()`, a GIF, a preview), or the app's audio session is muted ([BloomAudio]). */
  val isSilent: Boolean get() = isMuted || BloomAudio.muted

  /** Started by `.autoplay()` as its view came on screen (a feed's preview), not by the reader or the app ([MediaSound]). */
  internal var preview by mutableStateOf(false)
    private set

  /** It as the sound sees it ([MediaSound]): the reader's playback (kept) has the sound, a preview beside it plays silent. */
  internal val sound = object : SoundMedia {
    override val kept: Boolean get() = this@VideoPlayer.kept
    override val playing: Boolean get() = isPlaying
    override val muted: Boolean get() = isSilent
    override val preview: Boolean get() = this@VideoPlayer.preview

    override fun superseded() {
      this@VideoPlayer.superseded?.invoke()
    }
  }

  /** Whether its decoder plays it silent: of its own ([isSilent]), or as a preview beside a kept player playing with its sound. */
  internal val silentNow: Boolean get() = MediaSound.silent(sound)

  /**
   * It as the app's media ([MediaLifecycle]): the app leaving the front pauses it at once, its decoder too (no frame is drawn behind the
   * app, so nothing waits for one); back in front, only a silent preview autoplaying on screen plays again, as autoplay starts it.
   */
  internal val media = object : LifecycleMedia {
    override fun pauseBehind() {
      pause()
      VideoPool.pauseNow(this@VideoPlayer)
    }

    override fun resumeInFront() {
      if (!held && isSilent && views.lastOrNull()?.autoplayOnScreen == true) autoplay()
    }
  }

  /** Starts or resumes it: the reader's or the app's playback, which takes the sound (the dock goes when it starts with its sound). */
  fun play() {
    preview = false
    start()
  }

  /** `.autoplay()` starts it as its view comes on screen: a preview, silent beside a kept player playing with its sound ([MediaSound]). */
  internal fun autoplay() {
    if (!isPlaying) preview = true
    start()
  }

  private fun start() {
    // Nothing starts behind the app: it waits, and is told when the app is back.
    VideoPool.followForeground()
    if (!MediaLifecycle.starting(media)) return
    // Another video with its sound supersedes the kept ones playing (a silent one, a feed's preview beside the dock, does not).
    MediaSound.starting(sound)
    isPlaying = true
  }

  fun pause() {
    MediaLifecycle.stopped(media)
    decoder?.readPosition(this)
    isPlaying = false
    VideoPool.pauseParked(this)
  }

  /** `keepAlive(on, onSuperseded:)`: kept alive while [on] (see [kept]); let go, an ordinary player again. */
  fun keepAlive(on: Boolean, onSuperseded: () -> Unit = {}) {
    kept = on
    superseded = if (on) onSuperseded else null
    // Kept, it is the reader's playback, whatever started it.
    if (on) preview = false
    MediaSound.keep(sound, on)
  }

  fun seek(to: Double) {
    currentTime = maxOf(0.0, to)
    val ms = (currentTime * 1000).toLong()
    resumeMs = ms
    decoder?.run { it.seekTo(ms) }
  }
}

/** `.videoGravity(…)`: `fill` covers the box (cropped), `fit` shows the whole picture. */
enum class VideoGravity { fill, fit }

/** `.controls(…)`: `hidden` draws none; `automatic` draws Bloom's player over the picture ([VideoControlsLayer]). */
enum class VideoControls { hidden, automatic }

/**
 * One of the pool's decoders: an ExoPlayer whose application thread is its own
 * `HandlerThread`, never main. ExoPlayer blocks its application thread on a surface or source
 * change until the playback thread lets go, so on main that was a long frame at every page
 * change. Every call to the player is posted to its thread with [run]; its listeners run there
 * too, and post what the UI needs back to main.
 */
internal class VideoDecoder(context: Context, id: Int) {
  private val thread = HandlerThread("BloomVideo-$id").apply { start() }
  private val handler = Handler(thread.looper)
  private lateinit var exo: ExoPlayer

  /** Set on main once [destroy] is called: nothing posted after it runs. */
  var dead = false
    private set

  /** The media session over it while it plays a video that says what it is (`.nowPlaying`), on its thread. */
  var session: androidx.media3.session.MediaSession? = null

  /** The position the last poll read, in ms (the decoder's thread writes it). */
  @Volatile var positionMs = 0L

  init {
    // Built on its own thread, the looper it plays on.
    handler.post {
      // Its audio is media's; it takes the system's focus only while its video sounds ([VideoPool.sync]).
      exo = ExoPlayer.Builder(context).setLooper(thread.looper).setLoadControl(VideoPool.loadControl())
        .setAudioAttributes(VideoPool.audioAttributes, false)
        .build()
    }
  }

  /** Runs [block] on the decoder's thread, after everything posted before it. */
  fun run(block: (ExoPlayer) -> Unit): Boolean = !dead && handler.post { block(exo) }

  /** Reads the position (and the buffered position, for [slot]) on the decoder's thread and writes it to [player] on main. */
  fun readPosition(player: VideoPlayer, slot: VideoSlot? = null) {
    run { exo ->
      val pos = exo.currentPosition
      val length = exo.duration
      val buffered = exo.bufferedPosition
      positionMs = pos
      VideoPool.main.post {
        if (player.decoder === this) {
          player.currentTime = pos / 1000.0
          if (length != C.TIME_UNSET) player.duration = length / 1000.0
          if (slot != null && slot.decoder === this) slot.buffered = buffered / 1000.0
        }
      }
    }
  }

  /**
   * The picture's shape as the player has it now (its thread only): its video track's, turned upright as MediaCodec turns it on a surface
   * (the size it last reported may still be the previous source's on a decoder taken from another view); else that size. None before a
   * video track is chosen.
   */
  fun shape(): VideoSize? {
    val f = exo.videoFormat
    if (f != null && f.width > 0 && f.height > 0) {
      val par = if (f.pixelWidthHeightRatio > 0f) f.pixelWidthHeightRatio else 1f
      return if (f.rotationDegrees == 90 || f.rotationDegrees == 270) VideoSize(f.height, f.width, 1f / par) else VideoSize(f.width, f.height, par)
    }
    val reported = exo.videoSize
    return if (reported.width > 0 && reported.height > 0) reported else null
  }

  fun destroy() {
    run {
      session?.release()
      session = null
      it.release()
    }
    dead = true
    thread.quitSafely()
  }
}

/**
 * The decoders every [Video] borrows: one for the app by default (the ruled contract; [max]
 * raises it), and [PAGER_MAX] while a paging list is on screen, for its front page and the two
 * beside it ([LocalVideoWarm]), as React Native's reel keeps a window of players of radius one.
 *
 * A view holds a decoder while its player plays or while it is warm; holding is not playing, so
 * a warm page that comes to the front only starts, with no new source and no new surface. A
 * warm view takes only a free decoder (or waits for one); a view that plays takes, if none is
 * free, the decoder of the least recently played warm view, else of the least recently played
 * one, which pauses, gives its source up and keeps its position, to resume from there.
 *
 * Its bookkeeping is main-thread; every player call is posted to the decoder's own thread.
 */
internal object VideoPool {
  var max = 1
  const val PAGER_MAX = 3
  private var pagers = 0
  private var made = 0
  private val free = ArrayDeque<VideoDecoder>()

  /** Lent decoders by their views, least recently played first. */
  private val lent = LinkedHashMap<VideoSlot, VideoDecoder>()

  /** Views that would hold a decoder and have none yet, first come first. */
  private val waiting = LinkedHashSet<VideoSlot>()


  /**
   * A kept player's decoder its view let go of (a screen covered, a view gone), still playing, for [PARK_MS]: the next view of the same
   * player (the shell's dock) takes it as it is; nobody does, it is let go as any other.
   */
  private val parked = HashMap<VideoPlayer, VideoDecoder>()
  const val PARK_MS = 600L

  /** How many views were made: a newer view of a kept player takes its decoder from an older one. */
  private var born = 0

  fun nextBorn(): Int = ++born

  /** The lent decoders that count against the bound: a kept player's does not. */
  private fun counted() = lent.keys.count { !it.player.kept }

  val main = Handler(Looper.getMainLooper())

  /**
   * Ten seconds ahead, playing from one: React Native's players in the same app buffer so
   * (Mention's `VIDEO_BUFFER_OPTIONS`). Media3's default is fifty seconds, held in the Java heap
   * (its allocator's segments) whether or not anyone watches that far.
   */
  const val BUFFER_AHEAD_MS = 10_000
  const val BUFFER_TO_PLAY_MS = 1_000

  fun loadControl() =
    DefaultLoadControl.Builder()
      .setBufferDurationsMs(BUFFER_AHEAD_MS, BUFFER_AHEAD_MS, BUFFER_TO_PLAY_MS, BUFFER_TO_PLAY_MS)
      .build()

  private fun limit() = if (pagers > 0) maxOf(max, PAGER_MAX) else max

  /**
   * Whether the person asked Android to save data (Data Saver on a metered network): a paging list's warm pages then load nothing ahead,
   * and a video's file is loaded when it plays (the DOM's Save-Data). Read as a paging list comes on screen.
   */
  var savesData = false
    private set

  /** A paging list came on screen: up to [PAGER_MAX] decoders while one is. */
  fun pagerShown(context: Context) {
    val net = context.getSystemService(android.net.ConnectivityManager::class.java)
    savesData = net != null && net.isActiveNetworkMetered &&
      net.restrictBackgroundStatus == android.net.ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED
    pagers++
    serve()
  }

  fun pagerGone() {
    pagers--
    while (free.isNotEmpty() && counted() + free.size > limit()) free.removeLast().destroy()
  }

  /** Whether a video plays now (a view's decoder asked to play): what the volume keys act on ([BloomAudio.volumeKey]). */
  fun playing(): Boolean = lent.keys.any { it.play } || MediaSound.keptPlaying()

  /** The app's sound turned on ([BloomAudio.setMuted]): a video playing now holds it, and a kept one playing beside it yields. */
  fun soundOn() {
    MediaSound.soundOn(lent.keys.filter { it.play }.map { it.player.sound })
  }

  /** Media's audio, a movie's: what the system's focus, ducking and routing read. */
  val audioAttributes: androidx.media3.common.AudioAttributes =
    androidx.media3.common.AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
      .build()

  /** A kept player paused while no view holds its decoder: the parked decoder pauses too. */
  fun pauseParked(player: VideoPlayer) {
    parked[player]?.run { it.playWhenReady = false }
  }

  /**
   * [player] paused as the app left the front: its views' decoders pause now. A view applies what it asks as it composes, and nothing
   * composes behind the app (its frames stop), so waiting for that would play it on.
   */
  fun pauseNow(player: VideoPlayer) {
    for (slot in lent.keys.filter { it.player === player && it.play }) {
      slot.play = false
      sync(slot)
    }
  }

  private var followsForeground = false

  /** Follows the app's place in front ([MediaLifecycle]) from the first video that plays on. */
  fun followForeground() {
    if (followsForeground) return
    followsForeground = true
    so.oxy.bloom.std.AppForeground.observe(MediaLifecycle::moved)
    MediaLifecycle.moved(so.oxy.bloom.std.AppForeground.front)
  }

  /** Brings [slot]'s decoder in line with what it asks: held or not, playing or not. */
  fun sync(slot: VideoSlot) {
    if (!slot.hold) {
      waiting.remove(slot)
      release(slot)
      return
    }
    val d = slot.decoder ?: adopt(slot)?.also { d ->
      waiting.remove(slot)
      lent[slot] = d
      attach(slot, d)
    } ?: run {
      // A player another (newer) view shows: this one waits until that view lets it go, never a second decoder of one player.
      if (lent.keys.any { it !== slot && it.player === slot.player }) {
        waiting.add(slot)
        return
      }
      (take(slot) ?: run {
        waiting.add(slot)
        return
      }).also { d ->
        waiting.remove(slot)
        lent[slot] = d
        bind(slot, d)
      }
    }
    if (slot.play && !slot.played) {
      // The most recently played now: the last its decoder is taken from.
      lent.remove(slot)
      lent[slot] = d
    }
    slot.played = slot.play
    val want = VideoApplied(slot.play, slot.muted, slot.loops, slot.rate, slot.volume)
    if (slot.applied != want) {
      val before = slot.applied
      slot.applied = want
      d.run { exo ->
        // The system's audio focus only while it sounds: another app's sound or a call pauses it (for good, or until a transient loss
        // ends, when media3 resumes it) and ducks it for a short sound; headphones unplugged pause it. A muted video takes nothing (the
        // person's music plays on).
        if (before == null || before.muted != want.muted) {
          exo.setAudioAttributes(audioAttributes, !want.muted)
          exo.setHandleAudioBecomingNoisy(!want.muted)
        }
        exo.volume = if (want.muted) 0f else want.volume
        exo.repeatMode = if (want.loops) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        if (exo.playbackParameters.speed != want.rate) exo.setPlaybackSpeed(want.rate)
        exo.playWhenReady = want.play
      }
    }
  }

  /**
   * The player's decoder for [slot] as it is, playing on: the one parked for it, or the one an older view of the player holds (or one
   * that no longer asks to hold it). One player is one playback: a page opened from the feed's video (`.sharedElement`) or the shell's
   * dock takes the same media3 player, its source, position and buffer, never a second one that loads the video again.
   */
  private fun adopt(slot: VideoSlot): VideoDecoder? {
    val player = slot.player
    parked.remove(player)?.let { d ->
      parkedPictures.remove(player)?.let { it.into(slot) }
      return d
    }
    val owner = lent.keys.firstOrNull { it !== slot && it.player === player } ?: return null
    if (owner.hold && owner.born > slot.born) return null
    val d = lent.remove(owner) ?: return null
    handOff(owner, slot, d)
    if (owner.hold) waiting.add(owner)
    return d
  }

  /** [from]'s binding of [d] ends without stopping it (no source taken away, no position lost): [to] takes it up as it is. */
  private fun handOff(from: VideoSlot, to: VideoSlot, d: VideoDecoder) {
    // What the decoder told the view before is still true of the picture: its shape, its renditions, whether it waits.
    to.size = from.size
    to.ratio = from.ratio
    to.levels = from.levels
    to.audios = from.audios
    to.waiting = from.waiting
    // The frame on screen now stands in for the picture until the decoder draws on the new view's surface (its next frame): never the
    // poster, never an empty box. A view that drew the media already keeps its own surface's frame.
    if (to.frame.bridgesFrom(from.frame)) to.bridge = from.frameNow() ?: from.bridge
    detach(from, d)
  }

  /** What a view let go of with its decoder parked: what the next view of the player takes over with it ([handOff]'s, kept for later). */
  private class ParkedPicture(from: VideoSlot) {
    private val frame = from.frame
    val size = from.size
    val ratio = from.ratio
    val levels = from.levels
    val audios = from.audios
    val waiting = from.waiting
    val bridge = if (from.frame.drawn) from.frameNow() ?: from.bridge else null

    fun into(to: VideoSlot) {
      to.size = size
      to.ratio = ratio
      to.levels = levels
      to.audios = audios
      to.waiting = waiting
      if (to.frame.bridgesFrom(frame)) to.bridge = bridge
    }
  }

  private val parkedPictures = HashMap<VideoPlayer, ParkedPicture>()

  /**
   * [slot] stops listening to [d], which keeps its source, position and playback. Its surface keeps the last frame [d] drew there, so
   * a view that drew the media shows that frame, never its poster again ([VideoFirstFrame]).
   */
  private fun detach(slot: VideoSlot, d: VideoDecoder) {
    val listener = slot.listener
    slot.decoder = null
    slot.listener = null
    slot.applied = null
    slot.played = false
    slot.levels = emptyList()
    slot.qualityChoice = -1
    slot.audios = emptyList()
    slot.audioChoice = -1
    slot.cue = ""
    slot.bridge = null
    d.run { exo -> listener?.let(exo::removeListener) }
  }

  /** [slot] takes up [d] as it is (a kept player's decoder): its listener and its surface, nothing loaded again. */
  private fun attach(slot: VideoSlot, d: VideoDecoder) {
    slot.decoder = d
    slot.applied = null
    slot.player.decoder = d
    val listener = slot.listenerFor(d)
    slot.listener = listener
    val surface = slot.surface
    if (surface != null) slot.surfaceUsers.add(d)
    d.run { exo ->
      exo.addListener(listener)
      // A view whose surface is not there yet leaves the decoder drawing where it drew (the view it came from, still in the page): media3
      // releases its codec when its surface is cleared, and would decode again from the last key frame. Its own surface, once there, takes over.
      if (surface != null) exo.setVideoSurface(surface)
    }
  }

  private fun take(slot: VideoSlot): VideoDecoder? {
    free.removeFirstOrNull()?.let { return it }
    if (slot.player.kept || counted() + free.size < limit()) return VideoDecoder(slot.context ?: return null, ++made)
    if (!slot.play) return null
    val victim = lent.keys.firstOrNull { !it.play && !it.player.kept } ?: lent.keys.firstOrNull { !it.player.kept } ?: return null
    val d = lent.remove(victim) ?: return null
    unbind(victim, d)
    victim.player.let { if (it.isPlaying) it.pause() }
    if (victim.hold) waiting.add(victim)
    return d
  }

  private fun release(slot: VideoSlot) {
    val d = lent.remove(slot) ?: return
    val player = slot.player
    if (player.kept || player.isPlaying || player.views.any { it !== slot }) {
      // A kept player's decoder, one playing, or one another view of the player still draws, goes to the next view of it as it is: one
      // waiting now, else whichever comes within PARK_MS (the shell's dock, drawn once the page has gone; the feed's view, in front again as
      // the page goes; a reel's page, which a paging list composes as it lays out, a frame after the screen that covered the feed's).
      val next = waiting.firstOrNull { it.player === player && it.hold }
      if (next != null) {
        waiting.remove(next)
        handOff(slot, next, d)
        lent[next] = d
        attach(next, d)
        sync(next)
        return
      }
      parkedPictures[player] = ParkedPicture(slot)
      detach(slot, d)
      parked[player] = d
      main.postDelayed({
        if (parked[player] === d) {
          parked.remove(player)
          parkedPictures.remove(player)
          unbindPlayer(player, d)
          recycle(d)
        }
      }, PARK_MS)
      return
    }
    unbind(slot, d)
    recycle(d)
  }

  /** A decoder no view holds: kept free for the next one, or destroyed past the bound. */
  private fun recycle(d: VideoDecoder) {
    if (counted() + free.size + 1 > limit()) {
      d.destroy()
    } else {
      free.addLast(d)
      serve()
    }
  }

  /** A parked decoder let go: its position kept on the player, its source taken away. */
  private fun unbindPlayer(player: VideoPlayer, d: VideoDecoder) {
    if (player.decoder === d) player.decoder = null
    d.run { exo ->
      d.session?.release()
      d.session = null
      val pos = exo.currentPosition
      player.resumeMs = pos
      d.positionMs = 0
      exo.stop()
      exo.clearMediaItems()
      exo.clearVideoSurface()
      main.post { if (player.decoder == null) player.currentTime = pos / 1000.0 }
    }
  }

  /** Lends free decoders (or ones still to make) to the views waiting for one. */
  private fun serve() {
    while (waiting.isNotEmpty() && (free.isNotEmpty() || counted() + free.size < limit())) {
      val next = waiting.first()
      waiting.remove(next)
      sync(next)
      if (next.decoder == null) return
    }
  }

  private fun bind(slot: VideoSlot, d: VideoDecoder) {
    val player = slot.player
    slot.decoder = d
    slot.applied = null
    player.decoder = d
    val listener = slot.listenerFor(d)
    slot.listener = listener
    val surface = slot.surface
    if (surface != null) slot.surfaceUsers.add(d)
    val url = player.source
    d.run { exo ->
      exo.addListener(listener)
      if (surface != null) exo.setVideoSurface(surface)
      exo.setMediaItem(mediaItem(url, player.captions, player.nowPlaying), player.resumeMs)
      // The system's media controls (headset and Bluetooth buttons, the Assistant, the media panel): a session over this decoder, made
      // on its thread (media3 asks the player's own looper), named by the decoder.
      // The TV's player has one whatever it says, with the app's previous and next videos.
      val now = player.nowPlaying
      val context = slot.context
      if ((now != null || slot.remote) && context != null) {
        val session = if (slot.remote) remotePlayer(exo, slot) else exo
        d.session = runCatching {
          androidx.media3.session.MediaSession.Builder(context, session).setId("bloom-video-${System.identityHashCode(d)}").build()
        }.getOrNull()
      }
      exo.trackSelectionParameters = audioParameters(
        captionParameters(exo.trackSelectionParameters, player.captions, slot.captionChoice),
        videoAudioLanguages(VideoAudioChoice.remembered(), player.audioLanguage),
      )
      exo.prepare()
    }
  }

  /** [exo] as the TV player's media session drives it: its previous and next are the app's videos (`.onPreviousVideo`, `.onNextVideo`). */
  private fun remotePlayer(exo: ExoPlayer, slot: VideoSlot): Player = object : androidx.media3.common.ForwardingPlayer(exo) {
    override fun getAvailableCommands(): Player.Commands = super.getAvailableCommands().buildUpon()
      .addIf(Player.COMMAND_SEEK_TO_PREVIOUS, slot.onPrevious != null)
      .addIf(Player.COMMAND_SEEK_TO_NEXT, slot.onNext != null)
      .build()

    override fun isCommandAvailable(command: Int): Boolean = availableCommands.contains(command)

    override fun seekToPrevious() {
      val previous = slot.onPrevious ?: return super.seekToPrevious()
      main.post(previous)
    }

    override fun seekToNext() {
      val next = slot.onNext ?: return super.seekToNext()
      main.post(next)
    }
  }

  private fun unbind(slot: VideoSlot, d: VideoDecoder) {
    val player = slot.player
    val listener = slot.listener
    slot.decoder = null
    slot.listener = null
    slot.applied = null
    slot.played = false
    // The surface keeps the last frame drawn there: the view shows it (not the poster) until the next decoder draws the same media at
    // the same position ([VideoFirstFrame]).
    // A new decoder reads its own renditions, on Auto.
    slot.levels = emptyList()
    slot.qualityChoice = -1
    slot.audios = emptyList()
    slot.audioChoice = -1
    slot.cue = ""
    if (player.decoder === d) player.decoder = null
    // The exact position, read where the decoder plays: it becomes `currentTime` on main.
    d.run { exo ->
      d.session?.release()
      d.session = null
      val pos = exo.currentPosition
      player.resumeMs = pos
      d.positionMs = 0
      listener?.let(exo::removeListener)
      exo.stop()
      exo.clearMediaItems()
      exo.clearVideoSurface()
      main.post { if (player.decoder == null) player.currentTime = pos / 1000.0 }
    }
  }

  /** Loads [slot]'s source again from where it was (a retry after it failed): its decoder let go and taken again. */
  fun reload(slot: VideoSlot) {
    slot.failed = false
    // Let go for good, a kept player's too (never parked: its source is what is loaded again).
    lent.remove(slot)?.let { d ->
      unbind(slot, d)
      recycle(d)
    }
    sync(slot)
  }

  /** How many decoders exist (lent or free): the pool's bound, for the bench. */
  fun decoders(): Int = lent.size + free.size + parked.size
}

/**
 * Inside a paging list, the front page and the pages beside it: a [Video] there holds a decoder
 * with its source prepared and paused, so coming to the front only starts it.
 */
internal val LocalVideoWarm = compositionLocalOf { false }

/**
 * A source as media3 plays it: an HLS playlist named as one, since HLS is not found by
 * extractor sniffing (Mention's `utils/hlsSource.ts` rule); else as it comes.
 */
internal fun mediaItem(url: String, captions: List<VideoCaption> = emptyList(), now: VideoNowPlaying? = null): MediaItem {
  // The same resource:/film.mp4 a native app gives AVPlayer. Media3's
  // asset data source reads that file in the application's resource folder.
  val source = android.net.Uri.parse(url)
  val uri = if (source.scheme == "resource" && source.authority.isNullOrEmpty() && source.isHierarchical) {
    val file = source.pathSegments.singleOrNull()
    if (file != null && file.endsWith(".mp4") && '/' !in file && '\\' !in file)
      android.net.Uri.parse("asset:///resources/").buildUpon().appendPath(file).build()
    else source
  } else source
  fun playlist(u: android.net.Uri): Boolean =
    u.path.orEmpty().trimEnd('/').lowercase().endsWith(".m3u8") || u.getQueryParameter("variant") == "hls_master"
  // Oxy's ladder (`?variant=hls_master`, no extension), a `.m3u8` path, or one proxied (`?url=`).
  val hls = playlist(uri) || uri.getQueryParameter("url")?.let { playlist(android.net.Uri.parse(it)) } == true
  val builder = MediaItem.Builder().setUri(uri)
  if (now != null) {
    builder.setMediaMetadata(
      androidx.media3.common.MediaMetadata.Builder()
        .setTitle(now.title)
        .setArtist(now.artist)
        .setArtworkUri(now.artwork?.let { android.net.Uri.parse(it) })
        .build(),
    )
  }
  if (hls) builder.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
  // The caption tracks, side-loaded WebVTT: none is selected until the reader turns one on (`captionParameters`).
  if (captions.isNotEmpty()) {
    builder.setSubtitleConfigurations(
      captions.map { c ->
        MediaItem.SubtitleConfiguration.Builder(android.net.Uri.parse(c.url))
          .setMimeType(androidx.media3.common.MimeTypes.TEXT_VTT)
          .setLanguage(c.lang)
          .setLabel(c.label ?: c.lang)
          .setId(c.url)
          .build()
      },
    )
  }
  return builder.build()
}

/**
 * Which of a video's caption languages ([langs], BCP 47) a reader of [wanted] (the first preferred) reads: the same tag, else the same
 * language ("es" for "es-419"), else the first; -1 when there is none. The DOM's `preferredCaption`.
 */
internal fun preferredCaption(langs: List<String>, wanted: List<String>): Int {
  if (langs.isEmpty()) return -1
  val lower = langs.map { it.lowercase() }
  for (want in wanted) {
    val w = want.lowercase()
    val exact = lower.indexOf(w)
    if (exact >= 0) return exact
    val base = w.substringBefore('-')
    val same = lower.indexOfFirst { it.substringBefore('-') == base }
    if (same >= 0) return same
  }
  return 0
}

/** The text tracks of [captions] as chosen ([choice] among them, -1 for none): off, or the chosen language preferred and on. */
internal fun captionParameters(
  params: androidx.media3.common.TrackSelectionParameters,
  captions: List<VideoCaption>,
  choice: Int,
): androidx.media3.common.TrackSelectionParameters {
  val chosen = captions.getOrNull(choice)
  val b = params.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, chosen == null)
  if (chosen != null) b.setPreferredTextLanguage(chosen.lang).setSelectUndeterminedTextLanguage(true)
  return b.build()
}

/** A rendition of the playing source (an HLS playlist's video track): its picture's height, its bitrate, and where media3 has it. */
internal data class VideoLevel(val height: Int, val bitrate: Int, val group: androidx.media3.common.TrackGroup, val track: Int)

/** An audio track of the source (a media3 audio group): its name, its language tag (BCP 47, or none), whether it is the one heard, and its group. */
internal data class VideoAudio(
  val label: String,
  val language: String?,
  val selected: Boolean,
  val group: androidx.media3.common.TrackGroup,
)

/**
 * The languages a stream's audio is chosen by, most wanted first: the reader's remembered choice (kept by language on this device), then the
 * app's ([VideoPlayer.audioLanguage]). media3 takes the first of them the stream has (a full tag before a primary subtag, any case) and,
 * with none, the playlist's default rendition: the DOM's `pickAudio`.
 */
internal fun videoAudioLanguages(remembered: String?, app: String?): List<String> =
  listOfNotNull(remembered, app?.trim()).map { it.trim() }.filter { it.isNotEmpty() }.distinctBy { it.lowercase() }

/** [params] with the audio languages [languages] preferred; untouched with none (a stream with one audio track plays as it did). */
internal fun audioParameters(
  params: androidx.media3.common.TrackSelectionParameters,
  languages: List<String>,
): androidx.media3.common.TrackSelectionParameters =
  if (languages.isEmpty()) params else params.buildUpon().setPreferredAudioLanguages(*languages.toTypedArray()).build()

/**
 * The reader's audio language, kept on this device by language (never by position: the next stream lists its own renditions), in the app's
 * preferences as the app's sound is ([BloomAudio]). Read as a source loads, written as the reader picks a rendition in the Audio menu.
 */
internal object VideoAudioChoice {
  private const val STORE = "bloom.video"
  private const val KEY = "audioLanguage"

  private fun prefs() = runCatching {
    so.oxy.bloom.std.BloomPlatform.context.getSharedPreferences(STORE, android.content.Context.MODE_PRIVATE)
  }.getOrNull()

  /** The language the reader chose last, or none. */
  fun remembered(): String? = runCatching { prefs()?.getString(KEY, null)?.takeIf { it.isNotBlank() } }.getOrNull()

  /** Keeps [language] as the reader's choice; a rendition with no language keeps nothing (there is nothing to find it by). */
  fun remember(language: String?) {
    if (language.isNullOrBlank()) return
    runCatching { prefs()?.edit()?.putString(KEY, language)?.apply() }
  }
}

/** What a view last applied to its decoder: playing or not, muted, looping, the speed and the volume. */
internal data class VideoApplied(val play: Boolean, val muted: Boolean, val loops: Boolean, val rate: Float, val volume: Float)

/**
 * A video view's own state (main thread): its picture's surface, what it asks of the pool, the
 * decoder it holds, and the first frame.
 */
internal class VideoSlot(val player: VideoPlayer) {
  /** When it was made: of two views of a kept player, the newer shows it ([VideoPool.adopt]). */
  val born = VideoPool.nextBorn()
  var context: Context? = null
  var hold = false
  var play = false
  var muted = false
  var loops = false
  /** The controls' speed and volume (1 and 1 unless they set them). */
  var rate = 1f
  var volume = 1f

  /** Whether [play] was applied as playing to the decoder held now. */
  var played = false
  var applied: VideoApplied? = null
  var decoder: VideoDecoder? = null
  var listener: Player.Listener? = null

  var texture: TextureView? = null
  var surface: Surface? = null
  private var surfaceTexture: SurfaceTexture? = null

  /** The decoders given [surface]: each lets it go before it is released. */
  val surfaceUsers = LinkedHashSet<VideoDecoder>()

  /** Whether its surface has drawn the media's first frame: from then on the poster never covers it again ([VideoFirstFrame]). */
  val frame = VideoFirstFrame()

  /** The frame the view this one took the decoder from showed, drawn until the decoder draws its own here ([VideoPool.handOff]). */
  var bridge by mutableStateOf<androidx.compose.ui.graphics.ImageBitmap?>(null)

  /** The frame on this view's surface now, as a bitmap (the texture's own copy), or none. */
  fun frameNow(): androidx.compose.ui.graphics.ImageBitmap? =
    texture?.takeIf { it.isAvailable }?.bitmap?.asImageBitmap()
  /** What the controls draw: the buffered position (seconds), waiting for data, a failure, the picture's shape (0 before), the ends reached. */
  var buffered by mutableStateOf(0.0)
  var waiting by mutableStateOf(false)
  var failed by mutableStateOf(false)
  var ratio by mutableStateOf(0f)
  var ended by mutableStateOf(0)
  /** The renditions of the source (media3's video tracks) and the one chosen in the quality menu (-1: Auto, media3's adaptive choice). */
  var levels by mutableStateOf<List<VideoLevel>>(emptyList())
  var qualityChoice by mutableStateOf(-1)
  /** The source's audio tracks (media3's audio groups, a language each) and the one chosen (-1: the stream's own choice). */
  var audios by mutableStateOf<List<VideoAudio>>(emptyList())
  var audioChoice by mutableStateOf(-1)
  /** The sleep timer: its choice (minutes; 0 off; -1 the end of the video), when its minutes run out (a clock time, 0: none), and whether
   *  it stopped the video at its end (nothing plays next until it plays again). */
  var sleepChoice by mutableStateOf(0)
  var sleepUntil by mutableStateOf(0L)
  var slept by mutableStateOf(false)
  /** The caption chosen (-1: off) and the cue showing now, drawn over the picture. */
  var captionChoice by mutableStateOf(-1)
  var cue by mutableStateOf("")
  var size: VideoSize = VideoSize.UNKNOWN
  var fit: ContentFit = ContentFit.cover
  /** The TV's player (`docs/tv.mdx` §4): its media session is on whatever it says is playing, and its previous and next videos are the
   *  session's (the remote's media keys, the Assistant's "next"). Read as a decoder is bound. */
  var remote = false
  /** It autoplays (`.autoplay()`) and is on screen: back in front, its player may start again as autoplay starts it ([VideoPlayer.media]). */
  var autoplayOnScreen = false
  var onPrevious: (() -> Unit)? = null
  var onNext: (() -> Unit)? = null

  /** Shows caption [index] of the player's captions from now on (-1: off). */
  fun chooseCaption(index: Int) {
    captionChoice = index
    if (index < 0) cue = ""
    val captions = player.captions
    decoder?.run { exo -> exo.trackSelectionParameters = captionParameters(exo.trackSelectionParameters, captions, index) }
  }

  /** Plays rendition [index] of [levels] from now on (-1: Auto): a track override on the decoder, or none. */
  fun chooseQuality(index: Int) {
    qualityChoice = index
    val level = levels.getOrNull(index)
    decoder?.run { exo ->
      val params = exo.trackSelectionParameters.buildUpon()
      if (level == null) {
        params.clearOverridesOfType(C.TRACK_TYPE_VIDEO)
      } else {
        params.setOverrideForType(androidx.media3.common.TrackSelectionOverride(level.group, level.track))
      }
      exo.trackSelectionParameters = params.build()
    }
  }

  /** Plays audio track [index] of [audios] from now on, its language kept on this device: a track override on the decoder. */
  fun chooseAudio(index: Int) {
    val audio = audios.getOrNull(index) ?: return
    audioChoice = index
    VideoAudioChoice.remember(audio.language)
    decoder?.run { exo ->
      exo.trackSelectionParameters = exo.trackSelectionParameters.buildUpon()
        .setOverrideForType(androidx.media3.common.TrackSelectionOverride(audio.group, 0))
        .build()
    }
  }

  /** A binding's listener to [d]: it runs on the decoder's thread and is stale once unbound. */
  fun listenerFor(d: VideoDecoder): Player.Listener = object : Player.Listener {
    override fun onCues(cueGroup: androidx.media3.common.text.CueGroup) {
      val me = this
      val text = cueGroup.cues.mapNotNull { it.text?.toString() }.joinToString("\n")
      VideoPool.main.post { if (listener === me) cue = text }
    }

    override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
      val me = this
      val found = ArrayList<VideoLevel>()
      for (group in tracks.groups) {
        if (group.type != C.TRACK_TYPE_VIDEO) continue
        for (i in 0 until group.length) {
          if (!group.isTrackSupported(i)) continue
          val format = group.getTrackFormat(i)
          if (format.height > 0) found.add(VideoLevel(format.height, maxOf(format.bitrate, 0), group.mediaTrackGroup, i))
        }
      }
      // The audio tracks: a group each (a language, an audio description), named by its label, else its language in the device's.
      val sounds = ArrayList<VideoAudio>()
      for (group in tracks.groups) {
        if (group.type != C.TRACK_TYPE_AUDIO || group.length == 0 || !group.isTrackSupported(0)) continue
        val format = group.getTrackFormat(0)
        val name = format.label ?: format.language?.let { java.util.Locale.forLanguageTag(it).getDisplayName(java.util.Locale.getDefault()) }
        val language = format.language?.takeIf { it.isNotBlank() && it != C.LANGUAGE_UNDETERMINED }
        sounds.add(VideoAudio(name?.takeIf { it.isNotBlank() } ?: "${sounds.size + 1}", language, group.isSelected, group.mediaTrackGroup))
      }
      VideoPool.main.post {
        if (listener === me) {
          levels = found
          audios = sounds
          // The rendition heard is the menu's choice, whoever made it (the reader, the remembered language, the stream's default).
          sounds.indexOfFirst { it.selected }.takeIf { it >= 0 }?.let { audioChoice = it }
        }
      }
    }

    // The system paused it (another app took the audio focus for good, headphones unplugged): the player says so, and stays paused (as
    // the reader's pause: autoplay does not start it again) until it is played again.
    override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
      if (playWhenReady) return
      if (reason != Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS &&
        reason != Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY
      ) return
      val me = this
      VideoPool.main.post {
        if (listener === me && player.isPlaying) {
          player.held = true
          player.pause()
        }
      }
    }

    // The first frame is on the surface: the picture is fitted to its shape in the same step the poster goes, so the frame is never shown
    // stretched to the view. media3 may tell the size only after it (a paused page's first frame, prepared beside the one in front): the
    // poster went and the frame showed squeezed to the screen until the page played (Clips on the Pixel 10 Pro).
    override fun onRenderedFirstFrame() {
      val me = this
      val shape = d.shape()
      VideoPool.main.post {
        if (listener === me) {
          if (shape != null) shaped(shape)
          frame.rendered()
          bridge = null
        }
      }
    }

    override fun onVideoSizeChanged(videoSize: VideoSize) {
      val me = this
      VideoPool.main.post { if (listener === me) shaped(videoSize) }
    }

    override fun onPlaybackStateChanged(state: Int) {
      val me = this
      VideoPool.main.post {
        if (listener === me) {
          waiting = state == Player.STATE_BUFFERING
          if (state == Player.STATE_ENDED) ended++
        }
      }
    }

    override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
      val me = this
      VideoPool.main.post {
        if (listener === me) {
          waiting = false
          // A playlist that fails plays its fallback (the original file) from where it was, as the DOM does; with none it says so.
          val p = player
          val back = p.fallback
          if (back != null && !p.failedOver && back != p.url) {
            p.failedOver = true
            VideoPool.reload(this@VideoSlot)
          } else {
            failed = true
          }
        }
      }
    }
  }

  /**
   * The TextureView's surface, handed to the decoder on its thread. Released only once every
   * decoder that had it has let it go (so returning false from destroyed: it is ours to free),
   * which ExoPlayer's own TextureView binding instead waits for on main.
   */
  val surfaceListener = object : TextureView.SurfaceTextureListener {
    override fun onSurfaceTextureAvailable(st: SurfaceTexture, width: Int, height: Int) {
      val s = Surface(st)
      surface = s
      surfaceTexture = st
      decoder?.let { d ->
        surfaceUsers.add(d)
        d.run { it.setVideoSurface(s) }
      }
    }

    override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, width: Int, height: Int) = fitTexture()

    override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
      // The picture may have moved to another view first (full screen): only that view's own surface is let go.
      if (surfaceTexture !== st) {
        st.release()
        return false
      }
      val s = surface
      surface = null
      surfaceTexture = null
      val users = surfaceUsers.filter { !it.dead }
      surfaceUsers.clear()
      fun free() {
        s?.release()
        st.release()
      }
      if (s == null || users.isEmpty()) {
        free()
        return false
      }
      val left = java.util.concurrent.atomic.AtomicInteger(users.size)
      for (d in users) {
        val posted = d.run { exo ->
          exo.clearVideoSurface(s)
          if (left.decrementAndGet() == 0) free()
        }
        if (!posted && left.decrementAndGet() == 0) free()
      }
      return false
    }

    override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
  }

  /** The picture's shape is [videoSize]: the box's ratio, and the picture fitted to it. */
  fun shaped(videoSize: VideoSize) {
    size = videoSize
    if (videoSize.width > 0 && videoSize.height > 0) ratio = videoSize.width * videoSize.pixelWidthHeightRatio / videoSize.height
    fitTexture()
  }

  /** The picture fitted to its box: `cover` fills it (cropped), `contain` fits inside it. */
  fun fitTexture() {
    val view = texture ?: return
    val vw = size.width * size.pixelWidthHeightRatio
    val vh = size.height.toFloat()
    val w = view.width.toFloat()
    val h = view.height.toFloat()
    if (vw <= 0f || vh <= 0f || w <= 0f || h <= 0f) return
    val scale = when (fit) {
      ContentFit.cover -> maxOf(w / vw, h / vh)
      else -> minOf(w / vw, h / vh)
    }
    val m = Matrix()
    // TextureView stretches the picture to the view: undo that, then scale it as fitted.
    m.setScale(vw * scale / w, vh * scale / h, w / 2f, h / 2f)
    view.setTransform(m)
  }
}

/** The picture of [slot]'s player on a TextureView (it clips and scrolls with the page), fitted as the slot says. */
@Composable @androidx.compose.ui.UiComposable
internal fun VideoPicture(slot: VideoSlot, modifier: Modifier = Modifier) {
  // A view of its own for each slot: a place that draws another player next (a pager's turn, the same screen given the next video) makes a
  // new TextureView for the new slot, whose surface, shape and fit are that slot's, never the last one's view with its frame and transform.
  androidx.compose.runtime.key(slot) {
    AndroidView(
      factory = { c ->
        TextureView(c).also { view ->
          slot.texture = view
          view.surfaceTextureListener = slot.surfaceListener
          view.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> slot.fitTexture() }
        }
      },
      modifier = modifier,
    )
  }
}

/**
 * A TV player's picture that leaves room around it (`docs/tv.mdx` §4): the media's own shape centred in the player, its corners rounded by
 * [Corner.sm] (a tall clip between its sides), and the player's whole box, square, when the media fills it (a wide video on a wide screen,
 * or its size not known yet). One pass: the media's ratio against the box's.
 */
private fun Modifier.tvPicture(ratio: Float): Modifier = composed {
  // Whether the media fills the box, as the last layout found: read by the layer, so only its clip changes with it.
  val fills = remember { mutableStateOf(true) }
  Modifier
    .layout { measurable, c ->
      val w = c.fillWidth()
      val h = c.fillHeight()
      val fit = ratio <= 0f || !c.hasBoundedWidth || !c.hasBoundedHeight || h == 0 ||
        kotlin.math.abs(ratio - w.toFloat() / h) <= TV_FILL_TOLERANCE * ratio
      if (fills.value != fit) fills.value = fit
      val (pw, ph) = when {
        fit -> w to h
        w / ratio <= h -> w to (w / ratio).roundToInt()
        else -> (h * ratio).roundToInt() to h
      }
      val p = measurable.measure(Constraints.fixed(pw, ph))
      layout(w, h) { p.place((w - pw) / 2, (h - ph) / 2) }
    }
    .graphicsLayer {
      clip = !fills.value
      shape = androidx.compose.foundation.shape.RoundedCornerShape(Corner.sm)
    }
}

/** How near the media's ratio is to the box's for it to fill it (a share of its ratio): a 16:9 video on a 16:9 TV. */
private const val TV_FILL_TOLERANCE = 0.02f

/**
 * The box of a video with no height of its own (a column that scrolls, a height that is only a cap): the media's shape once
 * its size is known ([VideoSlot.ratio]). Under a ceiling (`.frame(maxHeight:)`) it takes the media's own width there, the ceiling
 * times its ratio and never wider than its parent, so a tall video is narrow rather than a full-width box with black bars (the DOM's).
 * One pass, nothing measured and handed back. A frame that fixes the height, or `.aspectRatio`, wins.
 */
private fun Modifier.videoShape(ratio: Float): Modifier = layout { measurable, c ->
  if (!c.hasBoundedWidth && c.hasBoundedHeight) {
    // A horizontal strip supplies only the height. Give the video its natural width there,
    // including a usable first frame while the stream has not reported its shape yet.
    val h = c.fillHeight()
    val w = (h * (if (ratio.isFinite() && ratio > 0f) ratio else 16f / 9f)).roundToInt().coerceAtLeast(c.minWidth)
    val p = measurable.measure(Constraints.fixed(w, h))
    layout(p.width, p.height) { p.place(0, 0) }
  } else if (c.hasFixedHeight || !c.hasBoundedWidth || ratio <= 0f) {
    val p = measurable.measure(c)
    layout(p.width, p.height) { p.place(0, 0) }
  } else {
    val ceiling = if (c.hasBoundedHeight) (c.maxHeight * ratio).roundToInt() else c.maxWidth
    val w = minOf(c.maxWidth, ceiling).coerceAtLeast(c.minWidth)
    val h = (w / ratio).roundToInt().coerceIn(c.minHeight, c.maxHeight)
    val p = measurable.measure(Constraints.fixed(w, h))
    layout(w, h) { p.place(0, 0) }
  }
}

/**
 * `Video(player:)`: the picture of [player], on a TextureView (it clips and scrolls with the
 * page), with its `.poster(url)` until the first frame is on screen, fitted by `.videoGravity`
 * (or `contentFit`). It holds a pool decoder while its player plays, or while it is warm (a
 * paging list's front page or one beside it), prepared and paused until it plays.
 *
 * `.controls(.automatic)` draws Bloom's player over it ([VideoControlsLayer], the DOM's and SwiftUI's): the progress bar over a
 * floating toolbar of glass islands (play, the sound, the time, the chapter, autoplay, settings with the speed, and full screen, which
 * turns the phone on its side for a wide video). `.chapters([…])` segments the bar, `.autoplayNext($on)` adds the autoplay switch. Android has
 * no player controls of its own, so `.nativeControls(true)` draws Bloom's too. `.onTimeUpdate` follows the position, `.onEnded`
 * runs when it plays to its end (it pauses there; never while it loops), and a video that fails says so.
 */
@Composable @androidx.compose.ui.UiComposable
fun Video(
  player: VideoPlayer,
  poster: String? = null,
  muted: Boolean? = null,
  loops: Boolean? = null,
  autoplay: Boolean = false,
  contentFit: ContentFit = ContentFit.cover,
  videoGravity: VideoGravity? = null,
  controls: VideoControls = VideoControls.hidden,
  nativeControls: Boolean = false,
  allowsPictureInPicture: Boolean = true,
  labels: VideoLabels? = null,
  onTimeUpdate: ((Double) -> Unit)? = null,
  onEnded: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  chapters: List<VideoChapter>? = null,
  autoplayNext: so.oxy.bloom.std.Binding<Boolean>? = null,
  upNext: VideoUpNext? = null,
  onAutoplayNext: (() -> Unit)? = null,
  fallback: String? = null,
  captions: List<VideoCaption>? = null,
  startAt: Number? = null,
  nowPlaying: VideoNowPlaying? = null,
  onCaption: ((String) -> Unit)? = null,
  endScreen: List<VideoUpNext>? = null,
  onEndScreen: ((Long) -> Unit)? = null,
  startsPictureInPictureAutomatically: Boolean = false,
  onPreviousVideo: (() -> Unit)? = null,
  onNextVideo: (() -> Unit)? = null,
  playerActions: List<VideoAction>? = null,
  onPlayerAction: ((Long) -> Unit)? = null,
  playerShelf: (@Composable () -> Unit)? = null,
  skipRanges: List<VideoSkipRange>? = null,
  playerAuthorCard: (@Composable () -> Unit)? = null,
  // `.hoverPreview(delay)`: a card's preview while a pointer rests on it, the web's (`video-preview.ts`). Kept: a phone has no pointer to
  // rest, and a TV's `MediaCard` previews on its focus.
  @Suppress("UNUSED_PARAMETER") hoverPreview: Number? = null,
  // `.audioLanguage(tag)`: the language the reader hears by default on a stream with more than one audio rendition (BCP 47).
  audioLanguage: String? = null,
) {
  val context = LocalContext.current
  // The queue's previous and next as a vertical pager (`docs/tv.mdx` §4): the way the last one asked went (-1 up to the previous, 1 down to
  // the next), so the source the app gives next comes in from that side. Every caller (the remote, the media session, picture in picture)
  // asks through these.
  var turning by remember { mutableIntStateOf(0) }
  @Suppress("NAME_SHADOWING")
  val onPreviousVideo = onPreviousVideo?.let { go -> { turning = -1; go() } }
  @Suppress("NAME_SHADOWING")
  val onNextVideo = onNextVideo?.let { go -> { turning = 1; go() } }
  // A new source after a turn slides in from its side, over the screen's height, as a TV app's vertical pager does; any other comes in place.
  val tv = LocalTv.current
  val slide = remember(player) { androidx.compose.animation.core.Animatable(if (tv) turning.toFloat() else 0f) }
  LaunchedEffect(player) {
    turning = 0
    if (slide.value != 0f) {
      slide.animateTo(0f, androidx.compose.animation.core.tween(VIDEO_PAGE_MS, easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0f, 0f, 1f)))
    }
  }
  val slot = remember(player) { VideoSlot(player) }
  // `.muted()` and `.loops()`: the player's, when the view says (an app's player keeps its own otherwise).
  if (muted != null && player.isMuted != muted) player.isMuted = muted
  if (loops != null && player.loops != loops) player.loops = loops
  // `.autoplay()`: it plays as it comes half on screen (in its window) and pauses as it leaves, as a feed's video does, and pauses when
  // covered by another screen or tab. It acts on those changes only: a video another one took the decoder from stays paused until it comes
  // on screen again, one the reader paused with the controls ([VideoPlayer.held]) stays paused, and a kept player (the shell's dock) plays on.
  val view = LocalView.current
  val shown = remember(player) { booleanArrayOf(false) }
  if (autoplay) LaunchedEffect(player) { if (shown[0] && !player.held) player.autoplay() }
  val watch = if (!autoplay) {
    Modifier
  } else {
    Modifier.onGloballyPositioned { coordinates ->
      val bounds = coordinates.boundsInWindow()
      val area = coordinates.size.width.toFloat() * coordinates.size.height
      val visible = bounds.width * bounds.height
      val window = android.graphics.Rect().also { view.getWindowVisibleDisplayFrame(it) }
      val onScreen = area > 0f && visible / area >= 0.5f && bounds.bottom > window.top && bounds.top < window.bottom
      if (onScreen != shown[0]) {
        shown[0] = onScreen
        slot.autoplayOnScreen = onScreen
        // Another (newer) view shows the player now (a page opened from this one, the shell's dock): this one's place says nothing.
        if (player.shownElsewhere(slot)) {
        } else if (onScreen) {
          if (!player.held) player.autoplay()
        } else if (!player.kept) {
          player.pause()
        }
      }
    }
  }
  val routeInFront = LocalRouteInFront.current
  if (autoplay) LaunchedEffect(player, routeInFront) { if (!routeInFront && !player.kept && !player.shownElsewhere(slot)) player.pause() }
  // `.fallback(url)`: the original file behind the playlist; a new one is tried afresh.
  if (player.fallback != fallback) {
    player.fallback = fallback
    player.failedOver = false
  }
  // `.captions([…])` and `.nowPlaying(…)`: given to the next source loaded.
  player.captions = captions.orEmpty()
  player.nowPlaying = nowPlaying
  // `.audioLanguage(tag)`: the next source loaded plays this language when it has it and the reader chose none ([audioParameters]).
  player.audioLanguage = audioLanguage
  // The language of the captions the reader turned on in this view: the next video drawn here (autoplay, a suggestion) shows its track of
  // that language, as YouTube keeps captions on from one video to the next. With `.onCaption`, the app draws the captions: the track of
  // that language (else the reader's, else the first) is chosen, and the words of its cue are handed over as they change.
  val captionLang = remember { mutableStateOf<String?>(null) }
  val drawsCaptions = onCaption != null
  LaunchedEffect(slot, captions, drawsCaptions) {
    val langs = player.captions.map { it.lang }
    val want = when {
      drawsCaptions -> preferredCaption(langs, listOfNotNull(captionLang.value) + java.util.Locale.getDefault().toLanguageTag())
      else -> captionLang.value?.let { lang -> langs.indexOf(lang) } ?: -1
    }
    if (want >= 0 && slot.captionChoice != want) slot.chooseCaption(want)
    if (!drawsCaptions) {
      // The reader's changes from now on (the first value is the one just chosen).
      var first = true
      snapshotFlow { slot.captionChoice }.collect { i ->
        if (first) first = false else captionLang.value = player.captions.getOrNull(i)?.lang
      }
    }
  }
  val cueTo by rememberUpdatedState(onCaption)
  if (drawsCaptions) LaunchedEffect(slot) { snapshotFlow { slot.cue }.collect { cueTo?.invoke(it) } }
  // `.startAt(seconds)`: where it starts; another value (another timestamp opened) moves it there.
  // A number of either kind (`.startAt(83)` is a whole number, a position read from a link a Double).
  val start = startAt?.toDouble()
  LaunchedEffect(player, start) { if (start != null && start > 0) player.seek(start) }
  // Full screen is the view's, not one player's: the next video swapped in (autoplay, a suggestion) stays in it.
  var fullscreen by remember { mutableStateOf(false) }
  slot.fit = when {
    fullscreen -> ContentFit.contain
    videoGravity == VideoGravity.fill -> ContentFit.cover
    videoGravity == VideoGravity.fit -> ContentFit.contain
    else -> contentFit
  }
  // A screen under another, or a tab not in front, keeps its composition but plays nothing.
  val inFront = LocalRouteInFront.current || fullscreen
  val playing = player.isPlaying && inFront
  // While it plays the screen stays on and the app's screensaver waits (`Screensaver.kt`): a video is watched, not idle.
  BloomKeepAwake(playing)
  // Warm (prepared, paused, beside the page in front) unless the person saves data.
  val warm = LocalVideoWarm.current && inFront && !VideoPool.savesData
  // Silent when it says so or when the app's audio session is muted (read here, so a change of the session draws it again).
  // A preview beside a kept player playing with its sound (the dock) is silent too: it takes nothing from it ([MediaSound]).
  val muted = player.silentNow
  val loops = player.loops
  SideEffect {
    slot.context = context.applicationContext
    // A video paused in front keeps its decoder, and so its surface's paused frame (no poster over it, no source loaded again), until
    // another player that starts takes it or the view leaves the front.
    slot.hold = playing || warm || (inFront && slot.decoder != null)
    slot.play = playing
    slot.muted = muted
    slot.loops = loops
    if (!autoplay) slot.autoplayOnScreen = false
    VideoPool.sync(slot)
  }
  DisposableEffect(slot) {
    player.views.add(slot)
    onDispose {
      player.views.remove(slot)
      slot.hold = false
      VideoPool.sync(slot)
    }
  }
  // Picture in picture ([BloomPictureInPicture]): a video that allows it and starts it on its own (`.allowsPictureInPicture`,
  // `.startsPictureInPictureAutomatically`, as expo-video's pair), playing in front with its sound, is the one that floats if the reader
  // leaves the app now (a muted preview never does), from its place on screen; it withdraws as it stops or goes. Its window has play and
  // pause, and the app's previous and next (`.onPreviousVideo`, `.onNextVideo`).
  val pipBounds = remember(slot) { arrayOfNulls<android.graphics.Rect>(1) }
  val floats = allowsPictureInPicture && startsPictureInPictureAutomatically
  val offersPip = floats && playing && !muted
  val words = videoWords(labels)
  val transport = PictureInPictureTransport(
    play = words.play, pause = words.pause, previous = onPreviousVideo?.let { words.previous to it },
    next = onNextVideo?.let { words.next to it },
  )
  if (floats) {
    SideEffect { if (offersPip) BloomPictureInPicture.offer(slot, pipBounds[0], transport) else BloomPictureInPicture.withdraw(slot) }
    DisposableEffect(slot) { onDispose { BloomPictureInPicture.withdraw(slot) } }
  }
  val pipPlace = if (!floats) Modifier else Modifier.onGloballyPositioned { c ->
    val b = c.boundsInWindow()
    val rect = android.graphics.Rect(b.left.toInt(), b.top.toInt(), b.right.toInt(), b.bottom.toInt())
    if (rect != pipBounds[0]) {
      pipBounds[0] = rect
      if (offersPip) BloomPictureInPicture.offer(slot, rect, transport)
    }
  }
  // While the window shows this video, its place in the page is black (the window draws the picture), as full screen leaves it.
  val pipped = BloomPictureInPicture.shows(slot)
  // The position, the length and the buffered part, while it plays.
  LaunchedEffect(player, playing) {
    while (playing) {
      slot.decoder?.readPosition(player, slot)
      delay(250)
    }
  }
  // The end: it pauses there (playing again starts it over) and the app hears it.
  val end by rememberUpdatedState(onEnded)
  LaunchedEffect(slot.ended) {
    if (slot.ended > 0 && !player.loops) {
      slot.decoder?.readPosition(player, slot)
      player.pause()
      end?.invoke()
    }
  }
  val time by rememberUpdatedState(onTimeUpdate)
  if (onTimeUpdate != null) {
    LaunchedEffect(player) { snapshotFlow { player.currentTime }.collect { time?.invoke(it) } }
  }
  val drawn = controls == VideoControls.automatic || nativeControls
  // In the TV host a video with controls is the TV's player (`docs/tv.mdx` §4): the remote drives it.
  val remote = LocalTv.current && drawn
  SideEffect {
    slot.remote = remote
    slot.onPrevious = onPreviousVideo
    slot.onNext = onNextVideo
  }
  // Where it is in its screen's window, for a top toolbar over media (`TopToolbarTone.onImage`): it reads whether a video is under its row.
  val screen = LocalChromeStack.current
  val placed = if (screen == null) Modifier else Modifier.onGloballyPositioned { c ->
    val top = c.positionInWindow().y
    val span = top to top + c.size.height
    if (screen.media[slot] != span) screen.media[slot] = span
  }
  if (screen != null) DisposableEffect(screen, slot) { onDispose { screen.media.remove(slot) } }
  // In a shared view (`.sharedElement`), where the picture is drawn: its move carries it from the fit it had to this one.
  val shared = remember(slot) { SharedMedia() }
  shared.naturalWidth = slot.ratio
  shared.naturalHeight = if (slot.ratio > 0f) 1f else 0f
  shared.cover = slot.fit == ContentFit.cover
  // Clipped: a covering picture is scaled past the box (the TextureView's transform).
  Box(modifier.sharedMedia(shared).then(watch).videoShape(slot.ratio).clipToBounds().then(placed).then(pipPlace)) {
    // The picture and its controls, which a turn of the pager slides in.
    Box(Modifier.fillMaxSize().graphicsLayer { translationY = slide.value * size.height }) {
      // A TV's player draws a picture that leaves room around it (a tall clip, `.contentFit(.contain)`) in its own rounded box.
      Box(if (remote && slot.fit == ContentFit.contain) Modifier.tvPicture(slot.ratio) else Modifier.fillMaxSize()) {
        if (!fullscreen && !pipped) VideoPicture(slot, Modifier.fillMaxSize()) else Box(Modifier.fillMaxSize().background(Color.Black))
        val bridge = slot.bridge
        when (slot.frame.cover(poster = poster != null, bridge = bridge != null)) {
          // The frame the view it came from showed, until the decoder draws here: the same picture, never the poster.
          VideoCover.Bridge -> if (bridge != null) androidx.compose.foundation.Image(
            bridge, null, Modifier.fillMaxSize(),
            contentScale = if (slot.fit == ContentFit.contain) androidx.compose.ui.layout.ContentScale.Fit else androidx.compose.ui.layout.ContentScale.Crop,
          )
          // Until the media's first frame is on the surface; never after it (a pause, a loop, a seek, the decoder lent elsewhere and back).
          VideoCover.Poster -> if (poster != null) BloomImage(poster, slot.fit, Modifier.fillMaxSize(), benchMark = false, placeholder = false)
          VideoCover.Surface -> {}
        }
      }
      // The caption showing, over the foot of the picture (above the controls' toolbar); the app's to draw with `.onCaption`.
      if (slot.cue.isNotEmpty() && !drawsCaptions) VideoCue(slot.cue, Modifier.align(androidx.compose.ui.Alignment.BottomCenter))
      if (drawn && !fullscreen) {
        VideoControlsLayer(
          player, slot, labels, fullscreen = false, onFullscreen = { fullscreen = it }, modifier = Modifier.fillMaxSize(),
          chapters = chapters, autoplayNext = autoplayNext, upNext = upNext, onAutoplayNext = onAutoplayNext,
          endScreen = endScreen, onEndScreen = onEndScreen, remote = remote, onPrevious = onPreviousVideo, onNext = onNextVideo,
          actions = playerActions.orEmpty(), onAction = onPlayerAction, shelf = playerShelf, authorCard = playerAuthorCard,
          skipRanges = skipRanges.orEmpty(),
        )
      } else if (!drawn && slot.failed) {
        VideoUnavailable(videoWords(labels), retry = null, modifier = Modifier.fillMaxSize())
      }
    }
  }
  if (fullscreen) {
    VideoFullScreen(
      player, slot, labels, chapters, autoplayNext, upNext, onAutoplayNext, endScreen, onEndScreen, playerActions.orEmpty(), onPlayerAction,
      skipRanges = skipRanges.orEmpty(),
    ) { fullscreen = false }
  }
}

/**
 * `Video(url:, poster:)` with `.muted()`, `.loops()` and `.autoplay()`: a player of its own;
 * autoplaying, it plays as it comes half on screen (in its window) and pauses as it leaves, as
 * a feed's video does. It acts on those changes only: a video another one took the decoder from
 * stays paused until it comes on screen again.
 */
@Composable @androidx.compose.ui.UiComposable
fun Video(
  url: String,
  poster: String? = null,
  muted: Boolean = false,
  loops: Boolean = false,
  autoplay: Boolean = false,
  contentFit: ContentFit = ContentFit.cover,
  videoGravity: VideoGravity? = null,
  controls: VideoControls = VideoControls.hidden,
  nativeControls: Boolean = false,
  allowsPictureInPicture: Boolean = true,
  labels: VideoLabels? = null,
  onTimeUpdate: ((Double) -> Unit)? = null,
  onEnded: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  chapters: List<VideoChapter>? = null,
  autoplayNext: so.oxy.bloom.std.Binding<Boolean>? = null,
  upNext: VideoUpNext? = null,
  onAutoplayNext: (() -> Unit)? = null,
  fallback: String? = null,
  captions: List<VideoCaption>? = null,
  startAt: Number? = null,
  nowPlaying: VideoNowPlaying? = null,
  onCaption: ((String) -> Unit)? = null,
  endScreen: List<VideoUpNext>? = null,
  onEndScreen: ((Long) -> Unit)? = null,
  startsPictureInPictureAutomatically: Boolean = false,
  onPreviousVideo: (() -> Unit)? = null,
  onNextVideo: (() -> Unit)? = null,
  playerActions: List<VideoAction>? = null,
  onPlayerAction: ((Long) -> Unit)? = null,
  playerShelf: (@Composable () -> Unit)? = null,
  skipRanges: List<VideoSkipRange>? = null,
  playerAuthorCard: (@Composable () -> Unit)? = null,
  hoverPreview: Number? = null,
  audioLanguage: String? = null,
) {
  val player = remember(url) { VideoPlayer(url) }
  // Its own player: paused with the view, and while another screen or tab covers it.
  DisposableEffect(player) { onDispose { player.pause() } }
  val inFront = LocalRouteInFront.current
  LaunchedEffect(inFront) { if (!inFront) player.pause() }
  Video(
    player, poster, muted, loops, autoplay, contentFit, videoGravity, controls, nativeControls, allowsPictureInPicture, labels,
    onTimeUpdate, onEnded, modifier, chapters, autoplayNext, upNext, onAutoplayNext, fallback, captions, startAt, nowPlaying, onCaption,
    endScreen, onEndScreen, startsPictureInPictureAutomatically, onPreviousVideo, onNextVideo, playerActions, onPlayerAction, playerShelf,
    skipRanges = skipRanges,
    playerAuthorCard = playerAuthorCard,
    hoverPreview = hoverPreview,
    audioLanguage = audioLanguage,
  )
}
