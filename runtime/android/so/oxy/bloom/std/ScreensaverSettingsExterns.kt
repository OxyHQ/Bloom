// `stdlib/Bloom/ScreensaverSettings.bloom`'s externs for the kotlin-compose backend: the runtime's setting ([so.oxy.bloom.ui.BloomScreensaver]),
// which the in-app host reads, so `ScreensaverSettings.shared` and the host share one choice.
package so.oxy.bloom.std

import so.oxy.bloom.ui.BloomScreensaver

internal fun screensaverEnabled(): Boolean = BloomScreensaver.enabled

internal fun screensaverSetEnabled(enabled: Boolean) = BloomScreensaver.setEnabled(enabled)

internal fun observeScreensaverSettings(onChange: () -> Unit) {
  BloomScreensaver.observe(onChange)
}
