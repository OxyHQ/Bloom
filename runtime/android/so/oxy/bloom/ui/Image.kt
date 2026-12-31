// The image pipeline of the kotlin-compose backend (ADR 0003): what BloomImage's Kotlin
// does over Fresco for React Native, here with no image library: HTTP into a disk cache,
// decoded off the main thread at the drawn size (`inSampleSize`, then scaled by the decoder to
// cover the view exactly), into a memory cache of decoded bitmaps: a fifth of the heap, as Coil's,
// which gives way when the system asks (`onTrimMemory`). A production backend would take Coil (or Bloom's own pipeline); the bench
// keeps the APK free of it to measure Compose itself.
package so.oxy.bloom.ui

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.LayoutAwareModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.asCoroutineDispatcher
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

object ImagePipeline {
  @Volatile private var drawn = false

  /** The first content picture drawn in the process (not an avatar): one `BLOOM_BENCH island-first-image` line (the bench's mark, as React Native's `feed-image`). */
  fun markFirstDraw() {
    if (drawn) return
    drawn = true
    Log.i("Bloom", "BLOOM_BENCH island-first-image")
  }

  // A fifth of the heap (Coil's default): a feed's pictures at a phone's width are 3-5 MB each decoded, so 24 MB held five and
  // a scroll back up decoded every one again from disk, its picture popping in late.
  private val maxBytes = (Runtime.getRuntime().maxMemory() / 5).coerceAtMost(192L * 1024 * 1024).toInt()
  private val memory = object : LruCache<String, ImageBitmap>(maxBytes) {
    override fun sizeOf(key: String, value: ImageBitmap): Int = value.width * value.height * 4
  }

  /** The cache gives way when the system asks: half when the app is hidden or memory runs low, all when it is in the background or memory is critical. */
  @Volatile private var trimming = false

  private fun watchMemory(context: Context) {
    if (trimming) return
    trimming = true
    context.applicationContext.registerComponentCallbacks(
      object : ComponentCallbacks2 {
        override fun onTrimMemory(level: Int) {
          @Suppress("DEPRECATION")
          when {
            level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND || level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> memory.evictAll()
            level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW -> memory.trimToSize(memory.maxSize() / 2)
          }
        }

        override fun onConfigurationChanged(newConfig: Configuration) {}

        @Deprecated("onTrimMemory covers it")
        override fun onLowMemory() = memory.evictAll()
      }
    )
  }
  private val inflight = HashMap<String, Deferred<Result<ImageBitmap>>>()

  /** Fetches and decodes, four at a time (Fresco's decode pool is per core; the bench's rows need fewer). */
  private val io = java.util.concurrent.Executors.newFixedThreadPool(4).asCoroutineDispatcher()
  private val scope = CoroutineScope(SupervisorJob() + io)

  /** A decoded size bucket: a size rounded up to 64 px, so close sizes share a decode. */
  private fun bucket(n: Int) = ((n + 63) / 64) * 64

  fun cached(url: String, w: Int, h: Int): ImageBitmap? = memory.get("$url@${bucket(w)}x${bucket(h)}")

  /**
   * The picture at `url` decoded for a `w`×`h` view. The work belongs to the pipeline, not to
   * the caller: a row scrolled away (its effect cancelled) leaves the decode to finish into
   * the cache, and a second caller of the same key awaits the same work.
   */
  suspend fun load(context: Context, url: String, w: Int, h: Int): ImageBitmap? = loadResult(context, url, w, h).getOrNull()

  /**
   * [load], with why it failed: the fetch's error (an HTTP status as Glide words it, "status
   * code: 404", so Bloom's `classifyImageFailure` reads it) or a picture that would not decode.
   */
  suspend fun loadResult(context: Context, url: String, w: Int, h: Int): Result<ImageBitmap> {
    // An address the pipeline cannot read (none, no scheme it knows) fails before any work, and quietly: it was a `MalformedURLException`
    // thrown and logged for every row that drew an account with no avatar.
    if (!readable(url)) return Result.failure(java.net.MalformedURLException("not an image address: \"$url\""))
    val key = "$url@${bucket(w)}x${bucket(h)}"
    memory.get(key)?.let { return Result.success(it) }
    val app = context.applicationContext
    watchMemory(app)
    val work = synchronized(inflight) {
      inflight.getOrPut(key) {
        scope.async {
          val result = runCatching { bytes(app, url) }
            .onFailure { Log.w("BloomImage", "$url: $it") }
            .mapCatching { decode(it, bucket(w), bucket(h)) ?: throw java.io.IOException("could not decode the image") }
          result.getOrNull()?.let { memory.put(key, it) }
          synchronized(inflight) { inflight.remove(key) }
          result
        }
      }
    }
    return work.await()
  }

