// Bloom's `toast` on Android, written as the language writes it: the callable `toast(m)` /
// `toast(m, type = "error")` and the typed members `toast.success(m)`, `.error`, `.warning`,
// `.info` and `.loading`, each with the callable's named options. A toast is an event, not a view:
// the app's toaster draws it ([BloomToaster.show], set by the host that has Bloom's toaster);
// with none set, the platform's own toast shows its title and description.
package so.oxy.bloom.ui

import so.oxy.bloom.std.BloomMain
import so.oxy.bloom.std.BloomPlatform

/**
 * One toast as the program asked for it: its kind (`"success"`, `"error"`, `"warning"`, `"info"`,
 * `"loading"`, or the callable's `type`, `null` when it names none), its title and Bloom's options.
 */
data class BloomToast(
  val type: String?,
  val title: String,
  val description: String? = null,
  val duration: Number? = null,
  val id: Any? = null,
  val dismissible: Boolean? = null,
)

/** Where a program's toasts go. */
object BloomToaster {
  /**
   * The app's toaster (Bloom's look, its stack and its swipe), called on the main thread. Unset,
   * a toast is the platform's own (`android.widget.Toast`) with its title and description.
   */
  @Volatile var show: ((BloomToast) -> Unit)? = null

  internal fun post(toast: BloomToast) {
    BloomMain.post(
      Runnable {
        val host = show
        if (host != null) {
          host(toast)
          return@Runnable
        }
        // No context (a program that never started an app): the toast has nowhere to show.
        val context = runCatching { BloomPlatform.context }.getOrNull() ?: return@Runnable
        val text = toast.description?.let { "${toast.title}\n$it" } ?: toast.title
        val long = (toast.duration?.toDouble() ?: 0.0) > 2000.0 || toast.description != null
        android.widget.Toast.makeText(context, text, if (long) android.widget.Toast.LENGTH_LONG else android.widget.Toast.LENGTH_SHORT).show()
      },
    )
  }
}

/** Bloom's `toast` (the prelude's): the callable and its typed members. */
@Suppress("ClassName")
object toast {
  operator fun invoke(message: String, type: String? = null, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null) =
    BloomToaster.post(BloomToast(type, message, description, duration, id, dismissible))

  fun success(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null) =
    BloomToaster.post(BloomToast("success", message, description, duration, id, dismissible))

  fun error(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null) =
    BloomToaster.post(BloomToast("error", message, description, duration, id, dismissible))

  fun warning(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null) =
    BloomToaster.post(BloomToast("warning", message, description, duration, id, dismissible))

  fun info(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null) =
    BloomToaster.post(BloomToast("info", message, description, duration, id, dismissible))

  fun loading(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null) =
    BloomToaster.post(BloomToast("loading", message, description, duration, id, dismissible))
}
