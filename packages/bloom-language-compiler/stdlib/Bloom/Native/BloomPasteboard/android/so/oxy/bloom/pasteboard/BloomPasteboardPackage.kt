// Bloom's pasteboard (ADR 0004): the Android side of
// `extern native "BloomPasteboard"` (stdlib/Bloom/Pasteboard.bloom).
package so.oxy.bloom.pasteboard

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers [BloomPasteboardModule] as a TurboModule (autolinked by `bloom build android`). */
class BloomPasteboardPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    if (name == NativeBloomPasteboardSpec.NAME) BloomPasteboardModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
      NativeBloomPasteboardSpec.NAME to
        ReactModuleInfo(
          NativeBloomPasteboardSpec.NAME,
          BloomPasteboardModule::class.java.name,
          false, // canOverrideExistingModule
          false, // needsEagerInit
          false, // isCxxModule
          true, // isTurboModule
        )
    )
  }
}