  /** Whether [bytes] can read `url`: a `data:`, `asset:`, `file:` or `content:` address, or an `http(s)` one that parses. */
  internal fun readable(url: String): Boolean = when {
    url.startsWith("data:") || url.startsWith("asset:") || url.startsWith("file:") || url.startsWith("content:") -> true
    url.startsWith("http://") || url.startsWith("https://") -> runCatching { URL(url) }.isSuccess
    else -> false
  }

  private fun bytes(context: Context, url: String): ByteArray {
    if (url.startsWith("data:")) return android.util.Base64.decode(url.substringAfter(','), android.util.Base64.DEFAULT)
    // A packed image (`App(resources:)`): its file in the app's assets, read as it is.
    if (url.startsWith("asset:")) return context.assets.open(url.removePrefix("asset:")).use { it.readBytes() }
    // A file the app owns (a camera's photo in its cache) or one the platform names by a `content:` URL (a picked photo): read as it is, not fetched.
    if (url.startsWith("file:")) return File(java.net.URI(url)).readBytes()
    if (url.startsWith("content:")) {
      val opener = so.oxy.bloom.std.BloomFiles.contentOpener
      return (opener?.invoke(url) ?: context.contentResolver.openInputStream(android.net.Uri.parse(url)))?.use { it.readBytes() }
        ?: throw java.io.FileNotFoundException(url)
    }
    val name = MessageDigest.getInstance("SHA-1").digest(url.toByteArray()).joinToString("") { "%02x".format(it) }
    val dir = File(context.cacheDir, "bloom-images").apply { mkdirs() }
    val file = File(dir, name)
    if (file.exists()) return file.readBytes()
    var connection = open(URL(url))
    var hops = 0
    while (connection.responseCode in 300..399 && hops < 5) {
      val next = connection.getHeaderField("Location") ?: break
      connection.disconnect()
      connection = open(URL(URL(url), next))
      hops++
    }
    val status = connection.responseCode
    if (status >= 400) {
      connection.disconnect()
      // A size of an Oxy picture that does not load is the picture itself, kept under the original's own name (as the web's `rendition-fallback.ts`).
      originalOfRendition(url)?.let { return bytes(context, it) }
      throw java.io.IOException("Failed to obtain data, status code: $status")
    }
    val data = connection.inputStream.use { it.readBytes() }
    connection.disconnect()
    val tmp = File(dir, "$name.tmp")
    tmp.writeBytes(data)
    tmp.renameTo(file)
    return data
  }

  /** The original of an Oxy rendition address (`https://cloud.oxy.so/<id>?variant=w640`, `variant` and `revision` dropped), or null. */
  internal fun originalOfRendition(url: String): String? {
    val uri = runCatching { java.net.URI(url) }.getOrNull() ?: return null
    val host = uri.host ?: return null
    if (host != "oxy.so" && !host.endsWith(".oxy.so")) return null
    val query = uri.rawQuery ?: return null
    val params = query.split('&').filter { it.isNotEmpty() }
    if (params.none { it.substringBefore('=') == "variant" }) return null
    val kept = params.filter { it.substringBefore('=') !in setOf("variant", "revision") }
    return url.substringBefore('?') + (if (kept.isEmpty()) "" else "?" + kept.joinToString("&"))
  }

  private fun open(url: URL): HttpURLConnection =
    (url.openConnection() as HttpURLConnection).apply {
      connectTimeout = 10_000
      readTimeout = 10_000
      instanceFollowRedirects = true
    }

