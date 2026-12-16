// Where a host of the toasts places its stack (runtime/android/so/oxy/bloom/ui/ToastPlacement.kt), against the old kit's toast geometry: the
// stack's foot `windowEdgeGap(inset, 8)` (`max(inset + 8, 16)`) above the host's foot, over the room its bottom toolbar claims (which holds
// the system's insets already), and the host in front that came last draws. Run by scripts/toast-placement-conformance.sh.
import so.oxy.bloom.ui.drawingToastHost
import so.oxy.bloom.ui.toastHostsEntered
import so.oxy.bloom.ui.toastStackTop

fun main() {
  var failed = 0
  var total = 0
  fun <T> same(what: String, got: T, want: T) {
    total++
    if (got != want) {
      failed++
      println("toast-placement-conformance: $what: got $got, want $want")
    }
  }

  // A thread 800 high, its composer's bar 96 (with the navigation bar's 24 in it), a stack 64 high: its foot 16 above the bar.
  same("above a bar", toastStackTop(800, 64, room = 96, inset = 24, gap = 8, minGap = 16), 800 - 96 - 16 - 64)
  // The keyboard up under a bar that follows it: the bar's room is the keyboard's too, and the stack rides it.
  same("above a bar on the keyboard", toastStackTop(800, 64, room = 400, inset = 300, gap = 8, minGap = 16), 800 - 400 - 16 - 64)
  // No bar: the navigation bar's inset and 8 above it.
  same("above the navigation bar", toastStackTop(800, 64, room = 0, inset = 24, gap = 8, minGap = 16), 800 - 32 - 64)
  // No bar and no inset (a sheet, which sits above the system's bars): 16 at the least.
  same("in a sheet", toastStackTop(600, 64, room = 0, inset = 0, gap = 8, minGap = 16), 600 - 16 - 64)

  // The app's root draws with no host; the host that came in front last draws; the one before it again once it goes.
  same("no host", drawingToastHost(emptyList<String>()), null)
  var hosts = toastHostsEntered(emptyList(), "thread")
  hosts = toastHostsEntered(hosts, "sheet")
  same("the sheet over the thread", drawingToastHost(hosts), "sheet")
  same("the thread once the sheet goes", drawingToastHost(hosts - "sheet"), "thread")
  // A screen popped back to is in front again, once.
  hosts = toastHostsEntered(hosts, "thread")
  same("popped back to", hosts, listOf("sheet", "thread"))

  if (failed > 0) {
    println("toast-placement-conformance: $failed of $total failed")
    kotlin.system.exitProcess(1)
  }
  println("toast-placement-conformance: $total passed")
}
