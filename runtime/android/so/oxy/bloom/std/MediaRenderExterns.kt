// `stdlib/Bloom/MediaRender.bloom`'s externs for the kotlin-compose backend.
//
// `SnapshotView` records its content's drawing in a Compose `GraphicsLayer` each time it draws; `ViewSnapshot.image` replays that
// display list into a layer of the size asked for, scaled, and reads it back (`GraphicsLayer.toImageBitmap`), so words and paths are
// drawn sharp at the story's size. `Filtered` draws its content into a layer whose paint carries the colour matrix.
// `MediaRender.compose` draws a picture with `Canvas` (the ground's gradient, the picture through a `Matrix` and the colour matrix,
// the overlay) into a JPEG, and a video through Media3's Transformer with one GL pass (`StoryFrameEffect`) doing the same per frame,
// on the hardware encoder, its sound kept. `boomerang` decodes the clip's first frames (`MediaMetadataRetriever`) and encodes them
// forwards and backwards with `MediaCodec`; `join` is a Transformer sequence, each clip cut and sped; `transcode` is a Transformer
// export of the video alone, sized down by a `Presentation` and at the bitrate asked. Files go to `cacheDir/bloom-render`.
@file:androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)

package so.oxy.bloom.std

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorMatrixColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.opengl.GLES20
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.GraphicsContext
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalGraphicsContext
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.exifinterface.media.ExifInterface
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import androidx.media3.effect.Presentation
import androidx.media3.effect.SpeedChangeEffect
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.ByteArrayOutputStream
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

// MARK: Files

private fun renderFile(prefix: String, extension: String): File {
  val directory = File(BloomPlatform.context.cacheDir, "bloom-render").apply { mkdirs() }
  val stamp = SimpleDateFormat("yyyyMMdd_HHmmss_SSS", Locale.US).format(Date())
  return File(directory, "${prefix}_$stamp.$extension")
}

private fun described(file: File, mime: String, seconds: Double = 0.0): List<String> =
  listOf(Uri.fromFile(file).toString(), file.name, file.length().toString(), mime, seconds.toString())

/** A file's length in seconds, as its container says. */
private fun secondsOf(file: File): Double = runCatching {
  MediaMetadataRetriever().run {
    try {
      setDataSource(file.path)
      (extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0) / 1000.0
    } finally {
      release()
    }
  }
}.getOrDefault(0.0)

private fun retriever(url: String): MediaMetadataRetriever {
  val r = MediaMetadataRetriever()
  val uri = Uri.parse(url)
  if (uri.scheme == "file") r.setDataSource(uri.path) else r.setDataSource(BloomPlatform.context, uri)
  return r
}

private fun readBytes(url: String): ByteArray {
  val uri = Uri.parse(url)
  if (uri.scheme == "file") return File(uri.path!!).readBytes()
  return BloomPlatform.context.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: throw java.io.FileNotFoundException(url)
}

/** The picture at `url` decoded upright (its EXIF), its longer side brought near `maxSide`. */
private fun uprightPicture(url: String, maxSide: Int): Bitmap {
  val bytes = readBytes(url)
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
  var sample = 1
  while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
  val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
    ?: throw IllegalArgumentException("the picture could not be read")
  val exif = runCatching { ExifInterface(bytes.inputStream()) }.getOrNull() ?: return decoded
  val turn = exif.rotationDegrees
  if (turn == 0 && !exif.isFlipped) return decoded
  val matrix = Matrix().apply {
    if (exif.isFlipped) postScale(-1f, 1f)
    postRotate(turn.toFloat())
  }
  return Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
}

private fun hex(color: Int): String = String.format(Locale.US, "#%06x", color and 0xFFFFFF)

/** The average colour of `rows` of `bitmap`. */
private fun averageOf(bitmap: Bitmap, from: Int, to: Int): Int {
  var r = 0L
  var g = 0L
  var b = 0L
  var n = 0L
  val row = IntArray(bitmap.width)
  for (y in from until to) {
    bitmap.getPixels(row, 0, bitmap.width, 0, y, bitmap.width, 1)
    for (p in row) {
      r += (p shr 16) and 0xFF
      g += (p shr 8) and 0xFF
      b += p and 0xFF
      n++
    }
  }
  if (n == 0L) return 0
  return ((r / n).toInt() shl 16) or ((g / n).toInt() shl 8) or (b / n).toInt()
}

private fun parseColour(text: String): Int = runCatching { android.graphics.Color.parseColor(text) }.getOrDefault(android.graphics.Color.BLACK)

// MARK: Snapshot

