// ADR 0004 D4, Bloom Updates: #1153's bench (crates/ir/tests/fixtures/VMBench) and the VM's
// microbenchmarks (tests/jvm/vm/micro) on the production Bloom VM, one package (`VMBench`:
// modules Screen and Micro). Each workload runs three ways:
//   - AOT: the Kotlin backend's code, no patch bound;
//   - VM: the patch's own entry (`VmPatch.call`);
//   - guard: the AOT entry with the patch bound, as an app calls it (the guard enters the VM).
// Every way must give the same checksum. Medians of `n` samples after warm-up, microseconds per
// operation, as #1153's VMBench.kt measured them. The JVM runs `main`; the bench APK calls `runBench`.
import bloom.vmbench.micro.callLoop
import bloom.vmbench.micro.fieldLoop
import bloom.vmbench.micro.makeLoop
import bloom.vmbench.micro.sumLoop
import bloom.vmbench.screen.decodeMany
import bloom.vmbench.screen.makePosts
import bloom.vmbench.screen.rows
import bloom.vmbench.screen.toggles
import bloom.vmbench.vm.BloomVmBindings
import so.oxy.bloom.vm.BloomPatch
import so.oxy.bloom.vm.VmPatch

private fun median(warm: Int, samples: Int, units: Int, work: () -> Long): Pair<Double, Long> {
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

/** Runs every workload `rounds` times; each line of the results to `out`. */
fun runBench(modules: List<ByteArray>, page: String, rounds: Int, out: (String) -> Unit) {
  val t0 = System.nanoTime()
  val patch = VmPatch.load(BloomVmBindings, modules)
  val loadUs = (System.nanoTime() - t0) / 1000.0
  out("modules: ${modules.sumOf { it.size }} bytes, ${patch.bindings.size} bindings, verified, checked and quickened in ${"%.0f".format(loadUs)} µs (cold)")
  val posts = makePosts(500L)
  check(patch.call("Screen.makePosts", 500L) == posts) { "makePosts: the VM's posts differ from AOT's" }

  class Work(val name: String, val units: Int, val aot: () -> Long, val vm: () -> Long)
  val works = listOf(
    Work("micro: integer loop, per iteration", 100_000, { sumLoop(100_000L) }, { patch.call("Micro.sumLoop", 100_000L) as Long }),
    Work("micro: a call, per call", 100_000, { callLoop(100_000L) }, { patch.call("Micro.callLoop", 100_000L) as Long }),
    Work("micro: two field reads, per iteration", 100_000, { fieldLoop(100_000L) }, { patch.call("Micro.fieldLoop", 100_000L) as Long }),
    Work("micro: a struct built, per iteration", 100_000, { makeLoop(100_000L) }, { patch.call("Micro.makeLoop", 100_000L) as Long }),
    Work("toggle (setting + isOn + ==), per toggle", 10_000, { toggles(10_000L) }, { patch.call("Screen.toggles", 10_000L) as Long }),
    Work("feed row (liked + age), per row", 5_000, { rows(posts, 10L) }, { patch.call("Screen.rows", posts, 10L) as Long }),
    Work("decode a 200-post page, per page", 5, { decodeMany(page, 5L) }, { patch.call("Screen.decodeMany", page, 5L) as Long }),
  )
  val w = 30
  val n = 15
  for (round in 1..rounds) {
    out("round $round")
    for (work in works) {
      BloomPatch.unbind()
      val aot = median(w, n, work.units, work.aot)
      val vm = median(w, n, work.units, work.vm)
      BloomPatch.boot(patch)
      val guard = median(w, n, work.units, work.aot)
      BloomPatch.unbind()
      check(aot.second == vm.second && vm.second == guard.second) { "${work.name}: AOT ${aot.second}, VM ${vm.second}, guard ${guard.second}" }
      out(
        "  ${work.name}: AOT ${"%.3f".format(aot.first)} µs, VM ${"%.3f".format(vm.first)} µs (×${"%.1f".format(vm.first / aot.first)}), " +
          "through the guard ${"%.3f".format(guard.first)} µs; checksum ${aot.second}",
      )
    }
  }
}

//   java … VMBenchKt <ir dir: Screen.blir, Micro.blir> <page200.json> [rounds]
fun main(args: Array<String>) {
  val modules = listOf("Micro.blir", "Screen.blir").map { java.io.File(args[0], it).readBytes() }
  runBench(modules, java.io.File(args[1]).readText(), args.getOrNull(2)?.toInt() ?: 3) { println(it) }
}
