// `stdlib/Bloom/Dialogs.bloom`'s externs for the kotlin-compose backend: `confirm`, `alert` and `choose`
// go to the host's dialogs (`bloomDialogs`), which the app's host installs (Compose's
// AlertDialog, core42's `dialogs-kotlin-spec.md`). With none installed (a test, a JVM program),
// `confirm` answers false, `choose` cancel and `alert` returns at once.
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

  /**
   * A three-way question (`choose`): `"confirm"`, `"alternate"` or `"cancel"` (the cancel button or any dismissal). A host
   * that draws two buttons only asks its confirm or cancel half.
   */
  suspend fun choose(
    title: String,
    message: String?,
    confirmLabel: String,
    alternateLabel: String,
    cancelLabel: String?,
    destructiveAlternate: Boolean,
    destructiveConfirm: Boolean = false,
  ): String = if (confirm(title, message, confirmLabel, cancelLabel, destructiveConfirm)) "confirm" else "cancel"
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

internal suspend fun dialogChoose(
  title: String,
  message: String?,
  confirmLabel: String,
  alternateLabel: String,
  cancelLabel: String?,
  destructiveAlternate: Boolean,
  destructiveConfirm: Boolean,
): String = bloomDialogs?.choose(title, message, confirmLabel, alternateLabel, cancelLabel, destructiveAlternate, destructiveConfirm) ?: "cancel"
