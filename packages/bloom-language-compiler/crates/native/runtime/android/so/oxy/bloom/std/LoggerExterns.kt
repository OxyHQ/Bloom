// `stdlib/Bloom/Logger.bloom`'s externs for the kotlin-compose backend: a `Logger` line goes to
// the installed sink (`bloomLogSink`, Std.kt), else to Logcat under its subsystem and category,
// at the level's priority, as the TypeScript runtime writes it to the console.
package so.oxy.bloom.std

import android.util.Log

internal fun logLine(level: String, subsystem: String, category: String, message: String) {
  val sink = bloomLogSink
  if (sink != null) {
    sink(level, subsystem, category, message)
    return
  }
  val tag = if (category.isEmpty()) subsystem else "$subsystem:$category"
  when (level) {
    "debug" -> Log.d(tag, message)
    "info", "notice" -> Log.i(tag, message)
    "warning" -> Log.w(tag, message)
    else -> Log.e(tag, message)
  }
}

/** Whether `Logger.debug` lines are kept: a development (debuggable) build's. */
internal fun isDevelopment(): Boolean = bloomDevelopment

/** `Logger.setSink`: every line from now on goes to `sink` (level, subsystem, category, message). */
internal fun setLogSink(sink: (String, String, String, String) -> Unit) {
  bloomLogSink = sink
}
