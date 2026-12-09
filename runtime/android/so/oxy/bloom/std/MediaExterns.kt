// `stdlib/Bloom/Media.bloom`'s externs for the kotlin-compose backend: `PhotoPicker.pick` on the system's photo picker
// (`ActivityResultContracts.PickVisualMedia`, which needs no permission), through the activity the build writes
// (`BloomResults`). Four strings per photo, in order: its URL (`content:`, readable while the app lives), its display name, its size
// in bytes (empty when the provider does not say) and its MIME type.
package so.oxy.bloom.std

import android.provider.OpenableColumns

internal suspend fun mediaPick(limit: Long): List<String> {
  val context = BloomPlatform.context
  val out = mutableListOf<String>()
  for (uri in BloomResults.pickPhotos(limit.toInt())) {
    var name = uri.lastPathSegment ?: "photo"
    var size = ""
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        cursor.getString(0)?.let { name = it }
        if (!cursor.isNull(1)) size = cursor.getLong(1).toString()
      }
    }
    out += listOf(uri.toString(), name, size, context.contentResolver.getType(uri) ?: "")
  }
  return out
}

/**
 * `VideoProbe.metadata(of:)`: the video at [url] (`content:` or `file:`) read by `MediaMetadataRetriever`, as `[width, height, duration]`
 * with the frame upright (a rotation of 90 or 270 swaps the sides) and the length in seconds; empty when it cannot be read within [timeoutMs].
 */
internal suspend fun videoMetadata(url: String, timeoutMs: Double): List<Double> = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
  val read: suspend () -> List<Double> = {
    val retriever = android.media.MediaMetadataRetriever()
    try {
      if (url.startsWith("file:")) {
        retriever.setDataSource(java.io.File(java.net.URI(url)).path)
      } else {
        retriever.setDataSource(BloomPlatform.context, android.net.Uri.parse(url))
      }
      val width = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toDoubleOrNull() ?: 0.0
      val height = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toDoubleOrNull() ?: 0.0
      val rotation = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val millis = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0
      val turned = rotation == 90 || rotation == 270
      if (width <= 0.0 || height <= 0.0) emptyList() else listOf(if (turned) height else width, if (turned) width else height, millis / 1000.0)
    } catch (error: Exception) {
      emptyList()
    } finally {
      runCatching { retriever.release() }
    }
  }
  if (timeoutMs > 0) kotlinx.coroutines.withTimeoutOrNull(timeoutMs.toLong()) { read() } ?: emptyList() else read()
}
