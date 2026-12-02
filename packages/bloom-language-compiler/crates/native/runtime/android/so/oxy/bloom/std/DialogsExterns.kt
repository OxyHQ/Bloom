// `stdlib/Bloom/Dialogs.bloom`'s externs for the kotlin-compose backend: `confirm` and `alert`
// go to the host's dialogs (`bloomDialogs`), which the app's host installs (Compose's
// AlertDialog, core42's `dialogs-kotlin-spec.md`). With none installed (a test, a JVM program),
// `confirm` answers false and `alert` returns at once.
package so.oxy.bloom.std

/** The host's dialogs: each call shows one and returns when the person answers or dismisses it. */
interface BloomDialogs {
  /** True only when the confirm button is pressed; false on cancel or any dismissal. */
  suspend fun confirm(
    title: String,
    message: String?,
    confirmLabel: String?,
    cancelLabel: String?,
    destructive: Boolean,
  ): Boolean

  /** Returns once the alert closes, however it closes. */
  suspend fun alert(title: String, message: String?)
}

/** The installed dialogs (the host's activity sets it). */
var bloomDialogs: BloomDialogs? = null

internal suspend fun dialogConfirm(
  title: String,
  message: String?,
  confirmLabel: String?,
  cancelLabel: String?,
  destructive: Boolean,
): Boolean = bloomDialogs?.confirm(title, message, confirmLabel, cancelLabel, destructive) ?: false

internal suspend fun dialogAlert(title: String, message: String?) {
  bloomDialogs?.alert(title, message)
}
