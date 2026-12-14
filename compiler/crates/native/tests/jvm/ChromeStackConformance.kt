// The top chrome stack's derivation on Kotlin (runtime/android/so/oxy/bloom/ui/ChromeStack.kt, no Compose) held to the shared cases
// (runtime/conformance/chrome-stack.cases), the same lines the web's `chromeStackState` and iOS's `bloomChromeStackState` pass. Run by
// scripts/chrome-stack-conformance.sh, which hands it the cases' path.
import so.oxy.bloom.ui.StackEdge
import so.oxy.bloom.ui.StackInput
import so.oxy.bloom.ui.StackMember
import so.oxy.bloom.ui.StackToolbar
import so.oxy.bloom.ui.chromeStackState

/** `flow:height:shown:folded`, several apart with `,`; `-` for none (and a flow of `-`: not laid out). */
private fun members(text: String): List<StackMember> =
  if (text == "-") emptyList()
  else text.split(",").map { m ->
    val (flow, height, shown, folded) = m.split(":")
    StackMember(if (flow == "-") null else flow.toFloat(), height.toFloat(), shown == "1", folded == "1")
  }

fun main(args: Array<String>) {
  val path = args.firstOrNull() ?: "runtime/conformance/chrome-stack.cases"
  val lines = java.io.File(path).readLines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
  var failed = 0
  for (line in lines) {
    val parts = line.split("|").map { it.trim() }
    require(parts.size == 5) { "chrome-stack-conformance: a case is five fields apart with `|`: $line" }
    val (name, head, pinned, content, want) = parts
    val (toolbar, edge, foot, offset) = head.split(" ")
    val input = StackInput(
      toolbar = StackToolbar.valueOf(toolbar),
      edge = StackEdge.valueOf(edge),
      foot = foot.toFloat(),
      offset = offset.toFloat(),
      members = members(pinned),
      content = members(content),
    )
    val state = chromeStackState(input)
    val got = listOf(state.live.toFloat(), state.stuck, state.fill, state.edge, state.memberFill, state.hairline, state.height, state.line)
    val expected = want.split(" ").map { it.toFloat() }
    if (got.size != expected.size || got.zip(expected).any { (a, b) -> kotlin.math.abs(a - b) > 1e-4f }) {
      failed++
      println("chrome-stack-conformance: $name: got ${got.joinToString(" ")}, the cases say $want")
    }
  }
  println("chrome-stack-conformance: ${lines.size - failed} of ${lines.size} as the shared cases")
  if (lines.isEmpty() || failed > 0) kotlin.system.exitProcess(1)
}
