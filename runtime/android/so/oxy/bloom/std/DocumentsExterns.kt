// `stdlib/Bloom/Documents.bloom`'s externs for the kotlin-compose backend: `DocumentPicker.pick` on the Storage Access Framework
// (`ActivityResultContracts.OpenDocument`), through the activity the build writes (`BloomResults`), as Bloom's own document module
// (`BloomDocumentsModule.kt`) opens it for a React Native build. Four strings per document, in order: its URL (`content:`), its
// display name, its size in bytes (empty when the provider does not say) and its MIME type (empty when unknown); none when the
// person cancels. A `content:` grant lasts while the app does, and needs no release; a file the app wrote or fetched
// (`FileWriter`, `FileBytes.fetch`, in `cacheDir/bloom-files`) is deleted by `release()`.
package so.oxy.bloom.std

import android.content.Intent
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
import kotlinx.coroutines.job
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

/** The page last handed to the print dialog, kept alive while the dialog lays it out. */
private var printing: android.webkit.WebView? = null

/**
 * `printDocument(html:title:)`: [html] laid out in a `WebView` with JavaScript off (nothing in it runs), then handed to the system's print
 * dialog (`PrintManager`) as the job [title] once it has loaded. The activity prints; with none (no activity yet) it throws.
 */
internal suspend fun documentPrint(html: String, title: String) {
  val host = BloomResults.current ?: throw IllegalStateException("Bloom: no activity to print from")
  withContext(Dispatchers.Main) {
    val loaded = kotlinx.coroutines.CompletableDeferred<android.webkit.WebView>()
    val view = android.webkit.WebView(host)
    view.settings.javaScriptEnabled = false
    view.settings.allowFileAccess = false
    view.settings.allowContentAccess = false
    view.webViewClient = object : android.webkit.WebViewClient() {
      override fun onPageFinished(page: android.webkit.WebView, url: String?) {
        if (!loaded.isCompleted) loaded.complete(page)
      }
    }
    view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    val page = loaded.await()
    // Held until the next print: PrintManager reads the page through its adapter after this returns.
    printing = page
    val manager = host.getSystemService(android.content.Context.PRINT_SERVICE) as android.print.PrintManager
    manager.print(title, page.createPrintDocumentAdapter(title), android.print.PrintAttributes.Builder().build())
  }
}

/** A React Native port's own picker: a native build has the system's, so it is not used. */
internal fun documentsInstall(picker: JSONValue) {}

/**
 * `PickedDocument.release()`: a file the app wrote or fetched (`FileWriter`, `FileBytes.fetch`: a `file:` URL inside `cacheDir/bloom-files`)
 * is deleted; nothing else is touched (a `content:` grant needs no release).
 */
internal fun documentsRelease(url: String) {
  if (!url.startsWith("file:")) return
  val file = runCatching { java.io.File(java.net.URI(url)) }.getOrNull() ?: return
  val dir = java.io.File(BloomPlatform.context.cacheDir, "bloom-files")
  if (file.parentFile?.canonicalPath == dir.canonicalPath) file.delete()
}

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

// `FileBytes` and `FileWriter`: a file's bytes a slice at a time, a resource fetched into a file the app owns, a file saved where the
// person chooses and a file written a slice at a time. The app's files live in `cacheDir/bloom-files`, which `PickedDocument.release()`
// clears one at a time. Every read and write runs on `Dispatchers.IO`, a buffer at a time; bytes cross as standard base64.

/** The folder of the files the app writes (`FileWriter`) and fetches (`FileBytes.fetch`). */
private fun bloomFilesDir(): java.io.File = java.io.File(BloomPlatform.context.cacheDir, "bloom-files").apply { mkdirs() }

/** The file at [url] when it is a `file:` URL, else none. */
private fun localFile(url: String): java.io.File? =
  if (url.startsWith("file:")) java.io.File(java.net.URI(url)) else null

