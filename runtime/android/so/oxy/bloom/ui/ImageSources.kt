package so.oxy.bloom.ui

/**
 * Bloom's `ImageResolver` (`src/image-resolver`): turns an opaque image id (an Oxy file id) into
 * a URL the image pipeline can load, for a rendition (`variant`: `"thumb"`, `"small"`, …; none is
 * the full image). It returns null when there is no URL for the id. The app registers it with
 * [registerImageResolver] before its first frame, as it registers its string catalogs.
 */
fun interface ImageResolver {
  fun resolve(id: String, variant: String?): String?
}

@Volatile private var appImageResolver: ImageResolver? = null

/**
 * The app's resolver (React Native's `ImageResolverProvider`), for every `Avatar`, `AvatarGroup`
 * face and `Image` whose source is an id. Null unregisters it. Mention registers Oxy's
 * (`https://cloud.oxy.so/<id>?variant=<variant>`, `getFileDownloadUrl`).
 */
fun registerImageResolver(resolver: ImageResolver?) {
  appImageResolver = resolver
}

/**
 * `true` when `value` loads as it is (Bloom's `isImageUrl`): an `http(s)`, `data:`, `blob:`,
 * `file:` or `content:` URL, or a root-relative path. Anything else is an id for the app's resolver.
 */
fun isImageUrl(value: String): Boolean =
  value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("data:") ||
    value.startsWith("blob:") ||
    value.startsWith("file:") ||
    value.startsWith("content:") ||
    value.startsWith("asset:") ||
    value.startsWith("/")

/**
 * What an image source loads: a URL as it is; an id through the app's resolver at `variant`; an
 * empty string for no picture (an empty source, an id with no resolver registered, or one the
 * resolver has no URL for), so the view draws its fallback (an avatar's initials) as React does.
 */
fun resolveImageSource(source: String, variant: String? = null): String {
  // A gallery can refer to an app resource with the same relative path as
  // the DOM. Only expand names present in the app, leaving external URLs alone.
  val resource = source.removePrefix("/")
  if (resource.startsWith("resources/")) {
    val name = resource.removePrefix("resources/")
    bundledImage(name.substringBeforeLast('.'))?.takeIf { it == "asset:$resource" }?.let { return it }
  }
  if (source.isEmpty() || isImageUrl(source)) return source
  return bundledImage(source) ?: appImageResolver?.resolve(source, variant).orEmpty()
}

/**
 * The file names of the images the app packs (`App(resources:)`, `resources/<file name>` in its assets).
 * Android's `BloomPlatform` sets it when the app starts; with no platform (the JVM harness) none is packed.
 */
@Volatile var packedImageFiles: () -> List<String> = { emptyList() }

/** The packed images by name without the extension. */
private val bundledImages: Map<String, String> by lazy {
  runCatching { packedImageFiles() }.getOrNull().orEmpty()
    .associateBy({ it.substringBeforeLast('.') }, { "asset:resources/$it" })
}

/** A name of a packed image as the `asset:` URL that loads it, else null: the app's own names win over its resolver's ids. */
private fun bundledImage(name: String): String? = bundledImages[name]
