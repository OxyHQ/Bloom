package so.oxy.bloom

import android.graphics.Canvas
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager
import so.oxy.bloom.glassmenu.backdrop.ReadingContent
import so.oxy.bloom.glassmenu.backdrop.ReadingEdges

/** A normal Fabric screen container. Its background, input and semantics remain in place. */
internal class ReadingContentHost(context: ThemedReactContext) : ReactViewGroup(context), ReadingContent {
  override val readingEdges = ReadingEdges()
  override fun dispatchDraw(canvas: Canvas) {
    readingEdges.draw(canvas) { super.dispatchDraw(canvas) }
  }
}

internal class ReadingContentManager : ReactViewManager() {
  override fun getName() = "BloomReadingContentV1"
  override fun createViewInstance(context: ThemedReactContext): ReactViewGroup = ReadingContentHost(context)
}