/** What the runtime keeps of one `SnapshotView`: its recorded layer and the context that makes layers. */
internal class SnapshotRig {
  @Volatile var layer: GraphicsLayer? = null
  @Volatile var graphics: GraphicsContext? = null
  @Volatile var density: Density? = null
  @Volatile var size: IntSize = IntSize.Zero
}

internal fun snapshotSession(): Any = SnapshotRig()

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun snapshotSurface(session: Any?, content: @Composable () -> Unit) {
  val rig = session as SnapshotRig
  val layer = rememberGraphicsLayer()
  val graphics = LocalGraphicsContext.current
  val density = LocalDensity.current
  DisposableEffect(layer, graphics) {
    rig.layer = layer
    rig.graphics = graphics
    onDispose { if (rig.layer === layer) rig.layer = null }
  }
  rig.density = density
  Box(
    Modifier.drawWithContent {
      layer.record { this@drawWithContent.drawContent() }
      rig.size = IntSize(size.width.roundToInt(), size.height.roundToInt())
      drawLayer(layer)
    },
  ) { content() }
}

/** The recorded drawing replayed at `width` × `height` pixels, written as a PNG. */
internal suspend fun snapshotCapture(session: Any?, width: Double, height: Double): List<String> {
  val rig = session as SnapshotRig
  val layer = rig.layer ?: return emptyList()
  val graphics = rig.graphics ?: return emptyList()
  val drawn = rig.size
  if (drawn.width <= 0 || drawn.height <= 0) return emptyList()
  val out = IntSize(width.roundToInt().coerceAtLeast(1), height.roundToInt().coerceAtLeast(1))
  val bitmap = withContext(Dispatchers.Main) {
    val scaled = graphics.createGraphicsLayer()
    try {
      scaled.record(rig.density ?: Density(1f), LayoutDirection.Ltr, out) {
        scale(out.width.toFloat() / drawn.width, out.height.toFloat() / drawn.height, pivot = Offset.Zero) { drawLayer(layer) }
      }
      scaled.toImageBitmap().asAndroidBitmap()
    } finally {
      graphics.releaseGraphicsLayer(scaled)
    }
  }
  return withContext(Dispatchers.IO) {
    val file = renderFile("LAYER", "png")
    val plain = if (bitmap.config == Bitmap.Config.HARDWARE) bitmap.copy(Bitmap.Config.ARGB_8888, false) else bitmap
    file.outputStream().use { plain.compress(Bitmap.CompressFormat.PNG, 100, it) }
    described(file, "image/png")
  }
}

// MARK: Off screen

/** One view `ViewSnapshot.render` draws off screen: its content, its frame in pixels, what it recorded and when it last drew. */
internal class OffscreenRender(val content: @Composable () -> Unit, val width: Int, val height: Int) {
  val rig = SnapshotRig()
  @Volatile var drawnAt = 0L
}

/** The views being drawn off screen, which the root's `BloomSnapshotHost` composes. */
private val offscreenRenders = kotlinx.coroutines.flow.MutableStateFlow<List<OffscreenRender>>(emptyList())

/** Whether a root composes `BloomSnapshotHost` (the app's entry does): without one nothing is drawn off screen. */
@Volatile private var snapshotHosted = false

/** How long a view drawn off screen draws nothing new before it is captured, and the longest it is waited for. */
private const val OFFSCREEN_QUIET_MS = 100L
private const val OFFSCREEN_LIMIT_MS = 2000L

/**
 * The root's host of the views `ViewSnapshot.render` draws off screen: each composed in the app's theme, laid out in its frame at
 * one pixel a dp, and recorded into a layer that is never drawn on screen. It takes no room: its layout is 0 × 0.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomSnapshotHost() {
  DisposableEffect(Unit) {
    snapshotHosted = true
    onDispose { snapshotHosted = false }
  }
  val renders by offscreenRenders.collectAsState()
  for (render in renders) key(render) { OffscreenSurface(render) }
}

@Composable @androidx.compose.ui.UiComposable
private fun OffscreenSurface(render: OffscreenRender) {
  val rig = render.rig
  val layer = rememberGraphicsLayer()
  val graphics = LocalGraphicsContext.current
  val unit = Density(1f, LocalDensity.current.fontScale)
  DisposableEffect(layer, graphics) {
    rig.layer = layer
    rig.graphics = graphics
    onDispose { if (rig.layer === layer) rig.layer = null }
  }
  rig.density = unit
  CompositionLocalProvider(LocalDensity provides unit) {
    Box(
      Modifier
        // Laid out in its frame, and no room taken where the host stands.
        .layout { measurable, _ ->
          val placeable = measurable.measure(Constraints.fixed(render.width, render.height))
          layout(0, 0) { placeable.place(0, 0) }
        }
        // Recorded, never drawn: the layer is only replayed by the capture.
        .drawWithContent {
          layer.record { this@drawWithContent.drawContent() }
          rig.size = IntSize(size.width.roundToInt(), size.height.roundToInt())
          render.drawnAt = android.os.SystemClock.uptimeMillis()
        },
      contentAlignment = Alignment.Center,
    ) { render.content() }
  }
}

/** `content` drawn off screen in a frame of `width` × `height` dp at one pixel a dp, once it has drawn nothing new for a moment, as a PNG. */
internal suspend fun snapshotRender(content: @Composable () -> Unit, width: Double, height: Double): List<String> {
  if (!snapshotHosted) return emptyList()
  val render = OffscreenRender(content, width.roundToInt().coerceAtLeast(1), height.roundToInt().coerceAtLeast(1))
  offscreenRenders.update { it + render }
  try {
    val started = android.os.SystemClock.uptimeMillis()
    while (true) {
      kotlinx.coroutines.delay(16)
      val now = android.os.SystemClock.uptimeMillis()
      val drawn = render.drawnAt
      if (drawn > 0 && now - drawn >= OFFSCREEN_QUIET_MS) break
      if (now - started >= OFFSCREEN_LIMIT_MS) break
    }
    if (render.drawnAt == 0L) return emptyList()
    return snapshotCapture(render.rig, width, height)
  } finally {
    offscreenRenders.update { list -> list.filter { it !== render } }
  }
}

