// `stdlib/Bloom/FileDrop.bloom`'s externs for the kotlin-compose backend: a phone's files come from the pickers, so the content is drawn
// as it is and takes no drop. Nor a paste: Compose's fields take a keyboard's or the clipboard's pictures (`Modifier.contentReceiver`)
// only when they are `TextFieldState` fields, and Bloom's draw a `TextFieldValue`.
package so.oxy.bloom.std

import androidx.compose.runtime.Composable

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun fileDropSurface(@Suppress("UNUSED_PARAMETER") onDrop: (List<String>) -> Unit, content: @Composable () -> Unit) {
  content()
}

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun filePasteSurface(@Suppress("UNUSED_PARAMETER") onPaste: (List<String>) -> Unit, content: @Composable () -> Unit) {
  content()
}
