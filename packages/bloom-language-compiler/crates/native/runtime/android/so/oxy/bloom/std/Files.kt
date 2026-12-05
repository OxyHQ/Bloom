// How the runtime reads a file the platform names by a URL it alone can open: an Android `content:` URL (a picked document or photo). The host sets it as the
// app starts (`BloomPlatform.install`, Platform.kt); a `file:` URL needs none. Plain Kotlin: the standard library's upload (HttpExterns.kt) reads it on the JVM too.
package so.oxy.bloom.std

object BloomFiles {
  @Volatile
  var contentOpener: ((url: String) -> java.io.InputStream?)? = null
}
