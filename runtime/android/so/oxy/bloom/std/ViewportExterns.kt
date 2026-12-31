// `stdlib/Bloom/Viewport.bloom`'s externs for the kotlin-compose backend: a window 600 dp wide or more is regular (Material's
// medium width class and up). A touch screen is the Android's only pointer, so it is the width that decides. The width is the
// window's ([BloomWindow], the activity's configuration as the app's root composes with it), so the first frame is right for the
// window the app is in, and a rotation, split screen or a resized window crosses a threshold in the frame it arrives.
package so.oxy.bloom.std

internal fun viewportRegular(): Boolean = BloomWindow.widthDp >= 600

// Wide is the web's `lg` (1024): 1024 dp, which a tablet in landscape reaches.
internal fun viewportWide(): Boolean = BloomWindow.widthDp >= 1024

// A window at least `width` dp wide: the web's `min-width` query for a layout's own threshold (AppShell's capacity collapse).
internal fun viewportFits(width: Double): Boolean = BloomWindow.widthDp >= width

// Screen height follows configuration changes independently of IME and toolbar insets.
internal fun viewportFitsHeight(height: Double): Boolean = BloomWindow.heightDp >= height

// A TV (`BloomWindow.tv`): the D-pad drives the app from across the room (docs/tv.mdx).
internal fun viewportTv(): Boolean = BloomWindow.tv

internal fun observeViewport(onChange: () -> Unit) = BloomWindow.observe(onChange)
