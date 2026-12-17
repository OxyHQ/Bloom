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

/**
 * The width of the window the app is drawn in, in dp, for `Viewport` (`ViewportExterns.kt`): the window's own (the activity's configuration, which
 * split screen, a freeform window or a rotation changes), not the display's. The app's root ([so.oxy.bloom.ui.BloomThemeProvider]) gives it as
 * it composes, before any view below it reads it, so the first frame is laid out for the window it is in and a resize redraws in the frame it
 * arrives (nothing is measured). Until a root has composed it is the application's configuration.
 */
object BloomWindow {
  @Volatile private var given = -1
  private val listeners = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()

  /**
   * The app runs as a TV's (Android TV, Google TV: the UI mode's type is television; or the TV bundle, `bloom build android --tv`, wherever
   * it is installed), for `Viewport.shared.tv`. A device never changes it.
   */
  val tv: Boolean get() = tvBundle || uiModeTv

  /** The TV bundle's activity says so as it starts (the generated `MainActivity`). */
  @Volatile var tvBundle = false

  private val uiModeTv: Boolean by lazy {
    val mode = BloomPlatform.context.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_TYPE_MASK
    mode == android.content.res.Configuration.UI_MODE_TYPE_TELEVISION
  }

  /** The window's width in dp. */
  val widthDp: Int
    get() = given.takeIf { it >= 0 } ?: BloomPlatform.context.resources.configuration.screenWidthDp

  /**
   * The window's height in dp, for a `.window(_)` length: Compose state, so a composition that read it is drawn again when it changes (a
   * rotation, a resized window). Before the root gives it, the configuration's.
   */
  private val givenHeight = androidx.compose.runtime.mutableIntStateOf(-1)
  val heightDp: Int
    get() = givenHeight.intValue.takeIf { it >= 0 } ?: BloomPlatform.context.resources.configuration.screenHeightDp

  /** The root composing with the window's configuration: a new width is said at once to what follows it, a new height to what read it. */
  fun follow(widthDp: Int, heightDp: Int = -1) {
    if (heightDp >= 0 && heightDp != givenHeight.intValue) givenHeight.intValue = heightDp
    if (widthDp == given) return
    given = widthDp
    for (listener in listeners) listener()
  }

  /** [onChange] runs whenever the width changes. */
  fun observe(onChange: () -> Unit) {
    listeners += onChange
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
