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