/** The bytes of a `data:` URL. */
private fun dataURLBytes(url: String): ByteArray {
  val comma = url.indexOf(',')
  if (comma < 0) throw IllegalArgumentException("not a data: URL")
  val head = url.substring(0, comma)
  val body = url.substring(comma + 1)
  return if (head.endsWith(";base64")) Base64.decode(body, Base64.DEFAULT) else Uri.decode(body).toByteArray()
}

/** A stream of the file at [url] (`file:`, `content:`, `data:`); throws when it cannot be opened. */
private fun openFile(url: String): java.io.InputStream {
  localFile(url)?.let { return it.inputStream() }
  if (url.startsWith("data:")) return dataURLBytes(url).inputStream()
  return BloomPlatform.context.contentResolver.openInputStream(Uri.parse(url)) ?: throw java.io.FileNotFoundException(url)
}

/** Up to [length] bytes of [input] from where it stands, fewer at its end. */
private fun readUpTo(input: java.io.InputStream, length: Long): ByteArray {
  val out = ByteArrayOutputStream(minOf(length, 1L shl 20).toInt())
  val buffer = ByteArray(64 * 1024)
  var left = length
  while (left > 0) {
    val count = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
    if (count < 0) break
    out.write(buffer, 0, count)
    left -= count
  }
  return out.toByteArray()
}

/** Skips [count] bytes of a stream that cannot seek; false when it ends first. */
private fun skipFully(input: java.io.InputStream, count: Long): Boolean {
  var left = count
  val buffer = ByteArray(64 * 1024)
  while (left > 0) {
    val skipped = input.skip(left)
    if (skipped > 0) {
      left -= skipped
      continue
    }
    val read = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
    if (read < 0) return false
    left -= read
  }
  return true
}

/**
 * `FileBytes.read`: at most [length] bytes of the file at [url] from [offset], as base64; fewer at its end, "" past it. A file (a `file:`
 * URL, or a `content:` one whose provider gives a file descriptor) is read from [offset] directly; a stream that cannot seek is skipped.
 */
internal suspend fun fileBytesRead(url: String, offset: Long, length: Long): String = withContext(Dispatchers.IO) {
  if (offset < 0 || length <= 0) return@withContext ""
  val local = localFile(url)
  if (local != null) {
    return@withContext java.io.RandomAccessFile(local, "r").use { file ->
      if (offset >= file.length()) return@use ""
      file.seek(offset)
      val bytes = ByteArray(minOf(length, file.length() - offset).toInt())
      file.readFully(bytes)
      Base64.encodeToString(bytes, Base64.NO_WRAP)
    }
  }
  if (url.startsWith("content:")) {
    val descriptor = runCatching { BloomPlatform.context.contentResolver.openFileDescriptor(Uri.parse(url), "r") }.getOrNull()
    if (descriptor != null) {
      val read = descriptor.use { fd ->
        java.io.FileInputStream(fd.fileDescriptor).use { input ->
          val seeked = runCatching { input.channel.position(offset) }.isSuccess
          if (seeked) readUpTo(input, length) else null
        }
      }
      if (read != null) return@withContext Base64.encodeToString(read, Base64.NO_WRAP)
    }
  }
  openFile(url).use { input ->
    if (!skipFully(input, offset)) return@use ""
    Base64.encodeToString(readUpTo(input, length), Base64.NO_WRAP)
  }
}

/** `FileBytes.size(of:)`: the file's size in bytes, by its provider's word or else by reading it through. */
internal suspend fun fileBytesSize(url: String): Long = withContext(Dispatchers.IO) {
  localFile(url)?.let { file ->
    if (!file.isFile) throw java.io.FileNotFoundException(url)
    return@withContext file.length()
  }
  if (url.startsWith("data:")) return@withContext dataURLBytes(url).size.toLong()
  val uri = Uri.parse(url)
  val resolver = BloomPlatform.context.contentResolver
  val stated = runCatching {
    resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else null
    }
  }.getOrNull()
  if (stated != null && stated >= 0) return@withContext stated
  val described = runCatching { resolver.openFileDescriptor(uri, "r")?.use { it.statSize } }.getOrNull()
  if (described != null && described >= 0) return@withContext described
  openFile(url).use { input ->
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    while (true) {
      coroutineContext.ensureActive()
      val count = input.read(buffer)
      if (count < 0) break
      total += count
    }
    total
  }
}

