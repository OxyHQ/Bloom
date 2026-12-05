package so.oxy.bloom.glassmenu.backdrop

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ReadingEdgesTest {
  @Test fun masksOnlyTheForegroundAndReleasesDetachedEdges() {
    val edges = ReadingEdges()
    val topToolbar = Any()
    val bottomToolbar = Any()
    val image = Bitmap.createBitmap(30, 200, Bitmap.Config.ARGB_8888)
    val wallpaper = Color.rgb(233, 170, 49)
    fun render() {
      image.eraseColor(wallpaper)
      val canvas = Canvas(image)
      edges.draw(canvas) { canvas.drawColor(Color.BLACK) }
    }
    val top = Rect(0, 0, 30, 72)
    assertTrue(edges.set(topToolbar, false, top, 24, 1f))
    assertFalse(edges.set(topToolbar, false, top, 24, 1f))
    assertTrue(edges.set(bottomToolbar, true, Rect(0, 118, 30, 200), 24, 1f))
    render()
    assertEquals(wallpaper, image.getPixel(15, 30))
    assertEquals(wallpaper, image.getPixel(15, 160))
    assertEquals(Color.BLACK, image.getPixel(15, 97))
    assertTrue(Color.red(image.getPixel(15, 60)) in 65..160)
    assertTrue(Color.red(image.getPixel(15, 130)) in 65..160)
    assertTrue(edges.remove(topToolbar, false))
    render()
    assertEquals(Color.BLACK, image.getPixel(15, 30))
    assertEquals(wallpaper, image.getPixel(15, 160))
    image.recycle()
  }
}
