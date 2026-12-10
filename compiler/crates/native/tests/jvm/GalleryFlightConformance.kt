// The media viewer's flight on Kotlin (runtime/android/so/oxy/bloom/ui/GalleryFlight.kt) against the DOM's `galleryFrame`
// (runtime/web/src/gallery.ts, whose gallery.test.ts reads the same frames): at 0 the picture covers the thumbnail it was
// opened from and is clipped to it at its corner, at 1 it is where the drag has it, unclipped. Run by
// scripts/gallery-flight-conformance.sh.
import so.oxy.bloom.ui.GalleryFlightFrame
import so.oxy.bloom.ui.GalleryFlightSource
import so.oxy.bloom.ui.galleryFlightFrame
import kotlin.math.abs

private var failed = 0
private var cases = 0

private fun expect(name: String, got: GalleryFlightFrame, want: GalleryFlightFrame) {
  cases++
  val close = { a: Float, b: Float -> abs(a - b) < 0.01f }
  val same = close(got.x, want.x) && close(got.y, want.y) && close(got.scale, want.scale) && got.clipped == want.clipped &&
    (!want.clipped || (close(got.clipLeft, want.clipLeft) && close(got.clipTop, want.clipTop) && close(got.clipRadius, want.clipRadius)))
  if (!same) {
    failed++
    println("gallery-flight-conformance: $name: got $got, gallery.ts draws $want")
  }
}

fun main() {
  // A 200 by 100 thumbnail 100 in and 400 down, the 3:2 picture fitted at 900 by 600 in a 1024 by 768 window, at a 15 corner:
  // covering it (200 / 900), clipped to its 2:1 band (75 off the top and bottom), the corner 15 on screen (67.5 in its px).
  val thumb = GalleryFlightSource(100f, 400f, 200f, 100f)
  expect(
    "the thumbnail",
    galleryFlightFrame(1024f, 768f, 900f, 600f, thumb, 15f, false, 0f),
    GalleryFlightFrame(-312f, 66f, 200f / 900f, clipped = true, clipLeft = 62f, clipTop = 159f, clipRadius = 67.5f),
  )
  expect(
    "landed",
    galleryFlightFrame(1024f, 768f, 900f, 600f, thumb, 15f, false, 1f),
    GalleryFlightFrame(0f, 0f, 1f),
  )
  // Halfway: the offset and the scale halfway, the band half open, the corner halfway on screen (15 both ends: 15 / scale).
  val s = 200f / 900f + (1f - 200f / 900f) * 0.5f
  expect(
    "halfway",
    galleryFlightFrame(1024f, 768f, 900f, 600f, thumb, 15f, false, 0.5f),
    GalleryFlightFrame(-156f, 33f, s, clipped = true, clipLeft = 62f, clipTop = 84f + 37.5f, clipRadius = 15f / s),
  )
  // A close from a drag lands on the thumbnail all the same.
  expect(
    "dragged, home",
    galleryFlightFrame(1024f, 768f, 900f, 600f, thumb, 15f, false, 0f, dragY = 120f, dragScale = 0.7f),
    GalleryFlightFrame(-312f, 66f, 200f / 900f, clipped = true, clipLeft = 62f, clipTop = 159f, clipRadius = 67.5f),
  )
  // An avatar: a 90 circle into a 360 square in a 400 by 800 window, a circle all the way.
  val avatar = GalleryFlightSource(20f, 100f, 90f, 90f)
  expect(
    "an avatar",
    galleryFlightFrame(400f, 800f, 360f, 360f, avatar, 0f, true, 0f),
    GalleryFlightFrame(-135f, -255f, 0.25f, clipped = true, clipLeft = 20f, clipTop = 220f, clipRadius = 180f),
  )
  expect(
    "an avatar halfway",
    galleryFlightFrame(400f, 800f, 360f, 360f, avatar, 0f, true, 0.5f),
    GalleryFlightFrame(-67.5f, -127.5f, 0.625f, clipped = true, clipLeft = 20f, clipTop = 220f, clipRadius = 180f),
  )
  // A 3:2 picture fitted in its square thumbnail (`contain`): scaled to fit it, nothing clipped off.
  expect(
    "contained",
    galleryFlightFrame(400f, 800f, 360f, 240f, GalleryFlightSource(0f, 0f, 90f, 90f, contain = true), 0f, false, 0f),
    GalleryFlightFrame(-155f, -355f, 0.25f, clipped = true, clipLeft = 20f, clipTop = 280f, clipRadius = 0f),
  )
  // No thumbnail: at the centre from the fallback scale, the drag at the far end.
  expect(
    "no thumbnail",
    galleryFlightFrame(400f, 800f, 360f, 360f, null, 12f, false, 0.5f, dragX = 40f, dragY = 80f, dragScale = 0.8f, fallbackScale = 0.5f),
    GalleryFlightFrame(20f, 40f, 0.65f),
  )
  if (failed > 0) {
    println("gallery-flight-conformance: $failed of $cases cases differ")
    kotlin.system.exitProcess(1)
  }
  println("gallery-flight-conformance: $cases cases match gallery.ts")
}
