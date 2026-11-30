// The patch gate's APK (ADR 0004 D4, "A patch ships only if the patched build passes the same
// Pixel 8a gates"): NativeBench's patchable store build as `so.oxy.bloom.vmbench`, no network
// permission. It replaces the generated activity with the same one plus a cold start's patch: when
// the APK carries `assets/patch/*.blir` (a `bloom patch` package read as a device reads it,
// `bloom-native read-patch`), it binds them with `BloomPatch.boot` before `setContent`, as the
// update client does at a cold start. The store APK is the same build without those assets.
// `bench/native/bench.sh` and `toggle.sh` then measure both the same way.
package so.oxy.bloom.vmbench

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import bloom.nativebench.nativebench.App
import bloom.nativebench.vm.BloomVmBindings
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.vm.BloomPatch
import so.oxy.bloom.vm.VmPatch

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    bootPatch()
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    setContent { BloomThemeProvider { App() } }
  }

  /** The patch's modules, bound before any AOT code runs; none in the store APK. */
  private fun bootPatch() {
    if (BloomPatch.current != null) return
    val names = assets.list("patch")?.filter { it.endsWith(".blir") }.orEmpty().sorted()
    if (names.isEmpty()) {
      Log.i("BENCH", "BENCH patch none")
      return
    }
    val t0 = System.nanoTime()
    val modules = names.map { n -> assets.open("patch/$n").use { it.readBytes() } }
    val patch = VmPatch.load(BloomVmBindings, modules)
    BloomPatch.boot(patch)
    Log.i(
      "BENCH",
      "BENCH patch bound ${patch.bindings.keys.sorted().joinToString(",")} in ${(System.nanoTime() - t0) / 1000} us",
    )
  }
}
