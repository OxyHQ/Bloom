// Bloom's native video player: what a source string is to media3 (stdlib/Bloom/Video.bloom).
package so.oxy.bloom.video

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import java.io.File

/**
 * `source` as media3 opens it. A bundled video in a release build arrives as React Native
 * names it in the APK's `res/raw` (`assets_videos_intro`: no scheme, as `Image.resolveAssetSource`
 * gives it), which is its `android.resource` URI; a debug build's comes from Metro over HTTP.
 * Any other source without a scheme is a file path.
 */
internal fun playable(context: Context, source: String): Uri {
  val uri = Uri.parse(source)
  if (uri.scheme != null) return uri
  val raw = context.resources.getIdentifier(source, "raw", context.packageName)
  if (raw == 0) return Uri.fromFile(File(source))
  return Uri.Builder()
    .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
    .authority(context.packageName)
    .appendPath(raw.toString())
    .build()
}
