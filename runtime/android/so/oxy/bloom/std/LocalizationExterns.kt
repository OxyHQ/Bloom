// The standard library's Localization externs (stdlib/Bloom/Localization.bloom's `extern module`)
// on Android, as the TypeScript runtime's: the catalogs `bloom build` registers, the preferred
// locale (snapshot state, so a composable that reads it through `useLocalization()` draws again
// when it changes, as `useSyncExternalStore` does), the lookup's fallbacks (the locale, its
// language, then English), the `zero` form, and ICU's plural rules (`Intl.PluralRules`).
package so.oxy.bloom.std

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

private val catalogs = java.util.concurrent.ConcurrentHashMap<String, Map<String, Any?>>()

/**
 * The app's bundled catalogs by locale, each read the first time a lookup asks for its locale: only the reader's language and
 * English are ever parsed (all sixteen of an app's, 4 MB of JSON, took the main thread before the first frame).
 */
private val bundled = java.util.concurrent.ConcurrentHashMap<String, Lazy<Map<String, Any?>?>>()

/** The catalog of `locale`: one the program registered, else the bundled one, read now if it was not yet. */
private fun catalog(locale: String): Map<String, Any?>? = catalogs[locale] ?: bundled[locale]?.value

private var preferred: String? by mutableStateOf(null)

/** The device's locale, as a BCP 47 tag (JavaScript's `Intl…resolvedOptions().locale`). */
private fun deviceLocale(): String = java.util.Locale.getDefault().toLanguageTag()

internal fun useLocaleIdentifier(): String = preferredLocale()

@Suppress("UNCHECKED_CAST")
internal fun registerCatalog(locale: String, catalog: JSONValue) {
  (catalog as? Map<String, Any?>)?.let { catalogs[locale] = it }
}

internal fun setPreferredLocale(locale: String) {
  preferred = locale.ifEmpty { null }
}

internal fun preferredLocale(): String = preferred ?: deviceLocale()

/**
 * The locale a formatter given [tag] writes in: [tag], or for `""` the app's (`Locale.prefer`'s, else the device's), as the web's
 * `locale || preferredLocale()`. Read in composition it subscribes the composable, so a date or a number drawn there is written again
 * when the language changes, as a localized string is.
 */
internal fun formattingLocale(tag: String): String = tag.ifEmpty { preferredLocale() }

private fun lookup(key: String, locale: String): Any? =
  catalog(locale)?.get(key)
    ?: catalog(locale.substringBefore('-'))?.get(key)
    ?: catalog("en")?.get(key)

private fun pluralRules(locale: String): android.icu.text.PluralRules =
  android.icu.text.PluralRules.forLocale(
    android.icu.util.ULocale.forLanguageTag(formattingLocale(locale)),
  )

// Kotlin's own `kotlin.text.Regex`: the standard library's `Regex` shares this package.
private val placeholder = kotlin.text.Regex("""\{(\w+)\}""")

/**
 * The string for `key`, its `{name}`s replaced; when no catalog has it, `defaultValue` (Swift's
 * `String(localized:defaultValue:)`), else the key itself.
 */
internal fun localize(
  key: String,
  args: Map<String, String>,
  count: Double?,
  locale: String?,
  defaultValue: String? = null,
): String {
  val inLocale = locale ?: preferredLocale()
  // A package's key under its name (`OxyServices::notifications.title`, the compiler's for a package's own strings): its entry there
  // (the package's own where an app's entry of the same key replaced it), else the key alone.
  val at = key.indexOf("::")
  val own = if (at < 0) key else key.substring(at + 2)
  val text = when (val found = lookup(key, inLocale) ?: if (at < 0) null else lookup(own, inLocale)) {
    null -> defaultValue ?: own
    is String -> found
    is Map<*, *> -> {
      // A count of exactly 0 takes a `zero` form where the catalog has one, in every language.
      val category = when {
        count == null -> "other"
        count == 0.0 && found["zero"] != null -> "zero"
        else -> pluralRules(inLocale).select(count)
      }
      (found[category] ?: found["other"]) as? String ?: own
    }
    else -> own
  }
  return placeholder.replace(text) { m ->
    val name = m.groupValues[1]
    args[name] ?: if (name == "count" && count != null) jsNumber(count) else m.value
  }
}