  /** `bitmap` turned upright by the EXIF orientation of `data` (a camera's photo is stored sideways and says so): as it is when it says nothing. */
  private fun upright(data: ByteArray, bitmap: Bitmap): Bitmap {
    val orientation = runCatching {
      android.media.ExifInterface(java.io.ByteArrayInputStream(data)).getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, android.media.ExifInterface.ORIENTATION_NORMAL)
    }.getOrDefault(android.media.ExifInterface.ORIENTATION_NORMAL)
    val turn = android.graphics.Matrix()
    when (orientation) {
      android.media.ExifInterface.ORIENTATION_ROTATE_90 -> turn.postRotate(90f)
      android.media.ExifInterface.ORIENTATION_ROTATE_180 -> turn.postRotate(180f)
      android.media.ExifInterface.ORIENTATION_ROTATE_270 -> turn.postRotate(270f)
      android.media.ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> turn.postScale(-1f, 1f)
      android.media.ExifInterface.ORIENTATION_FLIP_VERTICAL -> turn.postScale(1f, -1f)
      android.media.ExifInterface.ORIENTATION_TRANSPOSE -> { turn.postRotate(90f); turn.postScale(-1f, 1f) }
      android.media.ExifInterface.ORIENTATION_TRANSVERSE -> { turn.postRotate(270f); turn.postScale(-1f, 1f) }
      else -> return bitmap
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, turn, true)
  }

  /**
   * Decoded to cover `w`×`h` and no larger (never scaled up): `inSampleSize` takes it down by
   * halves, and the decoder's own scaling (`inDensity` → `inTargetDensity`) the rest of the way,
   * with no second bitmap. A picture at twice the view's size per side is a quarter of the bytes.
   */
  private fun decode(data: ByteArray, w: Int, h: Int): ImageBitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
    val sw = bounds.outWidth
    val sh = bounds.outHeight
    if (sw <= 0 || sh <= 0) return null
    val scale = maxOf(w.toDouble() / sw, h.toDouble() / sh).coerceAtMost(1.0)
    val tw = maxOf(1, Math.round(sw * scale).toInt())
    val th = maxOf(1, Math.round(sh * scale).toInt())
    var sample = 1
    while (sw / (sample * 2) >= tw && sh / (sample * 2) >= th) sample *= 2
    val options = BitmapFactory.Options().apply {
      inSampleSize = sample
      inPreferredConfig = Bitmap.Config.ARGB_8888
      val sampled = sw / sample
      if (sampled > tw) {
        inScaled = true
        inDensity = sampled
        inTargetDensity = tw
      }
    }
    val decoded = BitmapFactory.decodeByteArray(data, 0, data.size, options) ?: return null
    val bitmap = upright(data, decoded)
    bitmap.prepareToDraw()
    return bitmap.asImageBitmap()
  }
}

/**
 * Draws `url` at the view's size, `cover` or `contain`; a placeholder fill until it arrives (none with [placeholder] false: a video's
 * poster, over the video's own box), then none. `onError` hears a load that failed, with its message (BloomImage's `{ error }`).
 * A picture that does not load is Bloom's failed-media state, never a blank box: the placeholder fill with the picture glyph at its
 * centre in the muted ink, 40% of the box's shorter side up to 32 (the web's `media-failure.ts`). [failedState] false keeps the plain
 * fill (an avatar's disc has its own); a poster ([placeholder] false) shows nothing (its video says it is unavailable).
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomImage(
  url: String,
  contentFit: ContentFit,
  modifier: Modifier = Modifier,
  benchMark: Boolean = true,
  onError: ((String) -> Unit)? = null,
  placeholder: Boolean = true,
  failedState: Boolean = true,
  preview: ImageBitmap? = null,
) {
  val context = LocalContext.current
  val failed = androidx.compose.runtime.rememberUpdatedState(onError)
  var size by remember { mutableStateOf(IntSize.Zero) }
  var bitmap by remember(url) { mutableStateOf<ImageBitmap?>(null) }
  // The load of this address failed (a 404, a refused fetch, bytes that do not decode): Bloom's failed-media state.
  var broken by remember(url) { mutableStateOf(false) }
  // No address (an account with no avatar) is the placeholder alone, as the web's `<img src="">` is: nothing to load, nothing failed.
  val none = url.isBlank()
  if (size != IntSize.Zero && bitmap == null && !none) {
    ImagePipeline.cached(url, size.width, size.height)?.let { bitmap = it }
  }
  LaunchedEffect(url, size) {
    if (size != IntSize.Zero && bitmap == null && !none) {
      val result = ImagePipeline.loadResult(context, url, size.width, size.height)
      result.onSuccess { bitmap = it }.onFailure { e ->
        broken = true
        failed.value?.invoke(e.message ?: e.toString())
      }
    }
  }
  // A gallery may already have the decoded thumbnail. Keep it visible
  // while the pipeline independently requests the full-size image.
  val current = bitmap ?: preview
  // Under a view that presents the media viewer, the picture is one the viewer can fly from (`GallerySources`).
  val sources = LocalGallerySources.current
  Box(
    modifier
      .then(if (sources == null) Modifier else GallerySourceElement(sources, url, contentFit == ContentFit.contain, current))
      .onSizeChanged { size = it }
      // The placeholder only until the picture arrives: a picture with transparency (a sticker)
      // shows what is behind it, as React Native's image does.
      .then(if (current == null && placeholder) Modifier.background(Colors.mutedFill) else Modifier)
      // `cover` scales past the view's box: what falls outside is cut, as React Native's
      // image (overflow hidden) cuts it. A banner's cover drew over the summary below it.
      .clipToBounds()
      .drawWithCache {
        onDrawBehind {
          if (current != null) {
            if (benchMark) ImagePipeline.markFirstDraw()
            // The draw scope's size (floats), not the state above it.
            val box = this.size
            val sw = box.width / current.width
            val sh = box.height / current.height
            val s = if (contentFit == ContentFit.contain) minOf(sw, sh) else maxOf(sw, sh)
            val dw = (current.width * s).toInt()
            val dh = (current.height * s).toInt()
            val dx = ((box.width - dw) / 2).toInt()
            val dy = ((box.height - dh) / 2).toInt()
            drawImage(current, dstOffset = IntOffset(dx, dy), dstSize = IntSize(dw, dh))
          }
        }
      },
    contentAlignment = Alignment.Center,
  ) {
    if (current == null && broken && placeholder && failedState) {
      val side = with(LocalDensity.current) { (minOf(size.width, size.height) * 0.4f).toDp() }
      Icon(Icons.image, size = minOf(32.dp, side), foreground = Colors.muted)
    }
  }
}

// ---- The pictures the media viewer flies from ---------------------------------------------------------------------------

/**
 * The pictures under a view that presents the media viewer (`.fullScreenCover($open, Gallery(items))`): every [BloomImage] in it
 * records where it was placed, by its address, so the viewer can grow out of the one that shows its page and shrink back into
 * it (`GalleryCover`), and hides the one it stands in for ([hidden]) so the picture is on screen once. A record is only a
 * reference to the picture's place: nothing is measured until a flight asks.
 */
