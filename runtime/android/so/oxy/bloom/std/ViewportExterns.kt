// `stdlib/Bloom/Viewport.bloom`'s externs for the kotlin-compose backend: a window 600 dp wide or more is regular (Material's
// medium width class and up), read from the app's configuration. A touch screen is the Android's only pointer, so it is the width
// that decides. The size class is read when it is asked for; a rotation is seen the next time a view reads it.
package so.oxy.bloom.std

internal fun viewportRegular(): Boolean =
  BloomPlatform.context.resources.configuration.screenWidthDp >= 600

// Wide is the web's `lg` (1024): 1024 dp, which a tablet in landscape reaches.
internal fun viewportWide(): Boolean =
  BloomPlatform.context.resources.configuration.screenWidthDp >= 1024

// A window at least `width` dp wide: the web's `min-width` query for a layout's own threshold (AppShell's capacity collapse).
internal fun viewportFits(width: Double): Boolean =
  BloomPlatform.context.resources.configuration.screenWidthDp >= width

@Suppress("UNUSED_PARAMETER")
internal fun observeViewport(onChange: () -> Unit) {}
