// The patch gate's APK (ADR 0004 D4, "A patch ships only if the patched build passes the same
// Pixel 8a gates"): NativeBench's patchable store build as `so.oxy.bloom.vmbench`, no network
// permission. It replaces the generated activity with the same one plus a cold start's patch: when
// the APK carries `assets/patch/*.blir` (a `bloom patch` package read as a device reads it,
// `bloom-native read-patch`), it binds them as the update client does at a cold start:
// - `background` (the default, a safe-point patch): decoded, verified and linked on a background
//   thread while the store build draws its first frame, then bound at the first safe point after
//   it (on the Pixel 8a a bind before the first frame cost it 1.8 ms [0.1, 3.4] over 120 paired
//   launches; after it, nothing measurable);
// - `background-early`: the same, bound at the first safe point even before the first frame;
// - `boot` (`assets/patch/load.txt`, a cold-start patch): checked and bound before `setContent`,
//   each function linked at its first call (`VmPatch.load(…, lazy = true)`);
// - `boot-background`: its functions (`assets/patch/symbols.txt`, the manifest's) bound pending
//   before `setContent`, and the patch loaded on another thread (`BloomPatch.bootInBackground`);
// - `after-first-frame`: `background`'s old name;
// - `load-after-first-frame`: the load itself starts after the first frame;
// - `none`: no patch (the store build's behaviour in this APK, a control).
// The store APK is the same build without those assets. `bench/native/bench.sh` and `toggle.sh`
// then measure both the same way.
//
// Both APKs also log the UI thread's work per frame (FrameMetrics: input, animation, layout and
// draw), summed over each second as `BENCH frames`. The toggle's own row, handler to commit, waits
// for the next vsync, so its spread is about a frame; these sums are the work itself, without it.
package so.oxy.bloom.vmbench

import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import android.view.FrameMetrics
import android.view.Window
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
    frameWork(window)
  }

  /** `BENCH frames n=<frames> ui=<µs> max=<µs> total=<µs>`, once a second while frames are drawn. */
  private fun frameWork(window: Window) {
    val t = HandlerThread("bench-frames").apply { start() }
    val h = Handler(t.looper)
    var n = 0
    var ui = 0L
    var max = 0L
    var total = 0L
    val flush = object : Runnable {
      override fun run() {
        if (n > 0) Log.i("BENCH", "BENCH frames n=$n ui=${ui / 1000} max=${max / 1000} total=${total / 1000}")
        n = 0; ui = 0; max = 0; total = 0
        h.postDelayed(this, 1000)
      }
    }
    h.postDelayed(flush, 1000)
    window.addOnFrameMetricsAvailableListener({ _, m, _ ->
      val w = m.getMetric(FrameMetrics.INPUT_HANDLING_DURATION) + m.getMetric(FrameMetrics.ANIMATION_DURATION) +
        m.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION) + m.getMetric(FrameMetrics.DRAW_DURATION)
      n++; ui += w; total += m.getMetric(FrameMetrics.TOTAL_DURATION)
      if (w > max) max = w
    }, h)
  }

  private fun bootPatch() {
    if (BloomPatch.current != null || loading) return
    val names = assets.list("patch")?.filter { it.endsWith(".blir") }.orEmpty().sorted()
    if (names.isEmpty()) {
      Log.i("BENCH", "BENCH patch none")
      return
    }
    val modules = { names.map { n -> assets.open("patch/$n").use { it.readBytes() } } }
    // `--es load boot|boot-eager|boot-background|background` overrides the APK's own (a
    // measurement of the modes).
    val mode = intent?.getStringExtra("load")
      ?: runCatching { assets.open("patch/load.txt").use { it.readBytes().decodeToString().trim() } }.getOrDefault("background")
    val t0 = System.nanoTime()
    if (mode == "none") {
      Log.i("BENCH", "BENCH patch none (load none)")
      return
    }
    if (mode == "boot-background") {
      // Bound pending from the manifest's functions, loaded on another thread: the main thread
      // pays for the table only, and a patched call before the load ends waits for it.
      val symbols = runCatching { assets.open("patch/symbols.txt").use { it.readBytes().decodeToString() } }
        .getOrDefault("").lines().filter { it.isNotBlank() }
      BloomPatch.bootInBackground(BloomVmBindings, symbols, modules) { patch, error ->
        if (error != null) Log.e("BENCH", "BENCH patch failed", error)
        else Log.i("BENCH", "BENCH patch loaded off the main thread in ${(System.nanoTime() - t0) / 1000} us: ${patch?.bindings?.size} bindings")
      }
      Log.i("BENCH", "BENCH patch bound ${symbols.sorted().joinToString(",")} at boot (boot-background) in ${(System.nanoTime() - t0) / 1000} us")
      return
    }
    if (mode == "boot" || mode == "boot-eager") {
      // Linked lazily: each function at its first call, not all of them before the first frame
      // (`boot-eager` links them all here, as before).
      val patch = VmPatch.load(BloomVmBindings, modules(), lazy = mode == "boot")
      BloomPatch.boot(patch)
      Log.i("BENCH", "BENCH patch bound ${patch.bindings.keys.sorted().joinToString(",")} at boot ($mode) in ${(System.nanoTime() - t0) / 1000} us")
      return
    }
    val started = SystemClock.uptimeMillis()
    loading = true
    val load = {
      BloomPatch.loadInBackground(BloomVmBindings, modules) { staged, error ->
        loading = false
        if (error != null) Log.e("BENCH", "BENCH patch failed", error)
        else Log.i("BENCH", "BENCH patch loaded off the main thread in ${(System.nanoTime() - t0) / 1000} us: $staged")
      }
    }
    if (mode != "load-after-first-frame") load()
    // Frame callbacks run before a frame's traversal: the second one is after the first frame.
    val late = mode != "background-early"
    var frames = 0
    // The safe points: between frames, until the staged patch is bound.
    Choreographer.getInstance().postFrameCallback(object : Choreographer.FrameCallback {
      override fun doFrame(frameTimeNanos: Long) {
        frames++
        if (late && frames < 2) {
          Choreographer.getInstance().postFrameCallback(this)
          return
        }
        if (mode == "load-after-first-frame" && frames == 2) load()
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
