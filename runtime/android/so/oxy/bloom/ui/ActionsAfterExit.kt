// A dialog's buttons' contract with no Compose (BloomDialog's, the DOM's `afterExit`, SwiftUI's Dialog's), so the JVM holds it to its
// cases (tests/jvm/DialogActionsConformance.kt).

package so.oxy.bloom.ui

/**
 * A dialog's buttons (`.buttons([…])`): a press of a closing one asks the dialog to close and keeps its action, which runs once the dialog
 * has gone, after `.onDismissed`, in the order they were pressed; a press of one with `shouldCloseOnPress: false` runs its action at once
 * and leaves the dialog up. Reopened before it has gone, the dialog keeps the actions for its next leaving (the DOM's).
 */
class DialogActions {
  private val afterExit = mutableListOf<() -> Unit>()

  /** A button pressed: [closes] is its `shouldCloseOnPress`, [close] asks the dialog to close. */
  fun press(closes: Boolean, action: (() -> Unit)?, close: () -> Unit) {
    if (!closes) {
      action?.invoke()
      return
    }
    if (action != null) afterExit.add(action)
    close()
  }

  /** The dialog has gone, its exit finished: [onDismissed] (`.onDismissed`), then each closing button's action. */
  fun gone(onDismissed: (() -> Unit)?) {
    onDismissed?.invoke()
    val queued = afterExit.toList()
    afterExit.clear()
    for (run in queued) run()
  }
}
