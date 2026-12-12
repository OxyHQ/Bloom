// A shared view's move on Kotlin (runtime/android/so/oxy/bloom/ui/SharedFlight.kt) against the DOM's FLIP (`flipShared` in
// runtime/web/src/shared-element.ts, whose shared-element.test.ts reads the same first frame): at 0 the view covers the box it leaves,
// moved and scaled about its middle and clipped to it at its corner; at 1 it is where it is, whole. Run by scripts/shared-flight-conformance.sh.
import so.oxy.bloom.ui.SharedFlightFrame
import so.oxy.bloom.ui.sharedFlightFrame
import kotlin.math.abs

private var failed = 0
private var cases = 0

private fun expect(name: String, got: SharedFlightFrame, want: SharedFlightFrame) {
  cases++
  val close = { a: Float, b: Float -> abs(a - b) < 0.01f }
  val same = close(got.left, want.left) && close(got.top, want.top) && close(got.scale, want.scale) &&
    close(got.clipLeft, want.clipLeft) && close(got.clipTop, want.clipTop) && close(got.clipRight, want.clipRight) &&
    close(got.clipBottom, want.clipBottom) && close(got.radius, want.radius)
  if (!same) {
    failed++
    println("shared-flight-conformance: $name: got $got, shared-element.ts draws $want")
  }
}

fun main() {
  // A 100 square at (100, 400) opening into a 400 square at the origin (the DOM test's): a quarter of its size, its middle on (150, 450),
  // so its corner at (100, 400); a square into a square has no band to clip.
  expect(
    "the square it leaves",
    sharedFlightFrame(100f, 400f, 100f, 100f, 0f, 0f, 400f, 400f, 0f, 0f, 0f),
    SharedFlightFrame(100f, 400f, 0.25f, 0f, 0f, 400f, 400f, 0f),
  )
  expect(
    "where it is",
    sharedFlightFrame(100f, 400f, 100f, 100f, 0f, 0f, 400f, 400f, 0f, 0f, 1f),
    SharedFlightFrame(0f, 0f, 1f, 0f, 0f, 400f, 400f, 0f),
  )
  // A post's 9:16 card (236 by 420 at 11, 272, corner 15) into a reel filling a 395 by 779 window: covering the card (420 / 779 of the
  // reel's height is less than 236 / 395 of its width, so the width decides), the reel's band of the card's shape clipped, the corner 15
  // on screen.
  val cover = 236f / 395f
  val bandY = (779f - 420f / cover) / 2f
  expect(
    "a post's card into its reel",
    sharedFlightFrame(11f, 272f, 236f, 420f, 0f, 0f, 395f, 779f, 15f, 0f, 0f),
    SharedFlightFrame(11f + 118f - 395f * cover / 2f, 272f + 210f - 779f * cover / 2f, cover, 0f, bandY, 395f, 779f - bandY, 15f / cover),
  )
  // Halfway: the middle and the scale halfway, the band half open, the corner halfway on screen.
  val s = cover + (1f - cover) * 0.5f
  val cx = (11f + 118f + 197.5f) / 2f
  val cy = (272f + 210f + 389.5f) / 2f
  expect(
    "halfway",
    sharedFlightFrame(11f, 272f, 236f, 420f, 0f, 0f, 395f, 779f, 15f, 0f, 0.5f),
    SharedFlightFrame(cx - 395f * s / 2f, cy - 779f * s / 2f, s, 0f, bandY / 2f, 395f, 779f - bandY / 2f, 7.5f / s),
  )
  if (failed > 0) {
    println("shared-flight-conformance: $failed of $cases cases differ")
    kotlin.system.exitProcess(1)
  }
  println("shared-flight-conformance: $cases cases match shared-element.ts")
}
