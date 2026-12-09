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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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

  /** What a decoder that takes it up plays: its URL, or its fallback once the URL failed. */
  internal val source: String get() = fallback?.takeIf { failedOver } ?: url

  fun play() {
    isPlaying = true
  }

  fun pause() {
    decoder?.readPosition(this)
    isPlaying = false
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
      exo = ExoPlayer.Builder(context).setLooper(thread.looper).setLoadControl(VideoPool.loadControl()).build()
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

  /** A paging list came on screen: up to [PAGER_MAX] decoders while one is. */
  fun pagerShown() {
    pagers++
    serve()
  }

  fun pagerGone() {
    pagers--
    while (free.isNotEmpty() && lent.size + free.size > limit()) free.removeLast().destroy()
  }

  /** Brings [slot]'s decoder in line with what it asks: held or not, playing or not. */
  fun sync(slot: VideoSlot) {
    if (!slot.hold) {
      waiting.remove(slot)
      release(slot)
      return
    }
    val d = slot.decoder ?: (take(slot) ?: run {
      waiting.add(slot)
      return
    }).also { d ->
      waiting.remove(slot)
      lent[slot] = d
      bind(slot, d)
    }
    if (slot.play && !slot.played) {
      // The most recently played now: the last its decoder is taken from.
      lent.remove(slot)
      lent[slot] = d
    }
    slot.played = slot.play
    val want = VideoApplied(slot.play, slot.muted, slot.loops, slot.rate, slot.volume)
    if (slot.applied != want) {
      slot.applied = want
      d.run { exo ->
        exo.volume = if (want.muted) 0f else want.volume
        exo.repeatMode = if (want.loops) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        if (exo.playbackParameters.speed != want.rate) exo.setPlaybackSpeed(want.rate)
        exo.playWhenReady = want.play
      }
    }
  }

  private fun take(slot: VideoSlot): VideoDecoder? {
    free.removeFirstOrNull()?.let { return it }
    if (lent.size + free.size < limit()) return VideoDecoder(slot.context ?: return null, ++made)
    if (!slot.play) return null
    val victim = lent.keys.firstOrNull { !it.play } ?: lent.keys.firstOrNull() ?: return null
    val d = lent.remove(victim) ?: return null
    unbind(victim, d)
    victim.player.let { if (it.isPlaying) it.pause() }
    if (victim.hold) waiting.add(victim)
    return d
  }

  private fun release(slot: VideoSlot) {
    val d = lent.remove(slot) ?: return
    unbind(slot, d)
    if (lent.size + free.size + 1 > limit()) {
      d.destroy()
    } else {
      free.addLast(d)
      serve()
    }
  }

  /** Lends free decoders (or ones still to make) to the views waiting for one. */
  private fun serve() {
    while (waiting.isNotEmpty() && (free.isNotEmpty() || lent.size + free.size < limit())) {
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
    val listener = slot.listenerFor()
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
      val now = player.nowPlaying
      val context = slot.context
      if (now != null && context != null) {
        d.session = runCatching {
          androidx.media3.session.MediaSession.Builder(context, exo).setId("bloom-video-${System.identityHashCode(d)}").build()
        }.getOrNull()
      }
      exo.trackSelectionParameters = captionParameters(exo.trackSelectionParameters, player.captions, slot.captionChoice)
      exo.prepare()
    }
  }

  private fun unbind(slot: VideoSlot, d: VideoDecoder) {
    val player = slot.player
    val listener = slot.listener
    slot.decoder = null
    slot.listener = null
    slot.applied = null
    slot.played = false
    slot.firstFrame = false
    // A new decoder reads its own renditions, on Auto.
    slot.levels = emptyList()
    slot.qualityChoice = -1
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
    release(slot)
    sync(slot)
  }

  /** How many decoders exist (lent or free): the pool's bound, for the bench. */
  fun decoders(): Int = lent.size + free.size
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
  val uri = android.net.Uri.parse(url)
  fun playlist(u: android.net.Uri): Boolean =
    u.path.orEmpty().trimEnd('/').lowercase().endsWith(".m3u8") || u.getQueryParameter("variant") == "hls_master"
  // Oxy's ladder (`?variant=hls_master`, no extension), a `.m3u8` path, or one proxied (`?url=`).
  val hls = playlist(uri) || uri.getQueryParameter("url")?.let { playlist(android.net.Uri.parse(it)) } == true
  val builder = MediaItem.Builder().setUri(url)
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

/** What a view last applied to its decoder: playing or not, muted, looping, the speed and the volume. */
internal data class VideoApplied(val play: Boolean, val muted: Boolean, val loops: Boolean, val rate: Float, val volume: Float)

/**
 * A video view's own state (main thread): its picture's surface, what it asks of the pool, the
 * decoder it holds, and the first frame.
 */
internal class VideoSlot(val player: VideoPlayer) {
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

  var firstFrame by mutableStateOf(false)
  /** What the controls draw: the buffered position (seconds), waiting for data, a failure, the picture's shape (0 before), the ends reached. */
  var buffered by mutableStateOf(0.0)
  var waiting by mutableStateOf(false)
  var failed by mutableStateOf(false)
  var ratio by mutableStateOf(0f)
  var ended by mutableStateOf(0)
  /** The renditions of the source (media3's video tracks) and the one chosen in the quality menu (-1: Auto, media3's adaptive choice). */
  var levels by mutableStateOf<List<VideoLevel>>(emptyList())
  var qualityChoice by mutableStateOf(-1)
  /** The caption chosen (-1: off) and the cue showing now, drawn over the picture. */
  var captionChoice by mutableStateOf(-1)
  var cue by mutableStateOf("")
  var size: VideoSize = VideoSize.UNKNOWN
  var fit: ContentFit = ContentFit.cover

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

  /** A binding's listener: it runs on the decoder's thread and is stale once unbound. */
  fun listenerFor(): Player.Listener = object : Player.Listener {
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
      VideoPool.main.post { if (listener === me) levels = found }
    }

    override fun onRenderedFirstFrame() {
      val me = this
      VideoPool.main.post { if (listener === me) firstFrame = true }
    }

    override fun onVideoSizeChanged(videoSize: VideoSize) {
      val me = this
      VideoPool.main.post {
        if (listener === me) {
          size = videoSize
          if (videoSize.width > 0 && videoSize.height > 0) ratio = videoSize.width * videoSize.pixelWidthHeightRatio / videoSize.height
          fitTexture()
        }
      }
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
@Composable
internal fun VideoPicture(slot: VideoSlot, modifier: Modifier = Modifier) {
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

/**
 * The box of a video with no height of its own (a column that scrolls, a height that is only a cap): the media's shape once
 * its size is known ([VideoSlot.ratio]). Under a ceiling (`.frame(maxHeight:)`) it takes the media's own width there, the ceiling
 * times its ratio and never wider than its parent, so a tall video is narrow rather than a full-width box with black bars (the DOM's).
 * One pass, nothing measured and handed back. A frame that fixes the height, or `.aspectRatio`, wins.
 */
private fun Modifier.videoShape(ratio: Float): Modifier = layout { measurable, c ->
  if (c.hasFixedHeight || !c.hasBoundedWidth || ratio <= 0f) {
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
@Composable
fun Video(
  player: VideoPlayer,
  poster: String? = null,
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
) {
  val context = LocalContext.current
  val slot = remember(player) { VideoSlot(player) }
  // `.fallback(url)`: the original file behind the playlist; a new one is tried afresh.
  if (player.fallback != fallback) {
    player.fallback = fallback
    player.failedOver = false
  }
  // `.captions([…])` and `.nowPlaying(…)`: given to the next source loaded.
  player.captions = captions.orEmpty()
  player.nowPlaying = nowPlaying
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
  val warm = LocalVideoWarm.current && inFront
  val muted = player.isMuted
  val loops = player.loops
  SideEffect {
    slot.context = context.applicationContext
    // A video paused in front keeps its decoder, and so its surface's paused frame (no poster over it, no source loaded again), until
    // another player that starts takes it or the view leaves the front.
    slot.hold = playing || warm || (inFront && slot.decoder != null)
    slot.play = playing
    slot.muted = muted
    slot.loops = loops
    VideoPool.sync(slot)
  }
  DisposableEffect(slot) {
    onDispose {
      slot.hold = false
      VideoPool.sync(slot)
    }
  }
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
  // Where it is in its screen's window, for a top toolbar over media (`TopToolbarTone.onImage`): it reads whether a video is under its row.
  val screen = LocalScreenScroll.current
  val placed = if (screen == null) Modifier else Modifier.onGloballyPositioned { c ->
    val top = c.positionInWindow().y
    val span = top to top + c.size.height
    if (screen.media[slot] != span) screen.media[slot] = span
  }
  if (screen != null) DisposableEffect(screen, slot) { onDispose { screen.media.remove(slot) } }
  // Clipped: a covering picture is scaled past the box (the TextureView's transform).
  Box(modifier.videoShape(slot.ratio).clipToBounds().then(placed)) {
    if (!fullscreen) VideoPicture(slot, Modifier.fillMaxSize()) else Box(Modifier.fillMaxSize().background(Color.Black))
    if (poster != null && !slot.firstFrame) {
      BloomImage(poster, slot.fit, Modifier.fillMaxSize(), benchMark = false)
    }
    // The caption showing, over the foot of the picture (above the controls' toolbar).
    if (slot.cue.isNotEmpty()) VideoCue(slot.cue, Modifier.align(androidx.compose.ui.Alignment.BottomCenter))
    if (drawn && !fullscreen) {
      VideoControlsLayer(
        player, slot, labels, fullscreen = false, onFullscreen = { fullscreen = it }, modifier = Modifier.fillMaxSize(),
        chapters = chapters, autoplayNext = autoplayNext, upNext = upNext, onAutoplayNext = onAutoplayNext,
      )
    } else if (!drawn && slot.failed) {
      VideoUnavailable(videoWords(labels), retry = null, modifier = Modifier.fillMaxSize())
    }
  }
  if (fullscreen) VideoFullScreen(player, slot, labels, chapters, autoplayNext, upNext, onAutoplayNext) { fullscreen = false }
}

/**
 * `Video(url:, poster:)` with `.muted()`, `.loops()` and `.autoplay()`: a player of its own;
 * autoplaying, it plays as it comes half on screen (in its window) and pauses as it leaves, as
 * a feed's video does. It acts on those changes only: a video another one took the decoder from
 * stays paused until it comes on screen again.
 */
@Composable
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
) {
  val player = remember(url) { VideoPlayer(url) }
  player.isMuted = muted
  player.loops = loops
  val view = LocalView.current
  // Whether it is on screen: the view's, so the next video swapped in for an autoplaying one plays at once if it is.
  val shown = remember { booleanArrayOf(false) }
  if (autoplay) androidx.compose.runtime.LaunchedEffect(player) { if (shown[0] && !player.held) player.play() }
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
        // The reader paused it with the controls: coming on screen again does not start it.
        if (onScreen) {
          if (!player.held) player.play()
        } else {
          player.pause()
        }
      }
    }
  }
  DisposableEffect(player) { onDispose { player.pause() } }
  // Covered by another screen or tab: paused (it plays again as it comes on screen).
  val inFront = LocalRouteInFront.current
  androidx.compose.runtime.LaunchedEffect(inFront) { if (!inFront) player.pause() }
  Video(player, poster, contentFit, videoGravity, controls, nativeControls, allowsPictureInPicture, labels, onTimeUpdate, onEnded, modifier.then(watch), chapters, autoplayNext, upNext, onAutoplayNext, fallback, captions, startAt, nowPlaying)
}
