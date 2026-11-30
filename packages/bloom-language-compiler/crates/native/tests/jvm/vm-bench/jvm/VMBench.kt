// ADR 0004, Bloom Updates: the same screen code (Sources/Screen) ahead-of-time compiled by the
// Kotlin backend and interpreted by the Bloom VM from Bloom IR, on the same JVM. The VM's
// natives are the AOT standard library the Kotlin output calls too, so the difference is the
// interpreter on the module's own code.
//
//   java … VMBenchKt <module.blir> <page200.json>
import bloom.vmbench.screen.decodeMany
import bloom.vmbench.screen.makePosts
import bloom.vmbench.screen.rows
import bloom.vmbench.screen.toggles
import so.oxy.bloom.std.*
import so.oxy.bloom.vm.BloomVM
import so.oxy.bloom.vm.Native

private fun natives(): Map<String, Native> = mapOf(
  "String\$\$decode" to Native { _, a -> String__decode(a[0], a[1] as String) },
  "Int\$\$decode" to Native { _, a -> Int__decode(a[0], a[1] as String) },
  "Double\$\$decode" to Native { _, a -> Double__decode(a[0], a[1] as String) },
  "Bool\$\$decode" to Native { _, a -> Bool__decode(a[0], a[1] as String) },
  "Optional\$\$decode" to Native { vm, a -> Optional__decode(a[0], a[1] as String) { v, at -> vm.callValue(a[2], v, at) } },
  "Array\$\$decode" to Native { vm, a -> Array__decode(a[0], a[1] as String) { v, at -> vm.callValue(a[2], v, at) } },
  "jsonField" to Native { _, a -> jsonField(a[0], a[1] as String, a[2] as String) },
  "JSON\$\$decode" to Native { vm, a -> vm.callValue(a[0], parseJSON(a[1] as String), "JSON") },
  "List.append" to Native { _, a ->
    @Suppress("UNCHECKED_CAST")
    (a[0] as ArrayList<Any?>).add(a[1])
    a[0]
  },
  "String.count" to Native { _, a -> (a[0] as String).count },
)

/** Median microseconds per `unit` of `work`, over `samples` after `warm` runs. */
private fun time(warm: Int, samples: Int, units: Int, work: () -> Long): Pair<Double, Long> {
  var check = 0L
  repeat(warm) { check = work() }
  val times = DoubleArray(samples) {
    val t0 = System.nanoTime()
    check = work()
    (System.nanoTime() - t0) / 1000.0 / units
  }
  times.sort()
  return times[samples / 2] to check
}

fun main(args: Array<String>) {
  val bytes = java.io.File(args[0]).readBytes()
  val page = java.io.File(args[1]).readText()
  val tLoad = System.nanoTime()
  val vm = BloomVM(bytes, natives())
  val loadUs = (System.nanoTime() - tLoad) / 1000.0
  println("module: ${bytes.size} bytes, ${vm.functions.size} functions, loaded in ${"%.0f".format(loadUs)} µs")
  val vmPosts = vm.call("makePosts", 500L)
  val aotPosts = makePosts(500L)
  // First calls (cold: no warm-up), then warmed medians.
  fun cold(work: () -> Long): Double { val t0 = System.nanoTime(); work(); return (System.nanoTime() - t0) / 1000.0 }
  val coldAot = listOf(cold { toggles(1000L) }, cold { rows(aotPosts, 1L) }, cold { decodeMany(page, 1L) })
  val coldVm = listOf(
    cold { vm.call("toggles", 1000L) as Long },
    cold { vm.call("rows", vmPosts, 1L) as Long },
    cold { vm.call("decodeMany", page, 1L) as Long },
  )
  val w = 30
  val n = 15
  val results = listOf(
    Triple("toggle (setting + isOn + ==), per toggle", time(w, n, 10_000) { toggles(10_000L) }, time(w, n, 10_000) { vm.call("toggles", 10_000L) as Long }),
    Triple("feed row (liked + age), per row", time(w, n, 5_000) { rows(aotPosts, 10L) }, time(w, n, 5_000) { vm.call("rows", vmPosts, 10L) as Long }),
    Triple("decode a 200-post page, per page", time(w, n, 5) { decodeMany(page, 5L) }, time(w, n, 5) { vm.call("decodeMany", page, 5L) as Long }),
  )
  for ((name, aot, interp) in results) {
    check(aot.second == interp.second) { "$name: AOT ${aot.second} vs VM ${interp.second}" }
    println("$name: AOT ${"%.3f".format(aot.first)} µs, VM ${"%.3f".format(interp.first)} µs (×${"%.1f".format(interp.first / aot.first)}), checksum ${aot.second}")
  }
  println("cold first call (µs) AOT: ${coldAot.map { "%.0f".format(it) }} VM: ${coldVm.map { "%.0f".format(it) }}")
}
