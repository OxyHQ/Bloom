// `stdlib/Bloom/Bundle.bloom`'s externs for the kotlin-compose backend: `Bundle.main.version` and
// `.build` are what the app's own manifest holds, `versionName` and `versionCode`, which the build
// writes from `App(version:, build:)`: one declaration, read where the app is written.
package so.oxy.bloom.std

import android.content.pm.PackageInfo
import android.os.Build

private val info: PackageInfo
  get() = BloomPlatform.context.let { it.packageManager.getPackageInfo(it.packageName, 0) }

internal fun bundleVersion(): String = info.versionName ?: "0.0.0"

internal fun bundleBuild(): Long =
  if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
