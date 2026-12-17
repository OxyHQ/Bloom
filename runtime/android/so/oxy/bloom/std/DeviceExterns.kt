// `stdlib/Bloom/Device.bloom`'s externs for the kotlin-compose backend: Android, its release (`Build.VERSION.RELEASE`, "15") and
// the device's model (`Build.MODEL`, "Pixel 10 Pro"); no browser. The model a manufacturer gives as a code ("SM-S918B") is said as
// it is: it is descriptive, never the person's own name for the device.
package so.oxy.bloom.std

import android.os.Build

internal fun devicePlatform(): String = "android"

internal fun deviceOS(): String = "android"

internal fun deviceOSVersion(): String? = Build.VERSION.RELEASE?.takeIf { it.isNotBlank() }

internal fun deviceModel(): String? = Build.MODEL?.trim()?.takeIf { it.isNotEmpty() }

internal fun deviceBrowser(): String? = null

internal fun deviceBrowserVersion(): String? = null
