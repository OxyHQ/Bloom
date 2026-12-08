// Bloom's document picker (ADR 0004): the Android side of
// `extern native "BloomDocuments"` (stdlib/Bloom/Documents.bloom).
package so.oxy.bloom.documents

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Registers [BloomDocumentsModule] as a TurboModule (autolinked by `bloom build android`). */
class BloomDocumentsPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    if (name == NativeBloomDocumentsSpec.NAME) BloomDocumentsModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
      NativeBloomDocumentsSpec.NAME to
        ReactModuleInfo(
          NativeBloomDocumentsSpec.NAME,
          BloomDocumentsModule::class.java.name,
          false, // canOverrideExistingModule
          false, // needsEagerInit
          false, // isCxxModule
          true, // isTurboModule
        )
    )
  }
}
