package so.oxy.bloom

import android.os.Build
import com.facebook.react.uimanager.ViewManager

internal object PredictiveBackManagers {
  fun create(): List<ViewManager<*, *>> = buildList {
    add(PredictiveBackHostManager())
    if (Build.VERSION.SDK_INT >= 34) add(PredictiveOverlayBackManager())
  }
}
