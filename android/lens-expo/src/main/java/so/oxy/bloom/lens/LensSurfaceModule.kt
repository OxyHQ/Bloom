package so.oxy.bloom.lens

import android.content.Context
import android.graphics.Color
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import so.oxy.bloom.glassmenu.GlassMenuAndroidView
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigProps
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.glassmenu.records.toEngine

/** A non-interactive material in the layout tree, sharing the menu's resting renderer and stills. */
class LensSurfaceView(context: Context, appContext: AppContext) : GlassMenuAndroidView(context, appContext) {
  override val paintOnly: Boolean get() = true
}

class LensSurfaceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BloomLensSurface")

    View(LensSurfaceView::class) {
      Prop("backdrop") { view: LensSurfaceView, color: Color ->
        view.restBackdrop = color.toArgb()
      }
      Prop("backdropUnderlayId") { view: LensSurfaceView, id: Int? ->
        view.backdropUnderlayId = id
      }
      Prop("backdropTargetId") { view: LensSurfaceView, id: Int? ->
        view.backdropTargetId = id
      }
      Prop("cornerRadius") { view: LensSurfaceView, radius: Float? ->
        view.cornerRadius = radius
      }
      Prop("corners") { view: LensSurfaceView, corners: List<Float>? ->
        view.physicalCorners = corners
      }
      Prop("colorScheme") { view: LensSurfaceView, value: String? ->
        view.colorScheme = value ?: "auto"
      }
      Prop("triggerConfig") { view: LensSurfaceView, value: GlassTriggerConfigProps? ->
        view.triggerConfig = value?.toEngine() ?: GlassTriggerConfigRecord()
      }
    }
  }
}
