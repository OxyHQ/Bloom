// ADR 0004 D4: lang-kotlin-1's JVM conformance programs, run with their own Bloom IR bound over
// them. The program's patchable store build is loaded with its IR as a patch (`BloomPatch.boot`),
// so every function the IR covers runs on the Bloom VM through its entry guard, and the
// unchanged harness checks the same TypeScript values it checks AOT.
//
//   [VM_LAZY=1] java … VmConformanceKt <harness class> <bindings class> <ir dir>
// VM_LAZY: the patch loaded `lazy`, each function linked at its first call. VM_BOOT=background:
// bound pending, then loaded on another thread (`BloomPatch.bootInBackground`); with VM_BREAK=1,
// a patch that does not load, so the harness must pass on the AOT code.
import so.oxy.bloom.vm.BloomHost
import so.oxy.bloom.vm.BloomPatch
import so.oxy.bloom.vm.VmPatch

fun main(args: Array<String>) {
  val (harness, bindings, dir) = args
  val host = Class.forName(bindings).getField("INSTANCE").get(null) as BloomHost
  val files = java.io.File(dir).listFiles { f -> f.name.endsWith(".blir") }!!.sortedBy { it.name }.map { it.readBytes() }
  // VM_BREAK=1 (with VM_BOOT=background): a patch that does not load; every call runs AOT.
  val broken = System.getenv("VM_BREAK") == "1"
  val modules = if (broken) files.map { it.copyOf(it.size / 2) } else files
  var background: java.util.concurrent.CompletableFuture<VmPatch>? = null
  val patch = if (System.getenv("VM_BOOT") == "background") {
    // Bound pending before its load, as a cold start's background boot binds it.
    val symbols = files.flatMap { b ->
      val m = so.oxy.bloom.vm.IrModule.decode(b)
      m.functions.filter { !it.has(so.oxy.bloom.vm.Flags.LOCAL) }.map { m.string(it.symbol) }
    }
    // Not joined: the harness's first patched calls wait for the load.
    val done = java.util.concurrent.CompletableFuture<VmPatch>()
    BloomPatch.bootInBackground(host, symbols, { modules }) { p, e ->
      if (p != null) done.complete(p) else done.completeExceptionally(e ?: IllegalStateException("no patch"))
    }
    background = done
    null
  } else {
    VmPatch.load(host, modules, lazy = System.getenv("VM_LAZY") == "1").also { BloomPatch.boot(it) }
  }
  fun report(p: VmPatch) {
    val bound = p.bindings.keys.count { host.slot(it) >= 0 }
    println("vm: ${p.bindings.size} IR bindings, $bound of ${host.slots} guarded functions bound to the VM")
  }
  if (patch != null) report(patch)
  try {
    Class.forName(harness).getMethod("main", Array<String>::class.java).invoke(null, arrayOf<String>())
  } catch (e: java.lang.reflect.InvocationTargetException) {
    throw e.targetException
  }
  // A background boot must have loaded: had it failed, the harness would have passed on AOT.
  background?.let { f ->
    try {
      report(f.get())
      if (broken) throw IllegalStateException("a broken patch loaded")
    } catch (e: java.util.concurrent.ExecutionException) {
      if (!broken) throw e.cause ?: e
      println("vm: the patch did not load (${e.cause?.javaClass?.simpleName}); every call ran AOT")
    }
  }
}