/** The four strings of a document: its `file:` URL, name, size and MIME type. */
private fun documentOf(file: java.io.File, name: String, mimeType: String): List<String> =
  listOf(Uri.fromFile(file).toString(), name, file.length().toString(), mimeType)

/**
 * `FileBytes.fetch`: a GET of [url] with [headers] (flat: name, value, …), its body streamed into a file under `cacheDir/bloom-files` with
 * the bytes received reported to [onProgress]; a status outside 200–299, a failed read, a cancelled call or an aborted [signal] throws, and
 * the partial file is deleted. A `data:` URL is written as it is. The type is [mimeType], else the answer's.
 */
internal suspend fun fileBytesFetch(
  url: String,
  headers: List<String>,
  name: String,
  mimeType: String,
  signal: TaskSignal?,
  onProgress: (Long) -> Unit,
): List<String> = withContext(Dispatchers.IO) {
  val file = java.io.File(bloomFilesDir(), "fetch-${java.util.UUID.randomUUID()}")
  try {
    if (signal?.aborted == true) throw kotlinx.coroutines.CancellationException("cancelled")
    if (url.startsWith("data:") || url.startsWith("file:") || url.startsWith("content:")) {
      val type = mimeType.ifEmpty { if (url.startsWith("data:")) url.substring(5).substringBefore(',').substringBefore(';') else "" }
      onProgress(0L)
      openFile(url).use { input -> file.outputStream().use { out -> copyReporting(input, out, signal, onProgress) } }
      return@withContext documentOf(file, name, type)
    }
    val connection = java.net.URI(url).toURL().openConnection() as java.net.HttpURLConnection
    val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
    try {
      connection.requestMethod = "GET"
      connection.instanceFollowRedirects = true
      var i = 0
      while (i + 1 < headers.size) {
        connection.setRequestProperty(headers[i], headers[i + 1])
        i += 2
      }
      val status = connection.responseCode
      if (status !in 200..299) throw java.io.IOException("the file could not be fetched ($status)")
      val type = mimeType.ifEmpty { connection.contentType?.substringBefore(';')?.trim().orEmpty() }
      onProgress(0L)
      connection.inputStream.use { input -> file.outputStream().use { out -> copyReporting(input, out, signal, onProgress) } }
      documentOf(file, name, type)
    } finally {
      closing.dispose()
      connection.disconnect()
    }
  } catch (failure: Throwable) {
    file.delete()
    throw failure
  }
}

/** [input] copied into [out] a buffer at a time, the bytes so far told to [onProgress]; a cancel or an aborted [signal] stops it. */
private suspend fun copyReporting(
  input: java.io.InputStream,
  out: java.io.OutputStream,
  signal: TaskSignal?,
  onProgress: (Long) -> Unit,
) {
  val buffer = ByteArray(64 * 1024)
  var copied = 0L
  while (true) {
    coroutineContext.ensureActive()
    if (signal?.aborted == true) throw kotlinx.coroutines.CancellationException("cancelled")
    val count = input.read(buffer)
    if (count < 0) break
    out.write(buffer, 0, count)
    copied += count
    onProgress(copied)
  }
}

/**
 * `FileBytes.save`: asks where to save (`ACTION_CREATE_DOCUMENT`, [name] filled in) and copies the file at [url] there, a buffer at a
 * time; false when the person backs out. A file that cannot be read, or a provider that refuses the write, throws.
 */
internal suspend fun fileBytesSave(url: String, name: String, mimeType: String): Boolean {
  val uri = BloomResults.createDocument(name, mimeType.ifEmpty { "application/octet-stream" }) ?: return false
  withContext(Dispatchers.IO) {
    openFile(url).use { input ->
      val stream = BloomPlatform.context.contentResolver.openOutputStream(uri, "wt") ?: throw java.io.FileNotFoundException(uri.toString())
      stream.use { input.copyTo(it, 64 * 1024) }
    }
  }
  return true
}

