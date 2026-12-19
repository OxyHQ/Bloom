// `stdlib/Bloom/Device.bloom`'s externs for the kotlin-compose backend: Android, its release (`Build.VERSION.RELEASE`, "15") and
// the device's model (`Build.MODEL`, "Pixel 10 Pro"); no browser. The model a manufacturer gives as a code ("SM-S918B") is said as
// it is: it is descriptive, never the person's own name for the device.
package so.oxy.bloom.std

import android.os.Build
import android.provider.Settings

internal fun devicePlatform(): String = "android"

internal fun deviceOS(): String = "android"

internal fun deviceOSVersion(): String? = Build.VERSION.RELEASE?.takeIf { it.isNotBlank() }

internal fun deviceModel(): String? = Build.MODEL?.trim()?.takeIf { it.isNotEmpty() }

/**
 * The name the person gave the phone ("Nate's Pixel"): the system's device name (`Settings.Global.DEVICE_NAME`, Android 7.1+), else
 * the Bluetooth name the settings keep (`bluetooth_name`, read with no permission), else the model. Nothing here asks a permission.
 */
internal fun deviceName(): String? {
  val resolver = runCatching { BloomPlatform.context.contentResolver }.getOrNull()
  val named = resolver?.let { r ->
    runCatching { Settings.Global.getString(r, Settings.Global.DEVICE_NAME) }.getOrNull()?.trim()?.takeIf { it.isNotEmpty() }
      ?: runCatching { Settings.Secure.getString(r, "bluetooth_name") }.getOrNull()?.trim()?.takeIf { it.isNotEmpty() }
  }
  return named ?: deviceModel()
}

internal fun deviceBrowser(): String? = null

internal fun deviceBrowserVersion(): String? = null
