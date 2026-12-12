// `stdlib/Bloom/ImageManipulator.bloom`'s externs for the kotlin-compose backend: the image read from its URL (`content:`, `file:`,
// `https:`, `data:`), decoded into a `Bitmap` turned upright by its EXIF orientation, each action drawn into a bitmap of the size
// `nextImageFrame` (ImageGeometry.kt) gives, and the last one written with `Bitmap.compress` into the app's cache
// (`cacheDir/bloom-images`), which an upload reads as a `file:` URL and `ManipulatedImage.release()` deletes.
package so.oxy.bloom.std

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The bytes at `url`: a `data:` URL's own, an `http(s):` one's body, anything else through the content resolver. */
private fun imageBytes(url: String): ByteArray {
  if (url.startsWith("data:")) {
    val comma = url.indexOf(',')
    if (comma < 0) throw IllegalArgumentException("not a data: URL")
    val head = url.substring(0, comma)
    val body = url.substring(comma + 1)
    return if (head.endsWith(";base64")) Base64.decode(body, Base64.DEFAULT) else Uri.decode(body).toByteArray()
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return java.net.URL(url).openStream().use { it.readBytes() }
  }
  return BloomPlatform.context.contentResolver.openInputStream(Uri.parse(url))?.use { it.readBytes() }
    ?: throw java.io.FileNotFoundException(url)
}

/** The EXIF orientation of `bytes` (normal when it has none). */
private fun orientationOf(bytes: ByteArray): Int =
  runCatching {
    ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
  }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

/** Whether an orientation turns the picture a quarter (its sides swap upright). */
private fun swapsSides(orientation: Int): Boolean =
  orientation == ExifInterface.ORIENTATION_ROTATE_90 || orientation == ExifInterface.ORIENTATION_ROTATE_270 ||
    orientation == ExifInterface.ORIENTATION_TRANSPOSE || orientation == ExifInterface.ORIENTATION_TRANSVERSE

/** `bytes` decoded and turned upright. */
private fun uprightBitmap(bytes: ByteArray): Bitmap {
  val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply {
    inPreferredConfig = Bitmap.Config.ARGB_8888
  }) ?: throw IllegalArgumentException("the image could not be read")
  val turn = Matrix()
  when (orientationOf(bytes)) {
    ExifInterface.ORIENTATION_ROTATE_90 -> turn.postRotate(90f)
    ExifInterface.ORIENTATION_ROTATE_180 -> turn.postRotate(180f)
    ExifInterface.ORIENTATION_ROTATE_270 -> turn.postRotate(270f)
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> turn.postScale(-1f, 1f)
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> turn.postScale(1f, -1f)
    ExifInterface.ORIENTATION_TRANSPOSE -> { turn.postRotate(90f); turn.postScale(-1f, 1f) }
    ExifInterface.ORIENTATION_TRANSVERSE -> { turn.postRotate(270f); turn.postScale(-1f, 1f) }
    else -> return decoded
  }
  return Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, turn, true)
}

