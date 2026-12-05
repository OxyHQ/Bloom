package so.oxy.bloom

import java.io.File
import java.io.IOException
import java.io.InputStream

internal class KeyboardImageTooLarge : IOException()

/** Copies keyboard-owned streams off the UI thread without decoding or allocating the image. */
internal object KeyboardImageCache {
  const val maxBytes = 20L * 1024 * 1024
  val mimeTypes = arrayOf("image/png", "image/webp", "image/gif", "image/jpeg")
  private const val lifetime = 24L * 60 * 60 * 1000
  data class Image(val file: File, val mime: String, val name: String)

  fun copy(cache: File, stream: InputStream): Image {
    val input = stream.buffered()
    input.mark(12)
    val header = ByteArray(12)
    var offset = 0
    while (offset < header.size) {
      val n = input.read(header, offset, header.size - offset)
      if (n < 0) throw IOException("Incomplete image")
      offset += n
    }
    input.reset()
    val text = String(header, Charsets.ISO_8859_1)
    val ext = when {
      text.startsWith("\u0089PNG\r\n\u001a\n") -> "png"
      text.startsWith("RIFF") && text.endsWith("WEBP") -> "webp"
      text.startsWith("GIF87a") || text.startsWith("GIF89a") -> "gif"
      text.startsWith("\u00ff\u00d8\u00ff") -> "jpeg"
      else -> throw IOException("Unsupported keyboard image")
    }
    val dir = File(cache, "bloom-keyboard-images")
    if (!dir.isDirectory && !dir.mkdirs()) throw IOException("Cache unavailable")
    val oldest = System.currentTimeMillis() - lifetime
    dir.listFiles()?.forEach { if (it.lastModified() < oldest) it.delete() }
    val dest = File.createTempFile("keyboard-", ".$ext", dir)
    try {
      dest.outputStream().use { output ->
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        var size = 0L
        while (true) {
          val n = input.read(buffer)
          if (n < 0) break
          size += n
          if (size > maxBytes) throw KeyboardImageTooLarge()
          output.write(buffer, 0, n)
        }
      }
      return Image(dest, "image/$ext", "image.$ext")
    } catch (error: Throwable) {
      dest.delete()
      throw error
    }
  }
}
