// Where `Browser.open(url)` sends a URL on Android, with no Android types, so the JVM holds it to its cases
// (compiler/crates/native/tests/jvm/UrlOpenerConformance.kt): a web page in the in-app browser (a Custom Tab), a phone
// number to the dialer, a message or a mail to the app that writes it, any other scheme to the app that views it. React Native's
// `Linking.openURL("tel:…")` hands it to the system's app the same way; a Custom Tab cannot dial. `Browser.canOpen` asks with the
// same intents (`BrowserExterns.kt`).

package so.oxy.bloom.std

/** What opens a URL: the in-app browser, or the system app of the intent's action. */
internal enum class UrlOpener { browser, dial, sendTo, view }

/** The schemes a `SENDTO` writes to: a text message, a multimedia one, a mail. */
internal val SEND_TO_SCHEMES = setOf("sms", "smsto", "mms", "mmsto", "mailto")

/** Where a URL of [scheme] opens; none with no scheme. `tel:` dials (never calls: dialling needs no permission). */
internal fun urlOpener(scheme: String?): UrlOpener? = when (val s = scheme?.lowercase()) {
  null, "" -> null
  "http", "https" -> UrlOpener.browser
  "tel" -> UrlOpener.dial
  in SEND_TO_SCHEMES -> UrlOpener.sendTo
  else -> UrlOpener.view
}
