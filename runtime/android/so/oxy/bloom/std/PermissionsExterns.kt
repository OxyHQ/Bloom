// `stdlib/Bloom/Permissions.bloom`'s externs for the kotlin-compose backend: the runtime permissions of Android, asked through the
// activity the build writes (`BloomResults`). A permission the person has not been asked is `undetermined`; one they declined and
// can be asked again is `denied`; one the system will no longer show a prompt for (they chose "don't ask again", or the app
// never declared it in its manifest) is `blocked`, which only the system's settings change. What was asked is remembered by the
// app (a preference), as Android has no call for "never asked".
package so.oxy.bloom.std

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

/** The Android permissions behind each of the library's: any of a group's is enough for `location`, all for the rest. */
private fun androidNames(name: String): List<String> = when (name) {
  "camera" -> listOf(Manifest.permission.CAMERA)
  "microphone" -> listOf(Manifest.permission.RECORD_AUDIO)
  "photos" ->
    if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.READ_MEDIA_IMAGES)
    else listOf(Manifest.permission.READ_EXTERNAL_STORAGE)
  // Only what the manifest declares: an app that asks for the approximate location alone (`.approximateLocation`) declares
  // ACCESS_COARSE_LOCATION only, and Android refuses, unasked, a permission the manifest does not name.
  "location" -> declared(listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
  "contacts" -> listOf(Manifest.permission.READ_CONTACTS)
  "calendar" -> listOf(Manifest.permission.READ_CALENDAR)
  "notifications" -> if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList()
  else -> emptyList()
}

/** Of `names`, those the app's manifest declares (`<uses-permission>`). */
private fun declared(names: List<String>): List<String> {
  val context = BloomPlatform.context
  val requested = runCatching {
    context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions
  }.getOrNull()?.toSet() ?: return names
  return names.filter { it in requested }
}

private val asked
  get() = BloomPlatform.context.getSharedPreferences("bloom.permissions", Context.MODE_PRIVATE)

private fun granted(names: List<String>, any: Boolean): Boolean {
  if (names.isEmpty()) return true
  val context = BloomPlatform.context
  val ok = names.map { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
  return if (any) ok.any { it } else ok.all { it }
}

internal fun permissionState(name: String): String {
  val names = androidNames(name)
  if (granted(names, any = name == "location")) return "granted"
  if (!asked.getBoolean(name, false)) return "undetermined"
  // Asked before and not granted: the system shows its prompt again only while `shouldShowRequestPermissionRationale` holds.
  val host = BloomResults.current ?: return "denied"
  return if (names.any { host.shouldShowRequestPermissionRationale(it) }) "denied" else "blocked"
}

internal suspend fun permissionStatus(name: String): String = permissionState(name)

internal suspend fun permissionRequest(name: String): String {
  val before = permissionState(name)
  if (before == "granted" || before == "blocked") return before
  val names = androidNames(name)
  BloomResults.askPermissions(names.toTypedArray())
  asked.edit().putBoolean(name, true).apply()
  return permissionState(name)
}

/** The app's own page in the system's settings, where a blocked permission can be allowed. */
internal suspend fun permissionOpenSettings() {
  val context = BloomPlatform.context
  val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  context.startActivity(intent)
}