// MARK: Filter

/** The matrix with its offsets (0 to 1) as Android's `ColorMatrix` reads them (0 to 255). */
private fun androidMatrix(matrix: List<Double>): FloatArray =
  FloatArray(20) { i -> (if (i % 5 == 4) matrix[i] * 255.0 else matrix[i]).toFloat() }

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun filteredSurface(matrix: List<Double>, content: @Composable () -> Unit) {
  val identity = matrix.size != 20 || (0 until matrix.size).all { i -> matrix[i] == (if (i == 0 || i == 6 || i == 12 || i == 18) 1.0 else 0.0) }
  if (identity) {
    Box { content() }
    return
  }
  // The content drawn into a layer whose paint carries the colour matrix: the GPU composites the layer through it (a video's
  // TextureView too).
  val layer = rememberGraphicsLayer()
  val filter = remember(matrix) { androidx.compose.ui.graphics.ColorFilter.colorMatrix(androidx.compose.ui.graphics.ColorMatrix(androidMatrix(matrix))) }
  Box(
    Modifier.drawWithContent {
      layer.colorFilter = filter
      layer.record { this@drawWithContent.drawContent() }
      drawLayer(layer)
    },
  ) { content() }
}

// MARK: Placed

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun placedSurface(placement: List<Double>, content: @Composable () -> Unit) {
  val x = placement.getOrElse(0) { 0.5 }
  val y = placement.getOrElse(1) { 0.5 }
  val scale = placement.getOrElse(2) { 1.0 }.toFloat()
  val turn = placement.getOrElse(3) { 0.0 }.toFloat()
  Box(
    Modifier.graphicsLayer {
      // About the middle (the layer's default origin): sized and turned, then its middle moved.
      translationX = ((x - 0.5) * size.width).toFloat()
      translationY = ((y - 0.5) * size.height).toFloat()
      scaleX = scale
      scaleY = scale
      rotationZ = turn
    },
  ) { content() }
}

// MARK: Probe

internal suspend fun mediaProbe(url: String, video: Boolean): List<String> = withContext(Dispatchers.IO) {
  val small: Bitmap
  val width: Int
  val height: Int
  if (video) {
    val r = retriever(url)
    try {
      val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      val turn = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val quarter = turn % 180 != 0
      width = if (quarter) h else w
      height = if (quarter) w else h
      val frame = r.getFrameAtTime(0) ?: return@withContext emptyList()
      // Small: its colours are averages, its still a thumbnail.
      val across = min(320, frame.width)
      small = if (across == frame.width) frame else Bitmap.createScaledBitmap(frame, across, max(1, frame.height * across / frame.width), true)
    } finally {
      r.release()
    }
  } else {
    small = uprightPicture(url, 320)
    val bytes = readBytes(url)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    val quarter = runCatching { ExifInterface(bytes.inputStream()).rotationDegrees % 180 != 0 }.getOrDefault(false)
    width = if (quarter) bounds.outHeight else bounds.outWidth
    height = if (quarter) bounds.outWidth else bounds.outHeight
  }
  val band = max(1, small.height / 4)
  // A still of it, 320 across at most: a strip of clips' thumbnails.
  val across = min(320, small.width)
  val still = if (across == small.width) small else Bitmap.createScaledBitmap(small, across, max(1, small.height * across / small.width), true)
  val thumbnail = renderFile("THUMB", "jpg")
  thumbnail.outputStream().use { still.compress(Bitmap.CompressFormat.JPEG, 85, it) }
  listOf(
    width.toString(),
    height.toString(),
    hex(averageOf(small, 0, band)),
    hex(averageOf(small, small.height - band, small.height)),
    Uri.fromFile(thumbnail).toString(),
  )
}