class GallerySources {
  internal val pictures = mutableListOf<GallerySourceNode>()

  /** The picture the viewer stands in for, not drawn while it does. */
  var hidden: GallerySourceNode? = null
    set(value) {
      if (field === value) return
      val was = field
      field = value
      was?.redraw()
      value?.redraw()
    }

  /** The last placed picture of [url] (a thumbnail's address) that is on screen, with its box on the screen; none if none is. */
  fun find(url: String?, screen: androidx.compose.ui.geometry.Size): Pair<GallerySourceNode, GalleryFlightSource>? {
    if (url.isNullOrEmpty()) return null
    for (picture in pictures.asReversed()) {
      if (picture.url != url) continue
      val box = picture.screenBox() ?: continue
      if (box.width <= 0f || box.height <= 0f) continue
      if (box.x >= screen.width || box.y >= screen.height || box.x + box.width <= 0f || box.y + box.height <= 0f) continue
      return picture to box
    }
    return null
  }
}

/** The pictures of the view a media viewer is presented from: none outside one. */
val LocalGallerySources = staticCompositionLocalOf<GallerySources?> { null }

/** The pictures under one view that presents the media viewer, kept for the life of that view. */
@Composable @androidx.compose.ui.UiComposable
fun rememberGallerySources(): GallerySources = remember { GallerySources() }

/** [content] is the view a media viewer is presented from: its pictures are the ones the viewer flies from. */
@Composable @androidx.compose.ui.UiComposable
fun GallerySourceScope(sources: GallerySources, content: @Composable () -> Unit) {
  CompositionLocalProvider(LocalGallerySources provides sources, content = content)
}

internal data class GallerySourceElement(
  val sources: GallerySources,
  val url: String,
  val contain: Boolean,
  val image: ImageBitmap?,
) : ModifierNodeElement<GallerySourceNode>() {
  override fun create() = GallerySourceNode(sources, url, contain, image)

  override fun update(node: GallerySourceNode) {
    // The flight stands in for a particular photo, not a reusable list cell.
    if (node.sources.hidden === node && (node.sources !== sources || node.url != url)) node.sources.hidden = null
    if (node.sources !== sources) {
      node.sources.pictures.remove(node)
      node.sources = sources
      if (node.isAttached) sources.pictures.add(node)
    }
    node.url = url
    node.contain = contain
    node.image = image
  }
}

/** One picture's record: its place (kept as it is placed, read only by a flight) and whether the viewer stands in for it. */
class GallerySourceNode(
  var sources: GallerySources,
  var url: String,
  var contain: Boolean,
  internal var image: ImageBitmap? = null,
) : Modifier.Node(), LayoutAwareModifierNode, DrawModifierNode {
  private var coordinates: LayoutCoordinates? = null

  override fun onAttach() {
    sources.pictures.add(this)
  }

  override fun onDetach() {
    sources.pictures.remove(this)
    if (sources.hidden === this) sources.hidden = null
    coordinates = null
  }

  override fun onPlaced(coordinates: LayoutCoordinates) {
    this.coordinates = coordinates
  }

  /** The picture's box on the screen, in px, now. */
  fun screenBox(): GalleryFlightSource? {
    val c = coordinates?.takeIf { it.isAttached } ?: return null
    val at = c.localToScreen(Offset.Zero)
    return GalleryFlightSource(at.x, at.y, c.size.width.toFloat(), c.size.height.toFloat(), contain)
  }

  internal fun redraw() {
    if (isAttached) invalidateDraw()
  }

  override fun ContentDrawScope.draw() {
    if (sources.hidden !== this@GallerySourceNode) drawContent()
  }
}
