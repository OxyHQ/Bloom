package so.oxy.bloom.glassmenu.content

import android.content.Context
import android.graphics.Typeface
import android.view.View

/**
 * What the engine asks of the host that draws a menu, and a host may answer: the font a menu names, and the key a view carries
 * for a glass group (`nativeID` in React Native). With no answer a named font is the default's and no view has a key.
 */
object GlassHostHooks {
  /** The typeface the family names, or null for the engine's own. */
  @JvmField
  @Volatile
  var typeface: (context: Context, family: String) -> Typeface? = { _, _ -> null }

  /** The key a member of a glass group carries on its view, or null. */
  @JvmField
  @Volatile
  var groupKey: (view: View) -> String? = { null }
}
