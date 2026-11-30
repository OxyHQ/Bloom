// The patch gate's APK (ADR 0004 D4, "A patch ships only if the patched build passes the same
// Pixel 8a gates"): NativeBench's patchable store build as `so.oxy.bloom.vmbench`, no network
// permission. It replaces the generated activity with the same one plus a cold start's patch: when
// the APK carries `assets/patch/*.blir` (a `bloom patch` package read as a device reads it,
// `bloom-native read-patch`), it binds them as the update client does at a cold start:
// - `background` (the default, a safe-point patch): decoded, verified and linked on a background
//   thread while the store build draws, then bound at the first safe point between frames;
// - `boot` (`assets/patch/load.txt`, a cold-start patch): bound before `setContent`.
// The store APK is the same build without those assets. `bench/native/bench.sh` and `toggle.sh`
// then measure both the same way.
package so.oxy.bloom.vmbench

import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import bloom.nativebench.nativebench.App
import bloom.nativebench.vm.BloomVmBindings
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.vm.BloomPatch
import so.oxy.bloom.vm.VmPatch

class MainActivity : ComponentActivity() {
  @Volatile private var loading = false

  override fun onCreate(savedInstanceState: Bundle?) {
    bootPatch()
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    setContent { BloomThemeProvider { App() } }
  }

  private fun bootPatch() {
    if (BloomPatch.current != null || loading) return
    val names = assets.list("patch")?.filter { it.endsWith(".blir") }.orEmpty().sorted()
    if (names.isEmpty()) {
      Log.i("BENCH", "BENCH patch none")
      return
    }
    val modules = { names.map { n -> assets.open("patch/$n").use { it.readBytes() } } }
    val mode = runCatching { assets.open("patch/load.txt").use { it.readBytes().decodeToString().trim() } }.getOrDefault("background")
    val t0 = System.nanoTime()
    if (mode == "boot") {
      val patch = VmPatch.load(BloomVmBindings, modules())
      BloomPatch.boot(patch)
      Log.i("BENCH", "BENCH patch bound ${patch.bindings.keys.sorted().joinToString(",")} at boot in ${(System.nanoTime() - t0) / 1000} us")
      return
    }
    val started = SystemClock.uptimeMillis()
    loading = true
    BloomPatch.loadInBackground(BloomVmBindings, modules) { staged, error ->
      loading = false
      if (error != null) Log.e("BENCH", "BENCH patch failed", error)
      else Log.i("BENCH", "BENCH patch loaded off the main thread in ${(System.nanoTime() - t0) / 1000} us: $staged")
    }
    // The safe points: between frames, until the staged patch is bound.
    Choreographer.getInstance().postFrameCallback(object : Choreographer.FrameCallback {
      override fun doFrame(frameTimeNanos: Long) {
        val b0 = System.nanoTime()
        if (BloomPatch.safePoint()) {
          val p = BloomPatch.current
          Log.i("BENCH", "BENCH patch bound ${p?.bindings?.keys?.sorted()?.joinToString(",")} at a safe point ${SystemClock.uptimeMillis() - started} ms after launch, in ${(System.nanoTime() - b0) / 1000} us")
        } else if (loading || BloomPatch.pending) {
          Choreographer.getInstance().postFrameCallback(this)
        }
      }
    })
  }
}
