// The Bloom VM's bench APK (ADR 0004 D4): `so.oxy.bloom.vmbench`, no network permission. Logs each
// line under the tag `VMBench`, writes them to files/vmbench.txt, and shows them. The device lane
// reads the log; the APK is uninstalled after the run.
//   mode=logic (the default): tests/jvm/vm/VMBench.kt's workloads on ART (AOT, the VM, the AOT
//     entry through its guard), `rounds` times.
//   mode=view: Settings → Notifications (Views/Settings.bloom) recomposed once a frame, `frames`
//     frames per phase, its body AOT and interpreted by the Bloom VM in alternating phases
//     (`rounds` of each). A phase binds its patch as an app does, staged and applied at the next
//     safe point between frames. Per frame: the body's composition (timed at its call site) and the
//     frame's total (FrameMetrics). Then each mode is held on screen for a screenshot (`SNAP`).
package so.oxy.bloom.vmbench

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.FrameMetrics
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import bloom.vmbench.views.NotificationSettings
import bloom.vmbench.vm.BloomVmBindings
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.vm.BloomPatch
import so.oxy.bloom.vm.VmPatch

class MainActivity : ComponentActivity() {
  private val lines = StringBuilder()

  private fun out(line: String) {
    Log.i("VMBench", line)
    lines.append(line).append('\n')
  }

  private fun save() {
    java.io.File(filesDir, "vmbench.txt").writeText(lines.toString())
  }

  private fun modules(): List<ByteArray> =
    listOf("Micro.blir", "Screen.blir", "Views.blir").map { name -> assets.open(name).use { it.readBytes() } }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    out("device: ${android.os.Build.MODEL}, Android ${android.os.Build.VERSION.RELEASE}")
    val rounds = intent.getIntExtra("rounds", 3)
    if (intent.getStringExtra("mode") == "view") viewBench(intent.getIntExtra("frames", 300), rounds) else logicBench(rounds)
  }

  private fun logicBench(rounds: Int) {
    val text = TextView(this).apply { textSize = 11f; setPadding(24, 48, 24, 24) }
    setContentView(ScrollView(this).apply { addView(text) })
    Thread {
      try {
        val page = assets.open("page200.json").use { it.readBytes().toString(Charsets.UTF_8) }
        runBench(modules().take(2), page, rounds) { line -> out(line); runOnUiThread { text.text = lines } }
        out("done")
      } catch (e: Throwable) {
        out("failed: ${e.stackTraceToString()}")
      }
      save()
    }.start()
  }

  private fun viewBench(frames: Int, rounds: Int) {
    val t0 = System.nanoTime()
    val patch = VmPatch.load(BloomVmBindings, modules())
    out("view: patch of ${patch.bindings.size} bindings loaded in ${(System.nanoTime() - t0) / 1000} µs")
    val phases = (1..rounds).flatMap { listOf("AOT", "VM") }
    val compose = Array(phases.size) { LongArray(frames) }
    val total = Array(phases.size) { ArrayList<Long>() }
    var phase = -1
    var count = 0
    window.addOnFrameMetricsAvailableListener(
      { _, m, _ -> if (phase >= 0) total[phase].add(m.getMetric(FrameMetrics.TOTAL_DURATION)) },
      Handler(Looper.getMainLooper()),
    )
    setContent {
      BloomThemeProvider {
        var tick by remember { mutableLongStateOf(0L) }
        LaunchedEffect(Unit) {
          repeat(90) { withFrameNanos { tick++ } }
          for ((k, name) in phases.withIndex()) {
            if (name == "VM") check(BloomPatch.stage(patch) == BloomPatch.Staged.LIVE) else BloomPatch.unbind()
            // The patch applies at the next safe point: between frames, no VM frame running.
            withFrameNanos { if (name == "VM") check(BloomPatch.safePoint()) { "no safe point" } }
            repeat(30) { withFrameNanos { tick++ } }
            count = 0
            phase = k
            repeat(frames) { withFrameNanos { tick++ } }
            phase = -1
          }
          report(phases, compose, total, frames)
          for (name in listOf("AOT", "VM")) {
            if (name == "VM") BloomPatch.boot(patch) else BloomPatch.unbind()
            tick = 0
            repeat(30) { withFrameNanos { } }
            out("SNAP $name")
            kotlinx.coroutines.delay(3000)
          }
          BloomPatch.unbind()
          out("done")
          save()
        }
        val c0 = System.nanoTime()
        NotificationSettings(tick)
        val dt = System.nanoTime() - c0
        if (phase >= 0 && count < frames) compose[phase][count++] = dt
      }
    }
  }

  private fun report(phases: List<String>, compose: Array<LongArray>, total: Array<ArrayList<Long>>, frames: Int) {
    fun med(xs: List<Long>): Double = xs.sorted().let { if (it.isEmpty()) 0.0 else it[it.size / 2] / 1000.0 }
    fun p90(xs: List<Long>): Double = xs.sorted().let { if (it.isEmpty()) 0.0 else it[(it.size * 9) / 10] / 1000.0 }
    for ((k, name) in phases.withIndex()) {
      val c = compose[k].toList().take(frames)
      out(
        "  phase ${k + 1} $name: body composition median ${"%.1f".format(med(c))} µs (p90 ${"%.1f".format(p90(c))}), " +
          "frame total median ${"%.0f".format(med(total[k]))} µs (p90 ${"%.0f".format(p90(total[k]))}, ${total[k].size} frames)",
      )
    }
    for (name in listOf("AOT", "VM")) {
      val ks = phases.indices.filter { phases[it] == name }
      val c = ks.map { med(compose[it].toList()) }
      val f = ks.map { med(total[it]) }
      out("$name: body composition medians ${c.joinToString { "%.1f".format(it) }} µs; frame medians ${f.joinToString { "%.0f".format(it) }} µs")
    }
  }
}