// MARK: Compose

/** Where the media stands in the output frame: its frame (width, height) and placement, as `MediaRender.compose` sends them. */
private class Placement(frame: List<Double>) {
  val width = frame[0].roundToInt().coerceAtLeast(2) and 1.inv()
  val height = frame[1].roundToInt().coerceAtLeast(2) and 1.inv()
  val x = frame[2]
  val y = frame[3]
  val scale = frame[4]
  val rotation = frame[5]
  val fill = frame[6] > 0.5

  /** The media's size at scale 1, fitted inside or covering the frame. */
  fun base(mediaWidth: Int, mediaHeight: Int): Double {
    val sx = width.toDouble() / mediaWidth
    val sy = height.toDouble() / mediaHeight
    return if (fill) max(sx, sy) else min(sx, sy)
  }

  /** The matrix that takes the media's pixels to the frame's. */
  fun matrix(mediaWidth: Int, mediaHeight: Int): Matrix = Matrix().apply {
    val s = (base(mediaWidth, mediaHeight) * scale).toFloat()
    postTranslate(-mediaWidth / 2f, -mediaHeight / 2f)
    postScale(s, s)
    postRotate(rotation.toFloat())
    postTranslate((x * width).toFloat(), (y * height).toFloat())
  }
}

private fun groundShader(ground: List<String>, height: Int): Shader {
  val top = parseColour(ground.firstOrNull() ?: "#000000")
  val bottom = parseColour(ground.getOrNull(1) ?: ground.firstOrNull() ?: "#000000")
  return LinearGradient(0f, 0f, 0f, height.toFloat(), top, bottom, Shader.TileMode.CLAMP)
}

/** The overlay's PNG, scaled to the frame; none without one. */
private fun overlayBitmap(overlay: String, width: Int, height: Int): Bitmap? {
  if (overlay.isEmpty()) return null
  val bytes = readBytes(overlay)
  val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
  if (decoded.width == width && decoded.height == height) return decoded
  return Bitmap.createScaledBitmap(decoded, width, height, true)
}

internal suspend fun mediaCompose(
  url: String,
  video: Boolean,
  frame: List<Double>,
  ground: List<String>,
  filter: List<Double>,
  overlay: String,
  onProgress: (Double) -> Unit,
): List<String> {
  val place = Placement(frame)
  return if (video) composeVideo(url, place, ground, filter, overlay, onProgress) else composePicture(url, place, ground, filter, overlay)
}

