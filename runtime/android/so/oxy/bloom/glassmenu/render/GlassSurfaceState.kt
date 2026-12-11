package so.oxy.bloom.glassmenu.render

import android.graphics.RectF
import so.oxy.bloom.glassmenu.field.GlassShapes
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord

class GlassSurfaceState {
  val incoming = RectF()
  val captureBounds = RectF()
  var lockedFieldStep = 0f
  var radiusX = 0f
  var radiusY = 0f
  // Physical corners, clockwise by row. The usual uniform or elliptical shape needs no array.
  var physicalCorners: List<Float>? = null
  val source = RectF()
  var hasSource = false
  var sourceRadius = 0f
  var smoothing = 0f
  var lensHeight = 0f
  var lensAmount = 0f
  var materialProgress = 0f
  var surfaceOpacity = 1f
  var dark = true
  var pressX = 0f
  var pressY = 0f
  var pressRadius = 1f
  var poolGain = 0f
  var pressLift = 0f
  var rimLift = 0f
  var refractionScale = 1f
  // Magnification of the content about the shape's centre (1 = none). A convex lens uses a value above 1.
  var magnify = 1f
  // Width of the refraction band in dp. 0 = the default band (min(extent * 0.25, 20 dp)). The menu never sets it.
  var lensBand = 0f
  // How far the modal scrim under this glass has faded in (0 to 1): a sheet's or a dialog's panel lies over the scrim, which its own
  // window draws, while its glass samples the window behind; the renderer lays the scrim (its wash, blur and saturation) over what it samples,
  // as the web's panel reads the page through `.bl-backdrop`.
  var scrim = 0f
  // The trigger drawn as several shapes (a group of glasses), in its place: empty, the trigger is its one rect.
  val members = GlassShapes()
  var config = GlassMenuConfigRecord()
  var trigger = GlassTriggerConfigRecord()
}
