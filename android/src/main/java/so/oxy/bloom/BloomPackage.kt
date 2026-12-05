package so.oxy.bloom

import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager
import so.oxy.bloom.icons.BloomIconManager

class BloomPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(KeyboardContentModule(context), MemoryPressureModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf<ViewManager<*, *>>(BloomIconManager(), RecordingMeterManager()) +
      PredictiveBackManagers.create() + AvatarSurfaceManager() + TypingWaveManager() +
      (if (Build.VERSION.SDK_INT >= 31) listOf(ComposerLightManager(), CrossWindowBlurManager(), ProgressiveBlurMaskManager(), ProgressiveSiblingBlurManager(), ReadingContentManager()) else emptyList()) +
      if (Build.VERSION.SDK_INT >= 34) listOf(DrawerBackManager()) else emptyList()
}