private suspend fun composePicture(url: String, place: Placement, ground: List<String>, filter: List<Double>, overlay: String): List<String> =
  withContext(Dispatchers.IO) {
    val out = Bitmap.createBitmap(place.width, place.height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    canvas.drawRect(0f, 0f, place.width.toFloat(), place.height.toFloat(), Paint().apply { shader = groundShader(ground, place.height) })
    if (url.isNotEmpty()) {
      // Decoded at up to twice the frame's longer side: sharp when sized up a little.
      val picture = uprightPicture(url, max(place.width, place.height) * 2)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
      if (filter.size == 20) paint.colorFilter = ColorMatrixColorFilter(androidMatrix(filter))
      canvas.drawBitmap(picture, place.matrix(picture.width, picture.height), paint)
    }
    overlayBitmap(overlay, place.width, place.height)?.let { canvas.drawBitmap(it, 0f, 0f, Paint(Paint.FILTER_BITMAP_FLAG)) }
    val file = renderFile("STORY", "jpg")
    file.outputStream().use { out.compress(Bitmap.CompressFormat.JPEG, 92, it) }
    described(file, "image/jpeg")
  }

/**
 * One GL pass making a story's frame of a video: the ground's gradient, the video placed by [place] (its inverse mapping read per
 * pixel) through the colour matrix, and the overlay over it.
 */
private class StoryFrameEffect(
  val place: Placement,
  val top: FloatArray,
  val bottom: FloatArray,
  val filter: FloatArray,
  val offset: FloatArray,
  val overlay: Bitmap?,
) : GlEffect {
  override fun toGlShaderProgram(context: android.content.Context, useHdr: Boolean): GlShaderProgram = StoryFrameProgram(this)
}

private const val FRAME_VERTEX = """
attribute vec4 aFramePosition;
varying vec2 vUv;
void main() {
  gl_Position = aFramePosition;
  vUv = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
}
"""

private const val FRAME_FRAGMENT = """
precision highp float;
uniform sampler2D uTexSampler;
uniform sampler2D uOverlay;
uniform float uHasOverlay;
uniform vec2 uFrame;
uniform vec2 uMedia;
uniform vec2 uCentre;
uniform vec2 uCosSin;
uniform float uScale;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform mat4 uFilter;
uniform vec4 uOffset;
varying vec2 vUv;
void main() {
  // The output's pixel, from the top leading corner.
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uFrame;
  vec3 colour = mix(uTop, uBottom, 1.0 - vUv.y);
  // Back through the placement: unmoved, unturned, unscaled, into the media's own pixels.
  vec2 d = p - uCentre;
  vec2 q = vec2(uCosSin.x * d.x + uCosSin.y * d.y, -uCosSin.y * d.x + uCosSin.x * d.y) / uScale + uMedia * 0.5;
  if (q.x >= 0.0 && q.y >= 0.0 && q.x <= uMedia.x && q.y <= uMedia.y) {
    vec4 media = texture2D(uTexSampler, vec2(q.x / uMedia.x, 1.0 - q.y / uMedia.y));
    vec4 filtered = clamp(uFilter * media + uOffset, 0.0, 1.0);
    colour = mix(colour, filtered.rgb, filtered.a);
  }
  if (uHasOverlay > 0.5) {
    vec4 over = texture2D(uOverlay, vec2(vUv.x, 1.0 - vUv.y));
    // A bitmap's texture is premultiplied: its colour already carries its alpha.
    colour = colour * (1.0 - over.a) + over.rgb;
  }
  gl_FragColor = vec4(colour, 1.0);
}
"""

private class StoryFrameProgram(val effect: StoryFrameEffect) : BaseGlShaderProgram(false, 1) {
  private val program = GlProgram(FRAME_VERTEX, FRAME_FRAGMENT)
  private var overlayTexture = -1
  private var mediaWidth = 1
  private var mediaHeight = 1

  init {
    program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE)
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size {
    mediaWidth = inputWidth
    mediaHeight = inputHeight
    return Size(effect.place.width, effect.place.height)
  }

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    val place = effect.place
    if (overlayTexture < 0 && effect.overlay != null) overlayTexture = GlUtil.createTexture(effect.overlay)
    val scale = place.base(mediaWidth, mediaHeight) * place.scale
    val turn = Math.toRadians(place.rotation)
    program.use()
    program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
    if (overlayTexture >= 0) program.setSamplerTexIdUniform("uOverlay", overlayTexture, 1)
    else program.setSamplerTexIdUniform("uOverlay", inputTexId, 1)
    program.setFloatUniform("uHasOverlay", if (overlayTexture >= 0) 1f else 0f)
    program.setFloatsUniform("uFrame", floatArrayOf(place.width.toFloat(), place.height.toFloat()))
    program.setFloatsUniform("uMedia", floatArrayOf(mediaWidth.toFloat(), mediaHeight.toFloat()))
    program.setFloatsUniform("uCentre", floatArrayOf((place.x * place.width).toFloat(), (place.y * place.height).toFloat()))
    program.setFloatsUniform("uCosSin", floatArrayOf(cos(turn).toFloat(), sin(turn).toFloat()))
    program.setFloatUniform("uScale", scale.toFloat())
    program.setFloatsUniform("uTop", effect.top)
    program.setFloatsUniform("uBottom", effect.bottom)
    program.setFloatsUniform("uFilter", effect.filter)
    program.setFloatsUniform("uOffset", effect.offset)
    program.bindAttributesAndUniforms()
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    GlUtil.checkGlError()
  }

  override fun release() {
    super.release()
    if (overlayTexture >= 0) GlUtil.deleteTexture(overlayTexture)
    program.delete()
  }
}

private fun rgb(text: String): FloatArray {
  val c = parseColour(text)
  return floatArrayOf(((c shr 16) and 0xFF) / 255f, ((c shr 8) and 0xFF) / 255f, (c and 0xFF) / 255f)
}

/** The 4×5 matrix as GLSL's column-major `mat4` and its offsets. */
private fun glMatrix(filter: List<Double>): Pair<FloatArray, FloatArray> {
  val m = if (filter.size == 20) filter else listOf(1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0)
  val columns = FloatArray(16)
  for (row in 0 until 4) for (column in 0 until 4) columns[column * 4 + row] = m[row * 5 + column].toFloat()
  return columns to FloatArray(4) { m[it * 5 + 4].toFloat() }
}

/** A bitrate that keeps a story's quality: about 0.17 bit a pixel at 30 frames a second, at least 6 Mbps. */
private fun storyBitrate(width: Int, height: Int): Int = max(6_000_000, (width.toLong() * height * 30 * 0.17).toInt())

