// How the runtime reads a file the platform names by a URL it alone can open: an Android `content:` URL (a picked document or photo). The host sets it as the
// app starts (`BloomPlatform.install`, Platform.kt); a `file:` URL needs none. Plain Kotlin: the standard library's upload (HttpExterns.kt) reads it on the JVM too.
package so.oxy.bloom.std

object BloomFiles {
  @Volatile
  var contentOpener: ((url: String) -> java.io.InputStream?)? = null

  /**
   * Where a file the person keeps is written (`HTTPClient.download`): Android asks where to save it (the Storage Access Framework's
   * `ACTION_CREATE_DOCUMENT`, named and typed) and opens it; `null` when they back out. Unset (the JVM, a test): nowhere to save.
   */
  @Volatile
  var documentWriter: (suspend (name: String, mimeType: String) -> java.io.OutputStream?)? = null

  /** The folder a download is held in until it is saved: the app's cache on Android, the JVM's temporary folder otherwise. */
  @Volatile
  var cacheDir: (() -> java.io.File)? = null
}
