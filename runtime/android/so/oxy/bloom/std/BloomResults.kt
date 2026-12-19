// What the standard library asks the activity for and waits on: a runtime permission, the system's photo picker. The generated
// `MainActivity` registers them as it is created (`ActivityResultContracts` must be registered before the activity starts), and an
// extern awaits the answer here. One request of each kind at a time; a request made when none is registered (no activity yet)
// is answered as the person declining.
package so.oxy.bloom.std

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.mutableIntStateOf
import java.lang.ref.WeakReference
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

object BloomResults {
  @Volatile private var activity: WeakReference<ComponentActivity>? = null
  @Volatile private var permissions: ActivityResultLauncher<Array<String>>? = null
  @Volatile private var pendingPermissions: CompletableDeferred<Map<String, Boolean>>? = null
  @Volatile private var photos: ActivityResultLauncher<PickVisualMediaRequest>? = null
  @Volatile private var pendingPhotos: CompletableDeferred<List<Uri>>? = null
  @Volatile private var multiplePhotos: ActivityResultLauncher<PickVisualMediaRequest>? = null
  @Volatile private var documents: ActivityResultLauncher<Array<String>>? = null
  @Volatile private var multipleDocuments: ActivityResultLauncher<Array<String>>? = null
  @Volatile private var pendingDocuments: CompletableDeferred<List<Uri>>? = null
  @Volatile private var newDocument: ActivityResultLauncher<Pair<String, String>>? = null
  @Volatile private var pendingNewDocument: CompletableDeferred<Uri?>? = null
  @Volatile private var takePicture: ActivityResultLauncher<Uri>? = null
  @Volatile private var captureVideo: ActivityResultLauncher<Uri>? = null
  @Volatile private var pendingCapture: CompletableDeferred<Boolean>? = null

  /** Bumped when a permission request ends: what draws from a permission (a camera preview) reads it and draws again. */
  val permissionChanges = mutableIntStateOf(0)

  /** The activity that asks: set as it is created. */
  internal val current: ComponentActivity? get() = activity?.get()

  /** Registers what the standard library asks the activity for; call it in `MainActivity.onCreate`, before `super.onCreate`. */
  fun register(host: ComponentActivity) {
    activity = WeakReference(host)
    // A download the person keeps (`HTTPClient.download`, HttpExterns.kt): held in the cache, then written where they choose.
    BloomFiles.cacheDir = { host.applicationContext.cacheDir }
    BloomFiles.documentWriter = { name, mimeType ->
      createDocument(name, mimeType)?.let { host.applicationContext.contentResolver.openOutputStream(it, "wt") }
    }
    permissions = host.registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
      pendingPermissions?.complete(granted)
      permissionChanges.intValue++
    }
    photos = host.registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
      pendingPhotos?.complete(listOfNotNull(uri))
    }
    multiplePhotos = host.registerForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { uris ->
      pendingPhotos?.complete(uris)
    }
    documents = host.registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
      pendingDocuments?.complete(listOfNotNull(uri))
    }
    multipleDocuments = host.registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
      pendingDocuments?.complete(uris)
    }
    newDocument = host.registerForActivityResult(CreateTypedDocument()) { uri ->
      pendingNewDocument?.complete(uri)
    }
    takePicture = host.registerForActivityResult(ActivityResultContracts.TakePicture()) { saved ->
      pendingCapture?.complete(saved)
    }
    captureVideo = host.registerForActivityResult(ActivityResultContracts.CaptureVideo()) { saved ->
      pendingCapture?.complete(saved)
    }
  }

  /** Shows the system's prompt for [names] (Android permission names) and gives the person's answer for each. */
  internal suspend fun askPermissions(names: Array<String>): Map<String, Boolean> {
    val launcher = permissions ?: return names.associateWith { false }
    val pending = CompletableDeferred<Map<String, Boolean>>()
    pendingPermissions = pending
    withContext(Dispatchers.Main.immediate) { launcher.launch(names) }
    return pending.await()
  }

  /**
   * Opens the system's camera to take a photo ([video] false, `ACTION_IMAGE_CAPTURE`) or record a video (`ACTION_VIDEO_CAPTURE`) into
   * [into] (a `content:` URL of the app's own file provider) and gives whether it was saved (false when the person backs out).
   */
  internal suspend fun capture(into: Uri, video: Boolean): Boolean {
    val launcher = (if (video) captureVideo else takePicture) ?: return false
    val pending = CompletableDeferred<Boolean>()
    pendingCapture = pending
    val started = withContext(Dispatchers.Main.immediate) { runCatching { launcher.launch(into) }.isSuccess }
    return started && pending.await()
  }

  /**
   * Shows the system's photo picker for [kind] (photos, videos or both) and gives what the person picked (none when they cancel): one
   * for a [limit] of 1, up to [limit] above it, and as many as the picker allows for 0.
   */
  internal suspend fun pickPhotos(
    limit: Int,
    kind: ActivityResultContracts.PickVisualMedia.VisualMediaType = ActivityResultContracts.PickVisualMedia.ImageAndVideo,
  ): List<Uri> {
    val launcher = (if (limit != 1) multiplePhotos else photos) ?: return emptyList()
    val pending = CompletableDeferred<List<Uri>>()
    pendingPhotos = pending
    val request = PickVisualMediaRequest(kind)
    withContext(Dispatchers.Main.immediate) { launcher.launch(request) }
    val picked = pending.await()
    return if (limit > 0) picked.take(limit) else picked
  }

  /**
   * Asks the person where to save a new document (the Storage Access Framework's `ACTION_CREATE_DOCUMENT`), named [name] and of the MIME
   * type [mimeType], and gives where they chose (none when they back out).
   */
  internal suspend fun createDocument(name: String, mimeType: String): Uri? {
    val launcher = newDocument ?: return null
    val pending = CompletableDeferred<Uri?>()
    pendingNewDocument = pending
    withContext(Dispatchers.Main.immediate) { launcher.launch(name to mimeType) }
    return pending.await()
  }

  /** Shows the system's document picker (the Storage Access Framework) for [types] (MIME types) and gives what the person picked. */
  internal suspend fun pickDocuments(types: List<String>, multiple: Boolean): List<Uri> {
    val launcher = (if (multiple) multipleDocuments else documents) ?: return emptyList()
    val pending = CompletableDeferred<List<Uri>>()
    pendingDocuments = pending
    withContext(Dispatchers.Main.immediate) { launcher.launch(types.ifEmpty { listOf("*/*") }.toTypedArray()) }
    return pending.await()
  }
}

/**
 * `ACTION_CREATE_DOCUMENT` for a name and a MIME type given per request (`ActivityResultContracts.CreateDocument` fixes its type when it is
 * registered, which is before the activity starts and before anything is saved).
 */
private class CreateTypedDocument : ActivityResultContract<Pair<String, String>, Uri?>() {
  override fun createIntent(context: Context, input: Pair<String, String>): Intent =
    Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(input.second.ifEmpty { "application/octet-stream" })
      .putExtra(Intent.EXTRA_TITLE, input.first)

  override fun parseResult(resultCode: Int, intent: Intent?): Uri? =
    if (resultCode == android.app.Activity.RESULT_OK) intent?.data else null
}
