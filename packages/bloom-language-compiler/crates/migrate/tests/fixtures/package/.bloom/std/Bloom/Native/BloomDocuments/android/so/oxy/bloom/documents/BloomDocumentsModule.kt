// Bloom's document picker (ADR 0004: Bloom's own platform API, no Expo module): the Android side
// of `extern native "BloomDocuments"` (stdlib/Bloom/Documents.bloom).
package so.oxy.bloom.documents

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray

/**
 * `DocumentPicker.pick`: the Storage Access Framework's picker (`ACTION_OPEN_DOCUMENT`), which
 * needs no permission and reaches every document provider (local files, Drive, …).
 *
 * Each picked document is four strings: its `content:` URL, its display name, its size in bytes
 * (empty when the provider does not say) and its MIME type (empty when unknown). A cancel
 * resolves none. The read grant is kept (persistable) only when the result offers it
 * (`FLAG_GRANT_PERSISTABLE_URI_PERMISSION`), so an upload that outlives the activity can still
 * read the document; a provider that refuses it leaves the grant for the app's run.
 *
 * [NativeBloomDocumentsSpec] is React Native's codegen output for the spec `bloom build`
 * generates from the Bloom interface, so the Kotlin compiler checks this class against it.
 */
class BloomDocumentsModule(context: ReactApplicationContext) :
  NativeBloomDocumentsSpec(context), ActivityEventListener {
  private var pending: Promise? = null

  init {
    context.addActivityEventListener(this)
  }

  override fun pick(types: ReadableArray, multiple: Boolean, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject("BloomDocuments", "no activity to show the picker from")
      return
    }
    if (pending != null) {
      promise.reject("BloomDocuments", "a picker is already open")
      return
    }
    val mimes = (0 until types.size()).mapNotNull { types.getString(it) }.ifEmpty { listOf("*/*") }
    val intent =
      Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = if (mimes.size == 1) mimes[0] else "*/*"
        if (mimes.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      }
    pending = promise
    try {
      activity.startActivityForResult(intent, REQUEST)
    } catch (error: Exception) {
      pending = null
      promise.reject("BloomDocuments", "no document picker on this device", error)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST) return
    val promise = pending ?: return
    pending = null
    val out = Arguments.createArray()
    if (resultCode != Activity.RESULT_OK || data == null) {
      promise.resolve(out)
      return
    }
    val uris = buildList {
      val clip = data.clipData
      if (clip != null) for (i in 0 until clip.itemCount) add(clip.getItemAt(i).uri)
      else data.data?.let(::add)
    }
    // The grant the picker gave, masked to reading; kept only when the provider made it persistable.
    val persistable = (data.flags and Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) != 0
    for (uri in uris) {
      if (persistable) keepReadable(uri, data.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION)
      val (name, size) = describe(uri)
      out.pushString(uri.toString())
      out.pushString(name ?: uri.lastPathSegment ?: "document")
      out.pushString(size?.toString() ?: "")
      out.pushString(reactApplicationContext.contentResolver.getType(uri) ?: "")
    }
    promise.resolve(out)
  }

  override fun onNewIntent(intent: Intent) {}

  /** The document's display name and size, as its provider reports them. */
  private fun describe(uri: Uri): Pair<String?, Long?> {
    val columns = arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
    reactApplicationContext.contentResolver.query(uri, columns, null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        val name = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { it >= 0 }?.let(cursor::getString)
        val sizeColumn = cursor.getColumnIndex(OpenableColumns.SIZE)
        val size = if (sizeColumn >= 0 && !cursor.isNull(sizeColumn)) cursor.getLong(sizeColumn) else null
        return name to size
      }
    }
    return null to null
  }

  private fun keepReadable(uri: Uri, flags: Int) {
    if (flags == 0) return
    try {
      reactApplicationContext.contentResolver.takePersistableUriPermission(uri, flags)
    } catch (_: SecurityException) {
      // A provider without persistable grants: the document stays readable while the app runs.
    }
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(this)
    pending?.reject("BloomDocuments", "the app closed the picker")
    pending = null
    super.invalidate()
  }

  private companion object {
    const val REQUEST = 0x0B10
  }
}