internal fun pluralCategoryOf(n: Double, locale: String): String = pluralRules(locale).select(n)

/**
 * Bloom's own words in the runtime's controls (the bottom toolbar's Close, Send, Expand, its search's name): the words every app's
 * controls say (`runtime/assets/strings.json`), which a build registers under `bloom.` in each language the app ships, after the app's
 * own catalogs. Read through [localize] as the standard library's `String.common(_:)` reads them, which is compiled only into an app that
 * names it, so the runtime looks them up itself; the web's runtime reads the same keys (`bloom-words.ts`), SwiftUI's through
 * `String.common(_:)`. Read in composition, a word is said again when the language changes ([preferredLocale] is snapshot state).
 */
object BloomWords {
  val close: String get() = word("bloom.close", "Close")
  val cancel: String get() = word("bloom.cancel", "Cancel")
  val expand: String get() = word("bloom.expand", "Expand")
  val search: String get() = word("bloom.search", "Search")
  val send: String get() = word("bloom.send", "Send")
  val copy: String get() = word("bloom.copy", "Copy")
  val remove: String get() = word("bloom.remove", "Remove")
  val loading: String get() = word("bloom.loading", "Loading…")
  val done: String get() = word("bloom.done", "Done")
  val copied: String get() = word("bloom.copied", "Copied")
  val showPassword: String get() = word("bloom.showPassword", "Show password")
  val hidePassword: String get() = word("bloom.hidePassword", "Hide password")
  val clearSearch: String get() = word("bloom.clearSearch", "Clear search query")
  val menu: String get() = word("bloom.menu", "Menu")
  val notifications: String get() = word("bloom.notifications", "Notifications")
  val breadcrumb: String get() = word("bloom.breadcrumb", "Breadcrumb")
  val showMore: String get() = word("bloom.showMore", "Show more")
  val showCountMore: String get() = word("bloom.showCountMore", "Show {count} more")
  val dismissDialog: String get() = word("bloom.dismissDialog", "Dismiss dialog")
  val dismissName: String get() = word("bloom.dismissName", "Dismiss {name}")
  val todo: String get() = word("bloom.todo", "To do")
  val typing: String get() = word("bloom.typing", "Typing")
  val photo: String get() = word("bloom.photo", "Photo")
  val albumOfPhotos: String get() = word("bloom.albumOfPhotos", "Album of {count} photos")
  val photoOfCount: String get() = word("bloom.photoOfCount", "Photo {index} of {count}")
  val reorderName: String get() = word("bloom.reorderName", "Reorder {name}")
  val resizePanels: String get() = word("bloom.resizePanels", "Resize panels")
  val moreCount: String get() = word("bloom.moreCount", "{count} more")
  val back: String get() = word("bloom.back", "Back")
  val share: String get() = word("bloom.share", "Share")
  val closeMediaViewer: String get() = word("bloom.closeMediaViewer", "Close media viewer")
  val previousItem: String get() = word("bloom.previousItem", "Previous item")
  val nextItem: String get() = word("bloom.nextItem", "Next item")
  val live: String get() = word("bloom.live", "LIVE")

  /** [key]'s string in the reader's language, its English where no catalog has it. */
  private fun word(key: String, english: String): String = localize(key, emptyMap(), null, null, english)

  /** [text] with each `{name}` replaced by its value (`showCountMore`'s `{count}`). */
  private fun fill(text: String, vararg args: Pair<String, String>): String = args.fold(text) { acc, (name, value) -> acc.replace("{" + name + "}", value) }

  /** `Show 3 more`. */
  fun showCountMore(count: Int): String = fill(showCountMore, "count" to "$count")

  /** `Dismiss <name>`. */
  fun dismissName(name: String): String = fill(dismissName, "name" to name)

