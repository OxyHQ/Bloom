// `ImageManipulator`'s geometry (ImageManipulator.bloom): what one action leaves an image at, the same on every platform (the web's
// `nextFrame` in image-manipulator.ts, iOS's `ImageGeometry.next`). No Android: the JVM conformance runs it as it is
// (tests/jvm/ImageGeometryConformance.kt, against runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt).
package so.oxy.bloom.std

/** Where an action puts the image: its new size, and for a crop the rectangle it keeps of the image before it. */
internal data class ImageFrame(
  val width: Int,
  val height: Int,
  val cropX: Int = 0,
  val cropY: Int = 0,
  val cropped: Boolean = false,
)

/** JS's `Math.round`: half rounds up (Kotlin's `round` rounds half to even). */
private fun jsRound(value: Double): Int = Math.floor(value + 0.5).toInt()

/**
 * The frame an action of `kind` (1 crop, 2 resize, 3 fit, 4 rotate, 5 flip) with its four `values` (-1 where one is not given) leaves
 * an image of `width` by `height` at. A crop keeps what of its rectangle is inside the image, and throws when none is.
 */
internal fun nextImageFrame(kind: Int, values: List<Double>, width: Int, height: Int): ImageFrame {
  val a = values.getOrElse(0) { -1.0 }
  val b = values.getOrElse(1) { -1.0 }
  val c = values.getOrElse(2) { -1.0 }
  val d = values.getOrElse(3) { -1.0 }
  return when (kind) {
    1 -> {
      val x0 = maxOf(0, jsRound(a))
      val y0 = maxOf(0, jsRound(b))
      val x1 = minOf(width, jsRound(a + c))
      val y1 = minOf(height, jsRound(b + d))
      if (x1 <= x0 || y1 <= y0) throw IllegalArgumentException("the crop is outside the image")
      ImageFrame(x1 - x0, y1 - y0, x0, y0, cropped = true)
    }
    2 -> {
      if (a <= 0 && b <= 0) return ImageFrame(width, height)
      val w = if (a > 0) a else width * b / height
      val h = if (b > 0) b else height * a / width
      ImageFrame(maxOf(1, jsRound(w)), maxOf(1, jsRound(h)))
    }
    3 -> {
      val longest = maxOf(width, height)
      if (a <= 0 || longest <= a) return ImageFrame(width, height)
      val scale = a / longest
      ImageFrame(maxOf(1, jsRound(width * scale)), maxOf(1, jsRound(height * scale)))
    }
    4 -> {
      val turn = ((a % 360) + 360) % 360
      when (turn) {
        0.0, 180.0 -> ImageFrame(width, height)
        90.0, 270.0 -> ImageFrame(height, width)
        else -> {
          val radians = turn * Math.PI / 180
          val cos = Math.abs(Math.cos(radians))
          val sin = Math.abs(Math.sin(radians))
          ImageFrame(maxOf(1, jsRound(width * cos + height * sin)), maxOf(1, jsRound(width * sin + height * cos)))
        }
      }
    }
    else -> ImageFrame(width, height)
  }
}