/** `source` with one action drawn: a bitmap of the size `nextImageFrame` gives. */
private fun drawn(source: Bitmap, kind: Int, values: List<Double>): Bitmap {
  val frame = nextImageFrame(kind, values, source.width, source.height)
  if (frame.cropped) return Bitmap.createBitmap(source, frame.cropX, frame.cropY, frame.width, frame.height)
  if (kind == 2 || kind == 3) {
    if (frame.width == source.width && frame.height == source.height) return source
    return Bitmap.createScaledBitmap(source, frame.width, frame.height, true)
  }
  if (kind != 4 && kind != 5) return source
  val out = Bitmap.createBitmap(frame.width, frame.height, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(out)
  val matrix = Matrix()
  if (kind == 4) {
    matrix.postTranslate(-source.width / 2f, -source.height / 2f)
    matrix.postRotate(values.getOrElse(0) { 0.0 }.toFloat())
    matrix.postTranslate(frame.width / 2f, frame.height / 2f)
  } else if (values.getOrElse(0) { 1.0 } == 1.0) {
    matrix.postScale(-1f, 1f)
    matrix.postTranslate(frame.width.toFloat(), 0f)
  } else {
    matrix.postScale(1f, -1f)
    matrix.postTranslate(0f, frame.height.toFloat())
  }
  canvas.drawBitmap(source, matrix, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
  return out
}

/** A lossy WebP: `WEBP_LOSSY` from Android 11, the older `WEBP` (lossy at a quality under 100) before it. */
@Suppress("DEPRECATION")
private fun lossyWebp(): Bitmap.CompressFormat =
  if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP

/**
 * `ImageManipulator.manipulate`: the image at `url` with `actions` (five numbers each) drawn in order, written as `format` (`jpeg`,
 * `png`, `webp`) at `quality` (0 to 1). Six strings: its `file:` URL, its name, width, height, size in bytes and MIME type.
 */
internal suspend fun imageManipulate(url: String, actions: List<Double>, format: String, quality: Double): List<String> =
  withContext(Dispatchers.IO) {
    var bitmap = uprightBitmap(imageBytes(url))
    var i = 0
    while (i + 4 < actions.size) {
      bitmap = drawn(bitmap, actions[i].toInt(), actions.subList(i + 1, i + 5))
      i += 5
    }
    val (compress, mime, extension) = when (format) {
      "png" -> Triple(Bitmap.CompressFormat.PNG, "image/png", "png")
      "webp" -> Triple(lossyWebp(), "image/webp", "webp")
      else -> Triple(Bitmap.CompressFormat.JPEG, "image/jpeg", "jpg")
    }
    // A JPEG has no transparency: what is clear is white.
    if (compress == Bitmap.CompressFormat.JPEG && bitmap.hasAlpha()) {
      val flat = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
      Canvas(flat).apply { drawColor(Color.WHITE); drawBitmap(bitmap, 0f, 0f, null) }
      bitmap = flat
    }
    val dir = File(BloomPlatform.context.cacheDir, "bloom-images").apply { mkdirs() }
    val file = File(dir, "image-${UUID.randomUUID()}.$extension")
    FileOutputStream(file).use { out ->
      if (!bitmap.compress(compress, (quality * 100).toInt().coerceIn(0, 100), out)) {
        throw IllegalStateException("the image could not be written")
      }
    }
    listOf(Uri.fromFile(file).toString(), file.name, bitmap.width.toString(), bitmap.height.toString(), file.length().toString(), mime)
  }

/** `ImageManipulator.size(of:)`: the image's width and height, upright, read from its header. */
internal suspend fun imageSize(url: String): List<Double> = withContext(Dispatchers.IO) {
  val bytes = imageBytes(url)
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
  if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("the image could not be read")
  val swap = swapsSides(orientationOf(bytes))
  listOf(
    (if (swap) bounds.outHeight else bounds.outWidth).toDouble(),
    (if (swap) bounds.outWidth else bounds.outHeight).toDouble(),
  )
}

/** `ManipulatedImage.release()`: the file in the app's cache is deleted (nothing else it is handed). */
internal fun imageRelease(url: String) {
  val path = Uri.parse(url).takeIf { it.scheme == "file" }?.path ?: return
  val file = File(path)
  val dir = File(BloomPlatform.context.cacheDir, "bloom-images")
  if (file.parentFile?.canonicalPath == dir.canonicalPath) file.delete()
}

/**
 * `BlurHash.encode`'s pixels: the image at `url`, upright, scaled down so that its longer side is at most `maxSide` (decoded at the
 * largest power of two that keeps it at least that, then filtered to it), as its width, its height and then four numbers per pixel (red,
 * green, blue, alpha; 0 to 255), row by row from the top left.
 */
internal suspend fun imagePixels(url: String, maxSide: Long): List<Long> = withContext(Dispatchers.IO) {
  val bytes = imageBytes(url)
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
  if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("the image could not be read")
  val side = maxSide.toInt().coerceAtLeast(1)
  var sample = 1
  while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= side) sample *= 2
  val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply {
    inSampleSize = sample
    inPreferredConfig = Bitmap.Config.ARGB_8888
  }) ?: throw IllegalArgumentException("the image could not be read")
  val turn = Matrix()
  when (orientationOf(bytes)) {
    ExifInterface.ORIENTATION_ROTATE_90 -> turn.postRotate(90f)
    ExifInterface.ORIENTATION_ROTATE_180 -> turn.postRotate(180f)
    ExifInterface.ORIENTATION_ROTATE_270 -> turn.postRotate(270f)
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> turn.postScale(-1f, 1f)
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> turn.postScale(1f, -1f)
    ExifInterface.ORIENTATION_TRANSPOSE -> { turn.postRotate(90f); turn.postScale(-1f, 1f) }
    ExifInterface.ORIENTATION_TRANSVERSE -> { turn.postRotate(270f); turn.postScale(-1f, 1f) }
  }
  val upright = if (turn.isIdentity) decoded else Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, turn, true)
  val longest = maxOf(upright.width, upright.height)
  val scaled = if (longest <= side) upright else {
    val scale = side.toDouble() / longest
    Bitmap.createScaledBitmap(
      upright,
      maxOf(1, Math.round(upright.width * scale).toInt()),
      maxOf(1, Math.round(upright.height * scale).toInt()),
      true,
    )
  }
  val width = scaled.width
  val height = scaled.height
  val colors = IntArray(width * height)
  scaled.getPixels(colors, 0, width, 0, 0, width, height)
  val out = ArrayList<Long>(2 + colors.size * 4)
  out.add(width.toLong())
  out.add(height.toLong())
  for (color in colors) {
    out.add(((color shr 16) and 0xFF).toLong())
    out.add(((color shr 8) and 0xFF).toLong())
    out.add((color and 0xFF).toLong())
    out.add(((color ushr 24) and 0xFF).toLong())
  }
  out
}
