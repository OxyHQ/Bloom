package so.oxy.bloom.lens

import android.graphics.Color
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Presents the existing, measured sheet and trigger using the menu's matched glass transition. */
class GlassSheetMorphModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BloomGlassSheetMorph")
    Constant("interactiveBack") { android.os.Build.VERSION.SDK_INT >= 34 }
    View(GlassSheetMorphView::class) {
      Events("onSheetBackRequest", "onSheetCaptured", "onSheetProgress", "onSheetSettled", "onSheetUnavailable")
      Prop("backEnabled") { view: GlassSheetMorphView, enabled: Boolean -> view.backEnabled = enabled }
      Prop("cancelBackToken") { view: GlassSheetMorphView, _: Int -> view.transition.cancelBackProgress() }
      Prop("sourceTag") { view: GlassSheetMorphView, tag: Int -> view.sourceTag = tag }
      Prop("targetTag") { view: GlassSheetMorphView, tag: Int -> view.targetTag = tag }
      Prop("expanded") { view: GlassSheetMorphView, expanded: Boolean -> view.transition.expanded = expanded }
      Prop("dark") { view: GlassSheetMorphView, dark: Boolean -> view.transition.dark = dark }
      Prop("radius") { view: GlassSheetMorphView, value: Float -> view.transition.radius = value }
      Prop("originTint") { view: GlassSheetMorphView, color: Color -> view.transition.originTint = color }
      Prop("sheetTint") { view: GlassSheetMorphView, color: Color -> view.transition.sheetTint = color }
      OnViewDidUpdateProps { view: GlassSheetMorphView -> view.prepare() }
    }
  }
}
