#if canImport(SwiftUI) && canImport(WebKit)
import Testing
import Bloom
@testable import BloomUI

// WebContent.bloom's rules on iOS, as Android's `WebContentExterns.kt` has them: the origins a page may be, and how a page's message
// text reads as JSON.
@Suite struct WebContentTests {
  @Test func aPageIsHttpsOrThisMachinesHttp() {
    #expect(webContentOrigin("https://js.provider.com/fields?x=1") == "https://js.provider.com")
    #expect(webContentOrigin("https://pay.example:8443/a") == "https://pay.example:8443")
    #expect(webContentOrigin("https://pay.example:443/a") == "https://pay.example")
    #expect(webContentOrigin("http://localhost:5173/") == "http://localhost:5173")
    #expect(webContentOrigin("http://pay.example/") == nil)
    #expect(webContentOrigin("file:///etc/hosts") == nil)
  }

  @Test func aMessageIsReadAsJSONAndAStringOfJSONAsThatJSON() {
    #expect(webContentData("{\"type\":\"resize\",\"height\":240}")["height"].number == 240)
    #expect(webContentData("\"{\\\"type\\\":\\\"ready\\\"}\"")["type"].string == "ready")
    #expect(webContentData("\"plain\"").string == "plain")
    #expect(webContentData("not json") == .null)
  }
}
#endif
