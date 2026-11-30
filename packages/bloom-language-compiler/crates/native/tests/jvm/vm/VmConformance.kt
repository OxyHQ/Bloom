// ADR 0004 D4: lang-kotlin-1's JVM conformance programs, run with their own Bloom IR bound over
// them. The program's patchable store build is loaded with its IR as a patch (`BloomPatch.boot`),
// so every function the IR covers runs on the Bloom VM through its entry guard, and the
// unchanged harness checks the same TypeScript values it checks AOT.
//
//   [VM_LAZY=1] java … VmConformanceKt <harness class> <bindings class> <ir dir>
// VM_LAZY: the patch loaded `lazy`, each function linked at its first call.
import so.oxy.bloom.vm.BloomHost
import so.oxy.bloom.vm.BloomPatch
import so.oxy.bloom.vm.VmPatch

fun main(args: Array<String>) {
  val (harness, bindings, dir) = args
  val host = Class.forName(bindings).getField("INSTANCE").get(null) as BloomHost
  val modules = java.io.File(dir).listFiles { f -> f.name.endsWith(".blir") }!!.sortedBy { it.name }.map { it.readBytes() }
  val patch = VmPatch.load(host, modules, lazy = System.getenv("VM_LAZY") == "1")
  BloomPatch.boot(patch)
  val bound = patch.bindings.keys.count { host.slot(it) >= 0 }
  println("vm: ${patch.bindings.size} IR bindings, $bound of ${host.slots} guarded functions bound to the VM")
  try {
    Class.forName(harness).getMethod("main", Array<String>::class.java).invoke(null, arrayOf<String>())
  } catch (e: java.lang.reflect.InvocationTargetException) {
    throw e.targetException
  }
}