/** A Transformer of H.264 at `bitrate` bits a second. */
private fun h264Transformer(bitrate: Int, listener: Transformer.Listener): Transformer {
  val context = BloomPlatform.context
  return Transformer.Builder(context)
    .setVideoMimeType(MimeTypes.VIDEO_H264)
    .setEncoderFactory(
      DefaultEncoderFactory.Builder(context)
        .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(bitrate).build())
        .build(),
    )
    .addListener(listener)
    .build()
}

/** Runs `start` on the main thread and waits for the export at `bitrate`, telling its progress. */
private suspend fun export(bitrate: Int, onProgress: (Double) -> Unit, start: (Transformer) -> Unit) {
  val main = Handler(Looper.getMainLooper())
  suspendCancellableCoroutine<Unit> { done ->
    main.post {
      var finished = false
      val transformer = h264Transformer(bitrate, object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          finished = true
          if (done.isActive) done.resume(Unit)
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          finished = true
          if (done.isActive) done.resumeWithException(exportException)
        }
      })
      val holder = ProgressHolder()
      val poll = object : Runnable {
        override fun run() {
          if (finished) return
          if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) onProgress(holder.progress / 100.0)
          main.postDelayed(this, 200)
        }
      }
      try {
        start(transformer)
        main.postDelayed(poll, 200)
      } catch (e: Exception) {
        if (done.isActive) done.resumeWithException(e)
      }
      done.invokeOnCancellation { main.post { transformer.cancel() } }
    }
  }
}

private suspend fun composeVideo(
  url: String,
  place: Placement,
  ground: List<String>,
  filter: List<Double>,
  overlay: String,
  onProgress: (Double) -> Unit,
): List<String> {
  val over = withContext(Dispatchers.IO) { overlayBitmap(overlay, place.width, place.height) }
  val (matrix, offset) = glMatrix(filter)
  val effect = StoryFrameEffect(
    place,
    rgb(ground.firstOrNull() ?: "#000000"),
    rgb(ground.getOrNull(1) ?: ground.firstOrNull() ?: "#000000"),
    matrix,
    offset,
    over,
  )
  val file = renderFile("STORY", "mp4")
  val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.parse(url)))
    .setEffects(Effects(emptyList<AudioProcessor>(), listOf<Effect>(effect)))
    .build()
  export(storyBitrate(place.width, place.height), onProgress) { it.start(item, file.path) }
  onProgress(1.0)
  return withContext(Dispatchers.IO) { described(file, "video/mp4", secondsOf(file)) }
}

// MARK: Join

internal suspend fun mediaJoin(
  urls: List<String>,
  starts: List<Double>,
  ends: List<Double>,
  speeds: List<Double>,
  music: List<String>,
  musicSpan: List<Double>,
  onProgress: (Double) -> Unit,
): List<String> {
  if (urls.isEmpty()) return emptyList()
  val song = music.firstOrNull()?.takeIf { it.isNotEmpty() }
  // The clips' frame: the first clip's, upright, at most 1080 across (a phone's camera records the same size each time).
  val (width, height) = withContext(Dispatchers.IO) {
    val r = retriever(urls[0])
    try {
      val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 1080
      val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 1920
      val turn = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      if (turn % 180 != 0) h to w else w to h
    } finally {
      r.release()
    }
  }
  val across = min(1080, width) and 1.inv()
  val down = (across.toLong() * height / max(1, width)).toInt() and 1.inv()
  val items = (0 until urls.size).map { i ->
    val clipping = MediaItem.ClippingConfiguration.Builder()
      .setStartPositionMs((starts.getOrElse(i) { 0.0 } * 1000).toLong())
      .apply { val end = ends.getOrElse(i) { 0.0 }; if (end > 0.0) setEndPositionMs((end * 1000).toLong()) }
      .build()
    val media = MediaItem.Builder().setUri(Uri.parse(urls[i])).setClippingConfiguration(clipping).build()
    val speed = speeds.getOrElse(i) { 1.0 }.toFloat()
    val video = mutableListOf<Effect>(Presentation.createForWidthAndHeight(across, down, Presentation.LAYOUT_SCALE_TO_FIT))
    val audio = mutableListOf<AudioProcessor>()
    if (abs(speed - 1f) > 0.01f) {
      video.add(0, SpeedChangeEffect(speed))
      audio.add(SonicAudioProcessor().apply { setSpeed(speed) })
    }
    // With a song, the clips' own sound gives way to it.
    EditedMediaItem.Builder(media).setEffects(Effects(if (song != null) emptyList() else audio, video)).setRemoveAudio(song != null).build()
  }
  val sequences = mutableListOf(EditedMediaItemSequence.Builder(items).build())
  if (song != null) {
    val start = musicSpan.getOrElse(0) { 0.0 }
    val length = musicSpan.getOrElse(1) { 0.0 }
    val clipping = MediaItem.ClippingConfiguration.Builder()
      .setStartPositionMs((start * 1000).toLong())
      .apply { if (length > 0.0) setEndPositionMs(((start + length) * 1000).toLong()) }
      .build()
    val songItem = MediaItem.Builder().setUri(Uri.parse(song)).setClippingConfiguration(clipping).build()
    sequences.add(EditedMediaItemSequence.Builder(listOf(EditedMediaItem.Builder(songItem).setRemoveVideo(true).build())).build())
  }
  val composition = Composition.Builder(sequences).build()
  val file = renderFile("CLIP", "mp4")
  export(storyBitrate(across, down), onProgress) { it.start(composition, file.path) }
  onProgress(1.0)
  return withContext(Dispatchers.IO) { described(file, "video/mp4", secondsOf(file)) }
}

