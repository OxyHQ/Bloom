// The runtime's image sources (ImageSources.kt) against Bloom's `isImageUrl` and Avatar's
// resolution (src/image-resolver, src/avatar/Avatar.tsx): a URL loads as it is, an id goes through
// the app's resolver at its variant, and an id with no resolver (or no URL) is no picture.
import so.oxy.bloom.ui.ImageResolver
import so.oxy.bloom.ui.isImageUrl
import so.oxy.bloom.ui.registerImageResolver
import so.oxy.bloom.ui.resolveImageSource

private var failures = 0

private fun check(what: String, actual: Any?, expected: Any?) {
  if (actual != expected) {
    failures++
    println("FAIL $what: got $actual, expected $expected")
  }
}

fun main() {
  // Bloom's isImageUrl, case for case (src/image-resolver/is-image-url.ts).
  for (url in listOf("http://a/b.png", "https://cloud.oxy.so/x", "data:image/png;base64,AA", "blob:x", "file:///a.png", "/img/cover.jpg")) {
    check("isImageUrl($url)", isImageUrl(url), true)
  }
  for (id in listOf("01a12807-b5bf-78af-bd28-7a1879b0a032", "6a3836d5272930c46a784c56", "img/cover.jpg", "")) {
    check("isImageUrl($id)", isImageUrl(id), false)
  }
  val id = "01a12807-b5bf-78af-bd28-7a1879b0a032"
  // No resolver: an id is no picture; a URL and an empty source pass through.
  registerImageResolver(null)
  check("no resolver, id", resolveImageSource(id, "thumb"), "")
  check("no resolver, url", resolveImageSource("https://x/y.png"), "https://x/y.png")
  check("no resolver, empty", resolveImageSource(""), "")
  // Oxy's resolver (getFileDownloadUrl): the variant reaches it; none is the full image.
  registerImageResolver(ImageResolver { fileId, variant ->
    if (variant == null) "https://cloud.oxy.so/$fileId" else "https://cloud.oxy.so/$fileId?variant=$variant"
  })
  check("id at thumb", resolveImageSource(id, "thumb"), "https://cloud.oxy.so/$id?variant=thumb")
  check("id full", resolveImageSource(id), "https://cloud.oxy.so/$id")
  check("url untouched", resolveImageSource("https://x/y.png", "thumb"), "https://x/y.png")
  check("path untouched", resolveImageSource("/a.png", "thumb"), "/a.png")
  check("empty stays empty", resolveImageSource("", "thumb"), "")
  // A resolver with no URL for an id: no picture.
  registerImageResolver(ImageResolver { _, _ -> null })
  check("resolver without a URL", resolveImageSource(id, "thumb"), "")
  registerImageResolver(null)
  if (failures > 0) {
    println("image-sources: $failures failure(s)")
    kotlin.system.exitProcess(1)
  }
  println("image-sources: all cases pass")
}
