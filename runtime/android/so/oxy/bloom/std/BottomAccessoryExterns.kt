// `stdlib/Bloom/BottomAccessory.bloom`'s externs for the kotlin-compose backend: the view the app's bottom toolbar keeps above its
// island on every screen, handed to the toolbar's channel (`ShellAccessories`, BottomToolbar.kt), which `FloatingBottomBar` draws.
package so.oxy.bloom.std

import androidx.compose.runtime.Composable
import so.oxy.bloom.ui.ShellAccessories

internal fun bottomAccessoryShow(id: String, view: @Composable () -> Unit) {
  ShellAccessories.show(id, view)
}

internal fun bottomAccessoryHide(id: String) {
  ShellAccessories.hide(id)
}
