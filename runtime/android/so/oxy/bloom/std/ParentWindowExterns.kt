// `stdlib/Bloom/ParentWindow.bloom` for the kotlin-compose backend: an Android app has no parent window, so nothing frames it,
// nothing is heard and nothing is posted.
package so.oxy.bloom.std

internal fun parentWindowFramed(): Boolean = false

@Suppress("UNUSED_PARAMETER")
internal fun parentWindowListen(allowed: List<String>, onMessage: (String, String) -> Unit): () -> Unit = {}

@Suppress("UNUSED_PARAMETER")
internal fun parentWindowPost(origin: String, text: String): Boolean = false
