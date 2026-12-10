// `stdlib/Bloom/Documents.bloom`'s externs for the kotlin-compose backend: `DocumentPicker.pick` on the Storage Access Framework
// (`ActivityResultContracts.OpenDocument`), through the activity the build writes (`BloomResults`), as Bloom's own document module
// (`BloomDocumentsModule.kt`) opens it for a React Native build. Four strings per document, in order: its URL (`content:`), its
// display name, its size in bytes (empty when the provider does not say) and its MIME type (empty when unknown); none when the
// person cancels. A `content:` grant lasts while the app does, and needs no release.
package so.oxy.bloom.std

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

internal suspend fun documentsPick(types: List<String>, multiple: Boolean): List<String> {
  val resolver = BloomPlatform.context.contentResolver
  val out = mutableListOf<String>()
  for (uri in BloomResults.pickDocuments(types, multiple)) {
    var name = uri.lastPathSegment ?: "document"
    var size = ""
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        cursor.getString(0)?.let { name = it }
        if (!cursor.isNull(1)) size = cursor.getLong(1).toString()
      }
    }
    out += listOf(uri.toString(), name, size, resolver.getType(uri) ?: "")
  }
  return out
}

/**
 * `saveFile(data:name:type:)`: asks where to save (`ACTION_CREATE_DOCUMENT`, [name] filled in) and writes [text] there as UTF-8; false when
 * the person backs out. A provider that refuses the write throws.
 */
internal suspend fun documentSave(text: String, name: String, mimeType: String): Boolean {
  val uri = BloomResults.createDocument(name, mimeType) ?: return false
  withContext(Dispatchers.IO) {
    val stream = BloomPlatform.context.contentResolver.openOutputStream(uri, "wt") ?: throw java.io.FileNotFoundException(uri.toString())
    stream.use { it.write(text.toByteArray(Charsets.UTF_8)) }
  }
  return true
}

/** A React Native port's own picker: a native build has the system's, so it is not used. */
internal fun documentsInstall(picker: JSONValue) {}

/** A `content:` grant needs no release. */
internal fun documentsRelease(url: String) {}

/**
 * A file as a `data:` URL (`FileData.dataURL`). With `maxSide` > 0 an image longer than that is scaled down to it, turned upright by its
 * EXIF orientation and written as a JPEG at `quality` (a percentage); anything else is the file's own bytes.
 */
internal suspend fun documentDataURL(url: String, mimeType: String, maxSide: Long, quality: Long): String = withContext(Dispatchers.IO) {
  val resolver = BloomPlatform.context.contentResolver
  val uri = Uri.parse(url)
  val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: throw java.io.FileNotFoundException(url)
  val type = mimeType.ifEmpty { resolver.getType(uri) ?: sniffed(bytes) }
  val resized = if (maxSide > 0 && type.startsWith("image/")) downscaled(bytes, maxSide.toInt(), quality.toInt().coerceIn(1, 100)) else null
  val out = resized ?: bytes
  "data:${if (resized != null) "image/jpeg" else type};base64," + Base64.encodeToString(out, Base64.NO_WRAP)
}

/** The type of a file nobody named (a `file:` URL has none): an image by its first bytes, else the file's own bytes. */
private fun sniffed(bytes: ByteArray): String {
  fun starts(vararg head: Int) = bytes.size >= head.size && head.indices.all { bytes[it] == head[it].toByte() }
  return when {
    starts(0xFF, 0xD8, 0xFF) -> "image/jpeg"
    starts(0x89, 0x50, 0x4E, 0x47) -> "image/png"
    starts(0x47, 0x49, 0x46, 0x38) -> "image/gif"
    starts(0x52, 0x49, 0x46, 0x46) && bytes.size >= 12 && String(bytes, 8, 4, Charsets.US_ASCII) == "WEBP" -> "image/webp"
    else -> "application/octet-stream"
  }
}

/** `bytes` scaled so that its longer side is `maxSide` and upright, as JPEG; none when it is no longer than that or is not an image. */
private fun downscaled(bytes: ByteArray, maxSide: Int, quality: Int): ByteArray? {
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
  if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
  val orientation = runCatching {
    ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
  }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
  val turn = Matrix()
  when (orientation) {
    ExifInterface.ORIENTATION_ROTATE_90 -> turn.postRotate(90f)
    ExifInterface.ORIENTATION_ROTATE_180 -> turn.postRotate(180f)
    ExifInterface.ORIENTATION_ROTATE_270 -> turn.postRotate(270f)
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> turn.postScale(-1f, 1f)
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> turn.postScale(1f, -1f)
    ExifInterface.ORIENTATION_TRANSPOSE -> { turn.postRotate(90f); turn.postScale(-1f, 1f) }
    ExifInterface.ORIENTATION_TRANSVERSE -> { turn.postRotate(270f); turn.postScale(-1f, 1f) }
  }
  val upright = orientation != ExifInterface.ORIENTATION_NORMAL && orientation != ExifInterface.ORIENTATION_UNDEFINED
  if (maxOf(bounds.outWidth, bounds.outHeight) <= maxSide && !upright) return null
  // Decode at the largest power of two that keeps the longer side at least `maxSide`, then scale the rest exactly.
  var sample = 1
  while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
  val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
  val longest = maxOf(decoded.width, decoded.height)
  val scale = if (longest > maxSide) maxSide.toFloat() / longest else 1f
  turn.postScale(scale, scale)
  val scaled = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, turn, true)
  // A JPEG has no alpha: a transparent PNG is laid on white.
  val flat = Bitmap.createBitmap(scaled.width, scaled.height, Bitmap.Config.ARGB_8888)
  Canvas(flat).apply { drawColor(Color.WHITE); drawBitmap(scaled, 0f, 0f, null) }
  val out = ByteArrayOutputStream()
  flat.compress(Bitmap.CompressFormat.JPEG, quality, out)
  return out.toByteArray()
}

/**
 * `FileDigest.sha256(of:)`: the SHA-256 of the file at [url] (`content:` or `file:`) as lowercase hex, read a buffer at a time and never held
 * whole, with the bytes read so far reported to [onProgress]; a cancelled call or an aborted [signal] stops it between reads.
 */
internal suspend fun fileSha256(url: String, signal: TaskSignal?, onProgress: (Long) -> Unit): String = withContext(Dispatchers.IO) {
  val digest = java.security.MessageDigest.getInstance("SHA-256")
  val input = BloomPlatform.context.contentResolver.openInputStream(Uri.parse(url)) ?: throw java.io.FileNotFoundException(url)
  input.use {
    val buffer = ByteArray(1024 * 1024)
    var read = 0L
    onProgress(0L)
    while (true) {
      coroutineContext.ensureActive()
      if (signal?.aborted == true) throw kotlinx.coroutines.CancellationException("cancelled")
      val count = it.read(buffer)
      if (count < 0) break
      digest.update(buffer, 0, count)
      read += count
      onProgress(read)
    }
  }
  digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xFF) }
}
