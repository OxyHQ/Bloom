package so.oxy.editortest

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.std.String__localized
import so.oxy.bloom.std.registerBundledCatalogs

/**
 * Mention's `TabItem(item.id, String(localized: item.label))`: a key that is data, built at run time, resolves
 * through the same catalogs and fallbacks as a literal one (the locale, its language, then English), and a
 * key no catalog has draws as itself or as its `defaultValue`.
 */
@RunWith(AndroidJUnit4::class)
class RuntimeKeyTest {
  @Test fun aKeyBuiltAtRunTimeIsLocalized() {
    registerBundledCatalogs(InstrumentationRegistry.getInstrumentation().targetContext.assets)
    val labels = listOf("explore.tabs", "all").joinToString(".")
    assertEquals("All", String__localized(labels, locale = "en"))
    assertEquals("Todo", String__localized(labels, locale = "es-ES"))
    // The language's catalog lacks the key: English answers.
    assertEquals("Media", String__localized("explore." + "tabs." + "media", locale = "es"))
    assertEquals("3 items", String__localized("count.items", count = 3.0, locale = "en"))
    assertEquals("explore.tabs.nope", String__localized("explore.tabs.nope", locale = "en"))
    assertEquals("Fallback", String__localized("explore.tabs.nope", locale = "en", defaultValue = "Fallback"))
  }
}
