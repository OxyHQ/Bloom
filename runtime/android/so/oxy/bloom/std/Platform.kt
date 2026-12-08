// The platform the program runs on, for an app's `extern native` objects (`object Name : NameSpec`):
// the application `Context`, which reaches Keystore, the notification manager and the rest
// without a constructor. A manifest provider sets it before `Application.onCreate`, in an app
// `bloom-native` writes and in one that links `:bloom-islands`, so it is there before the first
// frame and for work an app starts at launch (a push token, a notification channel).
package so.oxy.bloom.std

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri

object BloomPlatform {
  @Volatile private var application: Context? = null

  /** The application `Context`. */
  val context: Context
    get() = application
      ?: error("BloomPlatform.context was read before the app started: its manifest has no BloomPlatformInit provider")

  /** Sets the context: [BloomPlatformInit] does at launch; a host that starts Bloom otherwise calls it first. */
  fun install(context: Context) {
    if (application == null) application = context.applicationContext ?: context
    // The images the app packs, by their file names in `resources/` of its assets (`resolveImageSource`).
    so.oxy.bloom.ui.packedImageFiles = {
      BloomPlatform.context.applicationContext.assets.list("resources")?.toList().orEmpty()
    }
    // A `content:` URL (a picked document or photo) is read through the content resolver (an upload streams it).
    BloomFiles.contentOpener = { url -> BloomPlatform.context.contentResolver.openInputStream(Uri.parse(url)) }
    // An `extern native` module's events (`bloomOnMain`) arrive on the main thread.
    val main = android.os.Looper.getMainLooper()
    val handler = android.os.Handler(main)
    BloomMain.post = { job -> if (android.os.Looper.myLooper() == main) job.run() else handler.post(job) }
  }
}

/** Sets [BloomPlatform.context] as the app starts (a provider's `onCreate` runs before the `Application`'s). */
class BloomPlatformInit : ContentProvider() {
  override fun onCreate(): Boolean {
    context?.let(BloomPlatform::install)
    return true
  }

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null

  override fun getType(uri: Uri): String? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
