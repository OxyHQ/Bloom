// What the standard library asks the activity for and waits on: a runtime permission, the system's photo picker. The generated
// `MainActivity` registers them as it is created (`ActivityResultContracts` must be registered before the activity starts), and an
// extern awaits the answer here. One request of each kind at a time; a request made when none is registered (no activity yet)
// is answered as the person declining.
package so.oxy.bloom.std

import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.PickVisualMediaRequest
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

  /** Bumped when a permission request ends: what draws from a permission (a camera preview) reads it and draws again. */
  val permissionChanges = mutableIntStateOf(0)

  /** The activity that asks: set as it is created. */
  internal val current: ComponentActivity? get() = activity?.get()

  /** Registers what the standard library asks the activity for; call it in `MainActivity.onCreate`, before `super.onCreate`. */
  fun register(host: ComponentActivity) {
    activity = WeakReference(host)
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
  }

  /** Shows the system's prompt for [names] (Android permission names) and gives the person's answer for each. */
  internal suspend fun askPermissions(names: Array<String>): Map<String, Boolean> {
    val launcher = permissions ?: return names.associateWith { false }
    val pending = CompletableDeferred<Map<String, Boolean>>()
    pendingPermissions = pending
    withContext(Dispatchers.Main.immediate) { launcher.launch(names) }
    return pending.await()
  }

  /** Shows the system's photo picker and gives what the person picked (none when they cancel). */
  internal suspend fun pickPhotos(limit: Int): List<Uri> {
    val launcher = (if (limit > 1) multiplePhotos else photos) ?: return emptyList()
    val pending = CompletableDeferred<List<Uri>>()
    pendingPhotos = pending
    val request = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)
    withContext(Dispatchers.Main.immediate) { launcher.launch(request) }
    return pending.await().take(maxOf(1, limit))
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
