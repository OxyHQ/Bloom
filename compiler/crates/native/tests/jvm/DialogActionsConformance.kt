// A dialog's buttons on Kotlin (runtime/android/so/oxy/bloom/ui/ActionsAfterExit.kt) against the web's (nodes.ts's Dialog, runtime.test.ts's
// "a closing action dismisses, and runs once the dialog has closed, after onDismissed"): a closing button's action runs once the dialog
// has gone, after `.onDismissed`, in press order; one with `shouldCloseOnPress: false` runs at once. Run by
// scripts/dialog-actions-conformance.sh.
import so.oxy.bloom.ui.DialogActions

fun main() {
  var failed = 0
  fun expect(what: String, got: List<String>, want: List<String>) {
    if (got != want) {
      println("FAIL $what: $got, want $want")
      failed++
    }
  }
  val log = mutableListOf<String>()
  var open = true
  val actions = DialogActions()
  val dismissed = { log.add("dismissed"); Unit }

  // A closing button: the dialog is asked to close, and its action waits for it to have gone.
  actions.press(closes = true, action = { log.add("save") }, close = { open = false; log.add("close") })
  expect("a closing press closes and waits", log, listOf("close"))
  if (open) { println("FAIL a closing press leaves the dialog open"); failed++ }
  actions.gone(dismissed)
  expect("once gone: onDismissed, then the action", log, listOf("close", "dismissed", "save"))
  actions.gone(dismissed)
  expect("an action runs once", log, listOf("close", "dismissed", "save", "dismissed"))

  // `shouldCloseOnPress: false`: at once, the dialog left up.
  log.clear(); open = true
  actions.press(closes = false, action = { log.add("copy") }, close = { open = false; log.add("close") })
  expect("a button that does not close runs at once", log, listOf("copy"))
  if (!open) { println("FAIL a button that does not close closed it"); failed++ }

  // Two presses before it has gone (a second press during the exit): both run, in press order, after onDismissed.
  log.clear()
  actions.press(closes = true, action = { log.add("first") }, close = { log.add("close") })
  actions.press(closes = true, action = { log.add("second") }, close = { log.add("close") })
  actions.gone(dismissed)
  expect("in press order", log, listOf("close", "close", "dismissed", "first", "second"))

  // A closing button with no action only closes; no `.onDismissed` is no matter.
  log.clear()
  actions.press(closes = true, action = null, close = { log.add("close") })
  actions.gone(null)
  expect("no action, no onDismissed", log, listOf("close"))

  if (failed > 0) {
    println("dialog actions: $failed failed")
    kotlin.system.exitProcess(1)
  }
  println("dialog actions: ok")
}