// MARK: Transcode

/**
 * The size a video of `width` × `height` (upright) is encoded again at: its short side brought down to `maxShortSide` (never up), its
 * aspect kept, each side even and at least 2. The web's `transcodeSize` is the same.
 */
internal fun transcodeSize(width: Int, height: Int, maxShortSide: Int): Pair<Int, Int> {
  val short = min(width, height)
  val scale = if (maxShortSide > 0 && short > maxShortSide) maxShortSide.toDouble() / short else 1.0
  fun even(side: Int): Int = max(2, (side * scale).roundToInt() and 1.inv())
  return even(width) to even(height)
}

/** The video at `url` encoded again: H.264 at `bitrate`, its short side at most `maxShortSide`, its sound kept (AAC). */
internal suspend fun mediaTranscode(url: String, maxShortSide: Double, bitrate: Double, onProgress: (Double) -> Unit): List<String> {
  // Its size upright: the frames the effects see are turned upright first, as `join` reads them.
  val upright = withContext(Dispatchers.IO) {
    runCatching {
      val r = retriever(url)
      try {
        val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val turn = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        if (turn % 180 != 0) h to w else w to h
      } finally {
        r.release()
      }
    }.getOrNull()
  } ?: return emptyList()
  val (width, height) = upright
  if (width <= 0 || height <= 0) return emptyList()
  val (across, down) = transcodeSize(width, height, maxShortSide.roundToInt())
  // Sized only when it shrinks (each side even); an even source of the size asked keeps its own frames.
  val effects = if (across == width && down == height) emptyList<Effect>()
  else listOf<Effect>(Presentation.createForWidthAndHeight(across, down, Presentation.LAYOUT_STRETCH_TO_FIT))
  val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.parse(url)))
    .setEffects(Effects(emptyList<AudioProcessor>(), effects))
    .build()
  val file = renderFile("VIDEO", "mp4")
  return try {
    export(max(1, bitrate.roundToInt()), onProgress) { it.start(item, file.path) }
    onProgress(1.0)
    withContext(Dispatchers.IO) { described(file, "video/mp4", secondsOf(file)) }
  } catch (e: kotlinx.coroutines.CancellationException) {
    file.delete()
    throw e
  } catch (e: Exception) {
    file.delete()
    emptyList()
  }
}

// MARK: Boomerang