/**
 * `FileBytes.share`: an `ACTION_SEND` of the file at [url] (`EXTRA_STREAM`, its type [mimeType], [title] the subject) in the system's
 * chooser, the receiving app granted read access for this share only. A `content:` URL (a picked document) is shared as it is; a
 * `file:` one under the app's `cacheDir/bloom-files` (`FileWriter`, `FileBytes.fetch`) through the app's file provider
 * (`${applicationId}.bloom-files`, written into the manifest of an app that uses `Documents`). Anything else, or no chooser, fails.
 */
internal suspend fun fileBytesShare(url: String, name: String, mimeType: String, title: String): String {
  val context = BloomPlatform.context
  val uri = shareableUri(url) ?: return "failed"
  val send = Intent(Intent.ACTION_SEND).apply {
    type = mimeType.ifEmpty { "application/octet-stream" }
    putExtra(Intent.EXTRA_STREAM, uri)
    if (title.isNotEmpty()) putExtra(Intent.EXTRA_SUBJECT, title)
    clipData = android.content.ClipData.newUri(context.contentResolver, name, uri)
    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
  }
  val chooser = Intent.createChooser(send, title.ifEmpty { null })
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
  val shared = withContext(Dispatchers.Main.immediate) { runCatching { context.startActivity(chooser) }.isSuccess }
  return if (shared) "shared" else "failed"
}

/** The URI another app may read [url] through: a `content:` one as it is, an app file under `cacheDir/bloom-files` through the provider. */
internal fun shareableUri(url: String): android.net.Uri? {
  val parsed = runCatching { android.net.Uri.parse(url) }.getOrNull() ?: return null
  if (parsed.scheme == "content") return parsed
  if (parsed.scheme != "file") return null
  val context = BloomPlatform.context
  val file = java.io.File(parsed.path ?: return null).canonicalFile
  val shared = java.io.File(context.cacheDir, "bloom-files").canonicalFile
  if (!file.path.startsWith(shared.path + java.io.File.separator)) return null
  return runCatching { androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.bloom-files", file) }.getOrNull()
}

/** A file being written: its file, its open stream and what the finished document is called. */
private class FileWriting(val file: java.io.File, val out: java.io.OutputStream, val name: String, val mimeType: String)

private val fileWritings = java.util.concurrent.ConcurrentHashMap<String, FileWriting>()

private fun fileWriting(id: String): FileWriting =
  fileWritings[id] ?: throw IllegalStateException("the file writer is finished or discarded")

/** `FileWriter.create`: a new, empty file under `cacheDir/bloom-files`; its id. */
internal suspend fun fileWriterCreate(name: String, mimeType: String): String = withContext(Dispatchers.IO) {
  val id = java.util.UUID.randomUUID().toString()
  val file = java.io.File(bloomFilesDir(), "write-$id")
  fileWritings[id] = FileWriting(file, java.io.BufferedOutputStream(java.io.FileOutputStream(file), 64 * 1024), name, mimeType)
  id
}

/** `FileWriter.append`: base64 bytes after what is written; throws when they are not base64 or the write fails. */
internal suspend fun fileWriterAppend(id: String, base64: String) {
  val writing = fileWriting(id)
  val bytes = Base64.decode(base64, Base64.NO_WRAP)
  withContext(Dispatchers.IO) { synchronized(writing) { writing.out.write(bytes) } }
}

/** `FileWriter.finish`: the written file as a document (`file:` URL, name, size, MIME type); the writer is gone after. */
internal suspend fun fileWriterFinish(id: String): List<String> {
  val writing = fileWritings.remove(id) ?: throw IllegalStateException("the file writer is finished or discarded")
  return withContext(Dispatchers.IO) {
    synchronized(writing) { writing.out.close() }
    documentOf(writing.file, writing.name, writing.mimeType)
  }
}

/** `FileWriter.discard`: the file and what was written in it are deleted. */
internal suspend fun fileWriterDiscard(id: String) {
  val writing = fileWritings.remove(id) ?: return
  withContext(Dispatchers.IO) {
    synchronized(writing) { runCatching { writing.out.close() } }
    writing.file.delete()
  }
}