  /** `Album of 3 photos`. */
  fun albumOfPhotos(count: Int): String = fill(albumOfPhotos, "count" to "$count")

  /** `Photo 2 of 3`. */
  fun photoOfCount(index: Int, count: Int): String = fill(photoOfCount, "index" to "$index", "count" to "$count")

  /** `Reorder <name>`. */
  fun reorderName(name: String): String = fill(reorderName, "name" to name)

  /** `3 more`. */
  fun moreCount(count: Int): String = fill(moreCount, "count" to "$count")
}

/**
 * The name of the region `code` in `locale`'s language (`Intl.DisplayNames`' region names on the web, Swift's
 * `Locale.localizedString(forRegionCode:)`): the JDK's `getDisplayCountry`, which answers the code itself for one that
 * names no region (the web's `fallback: "none"`: null, the caller shows the code).
 */
internal fun regionNameOf(code: String, locale: String): String? {
  val region = code.uppercase()
  // An ISO 3166 alpha-2 code or a UN M.49 one (`419`); anything else names no region.
  if (!(region.length == 2 && region.all { it in 'A'..'Z' }) && !(region.length == 3 && region.all { it in '0'..'9' })) return null
  val name = java.util.Locale.Builder().setRegion(region).build()
    .getDisplayCountry(java.util.Locale.forLanguageTag(formattingLocale(locale)))
  return name.takeIf { it.isNotEmpty() && it != region }
}


/**
 * The name of the currency `code` (an ISO 4217 code) in `locale`'s language (`Intl.DisplayNames`' currency names on the web,
 * Swift's `Locale.localizedString(forCurrencyCode:)`): the JDK's `Currency.getDisplayName`, which answers the code itself for a
 * currency it cannot name (the web's `fallback: "none"`: null, the caller shows the code).
 */
internal fun currencyNameOf(code: String, locale: String): String? {
  val currency = code.uppercase()
  if (!(currency.length == 3 && currency.all { it in 'A'..'Z' })) return null
  val known = try {
    java.util.Currency.getInstance(currency)
  } catch (_: IllegalArgumentException) {
    return null
  }
  val name = known.getDisplayName(java.util.Locale.forLanguageTag(formattingLocale(locale)))
  return name.takeIf { it.isNotEmpty() && it != currency }
}

/** Where the Android project carries the package's catalogs (`Resources/Localizable/<locale>.json`). */
private const val BUNDLED_CATALOGS = "bloom/localizable"

/**
 * The package's string catalogs, bundled in the app's assets by `bloom-native --android-project`,
 * registered as `bloom build` registers them on TypeScript (`registerCatalog('en', {…})`): before
 * the first frame, so a key without a `defaultValue` draws its text, never the key.
 */
fun registerBundledCatalogs(assets: android.content.res.AssetManager) {
  for (name in assets.list(BUNDLED_CATALOGS).orEmpty()) {
    if (!name.endsWith(".json")) continue
    bundled[name.removeSuffix(".json")] = lazy {
      val text = assets.open("$BUNDLED_CATALOGS/$name").bufferedReader().use { it.readText() }
      @Suppress("UNCHECKED_CAST")
      catalogValue(org.json.JSONTokener(text).nextValue()) as? Map<String, Any?>
    }
  }
  // The reader's language and English, read off the main thread while the activity starts: the first frame's lookups find them
  // read, or wait for the rest of that one read.
  val device = preferredLocale()
  Thread({ for (locale in listOf(device, device.substringBefore('-'), "en")) bundled[locale]?.value }, "bloom-catalogs").start()
}

/** A catalog's JSON as the lookup reads it: objects as maps (a key's plural forms), strings as they are. */
private fun catalogValue(value: Any?): Any? = when (value) {
  is org.json.JSONObject -> LinkedHashMap<String, Any?>().also { map ->
    for (key in value.keys()) map[key] = catalogValue(value.get(key))
  }
  is org.json.JSONArray -> List(value.length()) { catalogValue(value.get(it)) }
  org.json.JSONObject.NULL -> null
  else -> value
}
