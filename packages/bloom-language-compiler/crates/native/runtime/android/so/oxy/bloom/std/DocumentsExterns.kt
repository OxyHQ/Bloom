// `stdlib/Bloom/Documents.bloom`'s externs for the kotlin-compose backend: `DocumentPicker.pick` on the Storage Access Framework
// (`ActivityResultContracts.OpenDocument`), through the activity the build writes (`BloomResults`), as Bloom's own document module
// (`BloomDocumentsModule.kt`) opens it for a React Native build. Four strings per document, in order: its URL (`content:`), its
// display name, its size in bytes (empty when the provider does not say) and its MIME type (empty when unknown); none when the
// person cancels. A `content:` grant lasts while the app does, and needs no release.
package so.oxy.bloom.std

import android.provider.OpenableColumns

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

/** A React Native port's own picker: a native build has the system's, so it is not used. */
internal fun documentsInstall(picker: JSONValue) {}

/** A `content:` grant needs no release. */
internal fun documentsRelease(url: String) {}
