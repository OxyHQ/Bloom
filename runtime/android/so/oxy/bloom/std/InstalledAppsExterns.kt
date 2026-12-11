// `stdlib/Bloom/InstalledApps.bloom` for the kotlin-compose backend: whether the package manager knows another app, by its
// application id, and it is enabled. Android 11 and later answer only for the packages the manifest's `<queries>` names
// (`bloom.json`'s `queries`); any other is not found, so false.
package so.oxy.bloom.std

import android.content.pm.PackageManager
import android.os.Build

@Suppress("UNUSED_PARAMETER")
internal fun installedAppsHas(android: String, ios: String): Boolean {
  if (android.isEmpty()) return false
  val manager = BloomPlatform.context.packageManager
  return try {
    val info =
      if (Build.VERSION.SDK_INT >= 33) {
        manager.getApplicationInfo(android, PackageManager.ApplicationInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        manager.getApplicationInfo(android, 0)
      }
    info.enabled
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }
}
