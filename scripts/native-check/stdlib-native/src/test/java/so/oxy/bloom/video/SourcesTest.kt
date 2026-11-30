package so.oxy.bloom.video

import android.content.ContentResolver
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * A bundled video in a release build reaches the player as React Native names it in `res/raw`
 * (`Image.resolveAssetSource` gives `assets_videos_intro`, no scheme): media3 must open the
 * APK's resource, not a file of that name.
 */
@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [34])
class SourcesTest {
  private val context = RuntimeEnvironment.getApplication()

  @Test
  fun aBundledVideosNameIsItsResource() {
    val uri = playable(context, "assets_videos_intro")
    assertEquals(ContentResolver.SCHEME_ANDROID_RESOURCE, uri.scheme)
    assertEquals(context.packageName, uri.authority)
    val id = context.resources.getIdentifier("assets_videos_intro", "raw", context.packageName)
    assertEquals(listOf(id.toString()), uri.pathSegments)
  }

  @Test
  fun aUrlAndAFileStayWhatTheyAre() {
    assertEquals("https://example.com/a.mp4", playable(context, "https://example.com/a.mp4").toString())
    assertEquals("http://10.0.2.2:8081/assets/a.mp4", playable(context, "http://10.0.2.2:8081/assets/a.mp4").toString())
    assertEquals("file:///data/user/0/app/files/a.mp4", playable(context, "/data/user/0/app/files/a.mp4").toString())
  }
}
