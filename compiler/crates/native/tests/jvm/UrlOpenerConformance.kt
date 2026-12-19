// Where `Browser.open(url)` sends a URL on Android (runtime/android/so/oxy/bloom/std/UrlOpener.kt): a web page in the in-app
// browser, a phone number to the dialer, a message or a mail to the app that writes it, any other scheme to the app that views it,
// as React Native's `Linking.openURL` (Gemies' paired-phone calls and texts). Run by scripts/url-opener-conformance.sh.
import so.oxy.bloom.std.UrlOpener
import so.oxy.bloom.std.urlOpener

fun main() {
  val cases = listOf(
    "https" to UrlOpener.browser,
    "HTTP" to UrlOpener.browser,
    "tel" to UrlOpener.dial,
    "TEL" to UrlOpener.dial,
    "sms" to UrlOpener.sendTo,
    "smsto" to UrlOpener.sendTo,
    "mms" to UrlOpener.sendTo,
    "mmsto" to UrlOpener.sendTo,
    "mailto" to UrlOpener.sendTo,
    "geo" to UrlOpener.view,
    "allo" to UrlOpener.view,
    "" to null,
    null to null,
  )
  var failed = 0
  for ((scheme, want) in cases) {
    val got = urlOpener(scheme)
    if (got != want) {
      println("urlOpener($scheme): $got, want $want")
      failed++
    }
  }
  if (failed > 0) {
    println("url-opener: $failed of ${cases.size} cases failed")
    kotlin.system.exitProcess(1)
  }
  println("url-opener: ${cases.size} cases pass")
}
