package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf

/**
 * The route below the layout a view is drawn in: the child route in front, as the host resolves it
 * (the current path against the layout's directory). The host provides it around each layout it
 * draws; outside one (a preview, a test host) there is none.
 */
val LocalSlotContent = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }

/**
 * `Slot()`, expo-router's `<Slot />`: where a layout draws the route below it, with no navigator of
 * its own (no stack, no tabs). `VStack { SettingsHeader(); Slot() }` draws its header and, under it,
 * the child route in front. Outside a host it draws nothing.
 */
@Composable @androidx.compose.ui.UiComposable
fun Slot() {
  LocalSlotContent.current?.invoke()
}