/** The clip's first `seconds` forwards then backwards, `loops` times, silent, at its own size (at most 720 across, a boomerang's). */
internal suspend fun mediaBoomerang(url: String, seconds: Double, loops: Double): List<String> = withContext(Dispatchers.IO) {
  // The frames are read by index (Android 9).
  if (Build.VERSION.SDK_INT < 28) return@withContext emptyList()
  val r = retriever(url)
  val frames = mutableListOf<ByteArray>()
  var width = 0
  var height = 0
  var fps = 30.0
  try {
    val count = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toIntOrNull() ?: 0
    // The recording's turn (a phone held upright records its frames on their side): frames read by index come as stored, so they are
    // turned upright here, as the player and getFrameAtTime show them.
    val turn = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
    val storedWidth = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
    val storedHeight = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
    val length = (r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0) / 1000.0
    if (count <= 1 || length <= 0.0) return@withContext emptyList()
    fps = (count / length).coerceIn(10.0, 60.0)
    val wanted = min(count, max(2, (fps * seconds).roundToInt()))
    // Every frame up to 30 a second: a 60 fps clip keeps every other one.
    val step = max(1, (fps / 30.0).roundToInt())
    fps /= step
    var index = 0
    while (index < wanted) {
      val chunk = min(8, wanted - index)
      val decoded = r.getFramesAtIndex(index, chunk)
      for ((k, read) in decoded.withIndex()) {
        if ((index + k) % step != 0) continue
        // Turned only when it came as stored (its sides those of the stored frame).
        val asStored = read.width == storedWidth && read.height == storedHeight
        val frame = if (turn % 360 != 0 && asStored) {
          Bitmap.createBitmap(read, 0, 0, read.width, read.height, Matrix().apply { postRotate(turn.toFloat()) }, true)
        } else read
        val across = min(720, frame.width) and 1.inv()
        val down = (across.toLong() * frame.height / frame.width).toInt() and 1.inv()
        val sized = if (across == frame.width && down == frame.height) frame else Bitmap.createScaledBitmap(frame, across, down, true)
        width = sized.width
        height = sized.height
        val bytes = ByteArrayOutputStream()
        sized.compress(Bitmap.CompressFormat.JPEG, 95, bytes)
        frames.add(bytes.toByteArray())
      }
      index += chunk
    }
  } finally {
    r.release()
  }
  if (frames.size < 2 || width <= 0) return@withContext emptyList()
  val order = mutableListOf<Int>()
  repeat(max(1, loops.roundToInt())) {
    for (i in 0 until frames.size) if (order.isEmpty() || order.last() != i) order.add(i)
    for (i in (0 until frames.size).reversed()) if (order.last() != i) order.add(i)
  }
  val file = renderFile("LOOP", "mp4")
  encodeFrames(order.map { frames[it] }, width, height, fps, file)
  described(file, "video/mp4", secondsOf(file))
}

/** `frames` (JPEGs of `width` × `height`) encoded as H.264 at `fps` into `file`, through the encoder's flexible YUV input. */
private fun encodeFrames(frames: List<ByteArray>, width: Int, height: Int, fps: Double, file: File) {
  val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
    setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
    setInteger(MediaFormat.KEY_BIT_RATE, max(4_000_000, (width.toLong() * height * 30 * 0.17).toInt()))
    setInteger(MediaFormat.KEY_FRAME_RATE, fps.roundToInt())
    setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
  }
  val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
  codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
  codec.start()
  val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
  var track = -1
  val info = MediaCodec.BufferInfo()
  val argb = IntArray(width * height)
  var next = 0
  var inputDone = false
  try {
    while (true) {
      if (!inputDone) {
        val slot = codec.dequeueInputBuffer(10_000)
        if (slot >= 0) {
          val time = (next * 1_000_000.0 / fps).toLong()
          if (next >= frames.size) {
            codec.queueInputBuffer(slot, 0, 0, time, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            val bitmap = BitmapFactory.decodeByteArray(frames[next], 0, frames[next].size)
            bitmap.getPixels(argb, 0, width, 0, 0, width, height)
            val image = codec.getInputImage(slot) ?: throw IllegalStateException("the encoder gave no image")
            writeYuv(argb, width, height, image)
            codec.queueInputBuffer(slot, 0, width * height * 3 / 2, time, 0)
            next++
          }
        }
      }
      val out = codec.dequeueOutputBuffer(info, 10_000)
      if (out == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        track = muxer.addTrack(codec.outputFormat)
        muxer.start()
      } else if (out >= 0) {
        val buffer = codec.getOutputBuffer(out)
        if (buffer != null && info.size > 0 && track >= 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
          muxer.writeSampleData(track, buffer, info)
        }
        codec.releaseOutputBuffer(out, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
      }
    }
  } finally {
    codec.stop()
    codec.release()
    if (track >= 0) muxer.stop()
    muxer.release()
  }
}

/** ARGB pixels into a YUV 4:2:0 image of any layout (BT.601, limited range). */
private fun writeYuv(argb: IntArray, width: Int, height: Int, image: android.media.Image) {
  val y = image.planes[0]
  val u = image.planes[1]
  val v = image.planes[2]
  val yBuffer = y.buffer
  val uBuffer = u.buffer
  val vBuffer = v.buffer
  for (row in 0 until height) {
    for (column in 0 until width) {
      val p = argb[row * width + column]
      val r = (p shr 16) and 0xFF
      val g = (p shr 8) and 0xFF
      val b = p and 0xFF
      yBuffer.put(row * y.rowStride + column * y.pixelStride, (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte())
      if (row % 2 == 0 && column % 2 == 0) {
        val at = (row / 2)
        val across = (column / 2)
        uBuffer.put(at * u.rowStride + across * u.pixelStride, (((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128).toByte())
        vBuffer.put(at * v.rowStride + across * v.pixelStride, (((112 * r - 94 * g - 18 * b + 128) shr 8) + 128).toByte())
      }
    }
  }
}
