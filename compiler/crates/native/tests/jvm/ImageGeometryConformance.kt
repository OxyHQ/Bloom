// The runtime's image geometry (ImageGeometry.kt, `ImageManipulator`'s, no Android) against the cases every platform reads
// (runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt, the TS runtime's `nextFrame` answers): what one action leaves an image at.
import so.oxy.bloom.std.nextImageFrame

private var failures = 0

fun main(args: Array<String>) {
  val lines = java.io.File(args[0]).readLines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
  for (line in lines) {
    val (action, size, expected) = line.split("|").map { part -> part.trim().split(Regex("\\s+")) }
    val kind = action[0].toInt()
    val values = action.drop(1).map { it.toDouble() }
    val got = try {
      val frame = nextImageFrame(kind, values, size[0].toInt(), size[1].toInt())
      val parts = mutableListOf(frame.width, frame.height)
      if (frame.cropped) parts += listOf(frame.cropX, frame.cropY, frame.width, frame.height)
      parts.joinToString(" ")
    } catch (error: IllegalArgumentException) {
      "throws"
    }
    val want = expected.joinToString(" ")
    if (got != want) {
      failures++
      println("FAIL $line: got $got")
    }
  }
  if (failures > 0 || lines.isEmpty()) {
    println("image-geometry: $failures failure(s) of ${lines.size}")
    kotlin.system.exitProcess(1)
  }
  println("image-geometry: all ${lines.size} cases pass")
}
