// A shared view's move on Kotlin (runtime/android/so/oxy/bloom/ui/SharedFlight.kt) against the DOM's `sharedFrame`
// (runtime/web/src/shared-element.ts, whose shared-element.test.ts reads the same frames): with no media the view covers the box it leaves;
// with media its frame goes from where the view that leaves drew it (a video whole in a card) to where the one that comes draws it (filling a
// reel), the fit changing on the move's curve. Run by scripts/shared-flight-conformance.sh.
import so.oxy.bloom.ui.SharedFlightFrame
import so.oxy.bloom.ui.SharedRect
import so.oxy.bloom.ui.sharedFittedFrame
import so.oxy.bloom.ui.sharedFlightFrame
import kotlin.math.abs

private var failed = 0
private var cases = 0

private fun close(a: Float, b: Float) = abs(a - b) < 0.01f

private fun expect(name: String, ok: Boolean, got: Any) {
  cases++
  if (!ok) {
    failed++
    println("shared-flight-conformance: $name: got $got")
  }
}

private fun same(a: SharedFlightFrame, b: SharedFlightFrame) = close(a.left, b.left) && close(a.top, b.top) && close(a.scale, b.scale) &&
  close(a.clip.x, b.clip.x) && close(a.clip.y, b.clip.y) && close(a.clip.width, b.clip.width) && close(a.clip.height, b.clip.height) &&
  close(a.radius, b.radius)

fun main() {
  // No media: a 100 square at (100, 400) into a 400 square at the origin covers it, a quarter of its size (the DOM's FLIP test).
  val square = sharedFlightFrame(SharedRect(100f, 400f, 100f, 100f), SharedRect(0f, 0f, 400f, 400f), null, null, 0f, 0f, 0f)
  expect("the square it leaves", same(square, SharedFlightFrame(100f, 400f, 0.25f, SharedRect(100f, 400f, 100f, 100f), 0f)), square)

  // A 9:16 video whole in a post's card (contain) into a reel filling a 395 by 779 window (cover), as shared-element.test.ts.
  val card = SharedRect(11f, 272f, 236f, 420f)
  val reel = SharedRect(0f, 0f, 395f, 779f)
  val inCard = sharedFittedFrame(card, 900f, 1600f, cover = false)
  val inReel = sharedFittedFrame(reel, 900f, 1600f, cover = true)
  expect("contain", close(inCard.width, 236f) && close(inCard.height, 236f * 16f / 9f), inCard)
  expect("cover", close(inReel.height, 779f) && close(inReel.x, (395f - 779f * 9f / 16f) / 2f), inReel)
  fun landed(t: Float): SharedRect {
    val f = sharedFlightFrame(card, reel, inCard, inReel, 15f, 0f, t)
    return SharedRect(f.left + (inReel.x - reel.x) * f.scale, f.top + (inReel.y - reel.y) * f.scale, inReel.width * f.scale, inReel.height * f.scale)
  }
  val first = landed(0f)
  expect(
    "the card's own picture first",
    close(first.x, inCard.x) && close(first.y, inCard.y) && close(first.width, inCard.width) && close(first.height, inCard.height),
    first,
  )
  val f0 = sharedFlightFrame(card, reel, inCard, inReel, 15f, 0f, 0f)
  expect("clipped to the card at its corner", f0.clip == card && close(f0.radius, 15f), f0)
  val mid = landed(0.5f)
  expect("halfway from contain to cover", close(mid.width, (inCard.width + inReel.width) / 2f) && close(mid.x, (inCard.x + inReel.x) / 2f), mid)
  val end = sharedFlightFrame(card, reel, inCard, inReel, 15f, 0f, 1f)
  expect("where it is", same(end, SharedFlightFrame(0f, 0f, 1f, reel, 0f)), end)
  if (failed > 0) {
    println("shared-flight-conformance: $failed of $cases cases differ")
    kotlin.system.exitProcess(1)
  }
  println("shared-flight-conformance: $cases cases match shared-element.ts")
}
