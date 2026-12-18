import Foundation
import Testing
@testable import Bloom
@testable import BloomUI

/// `HTMLContent` on iOS (`Nodes/HTMLContent.swift`): what its `WKWebView` may load and the frame its document is drawn in.
@Suite struct HTMLContentTests {
  @Test func everyLoadIsBlockedButTheRoutedPictures() throws {
    let rules = try JSON.parseStrict(htmlContentRules(["Cloud.oxy.so", "api.oxy.so", "cloud.oxy.so", "bad host/"]))
    let list = rules.array ?? []
    // Block first, then one exception per routed host (lower-cased, once each, in order); a host that is no plain name gets none.
    #expect(list.count == 3)
    #expect(list.first?["action"]["type"] == "block")
    #expect(list.first?["trigger"]["url-filter"] == "^(https?|wss?|ftp|file|data|blob):")
    #expect(list.dropFirst().map { $0["trigger"]["url-filter"] } == [#"^https://api\.oxy\.so[:/]"#, #"^https://cloud\.oxy\.so[:/]"#])
    #expect(list.dropFirst().allSatisfy { $0["action"]["type"] == "ignore-previous-rules" })
    // Nothing routed: everything is blocked.
    #expect(try JSON.parseStrict(htmlContentRules([])).array?.count == 1)
    #expect(htmlContentRuleName(htmlContentRules(["a.example"])) == htmlContentRuleName(htmlContentRules(["a.example"])))
    #expect(htmlContentRuleName(htmlContentRules(["a.example"])) != htmlContentRuleName(htmlContentRules(["b.example"])))
  }

  @Test func theDocumentIsTheSanitisedBodyInTheThemesFrame() {
    let body = serializeHTML(sanitizeHTML("<p>Hi <script>x()</script><a href=https://x.example>x</a></p>").nodes)
    let document = htmlContentDocument(body, ink: "rgba(1,2,3,1.0)", accent: "#00f", quiet: "#888", rule: "#ccc")
    #expect(document.contains(#"<body><p>Hi <a href="https://x.example">x</a></p></body>"#))
    #expect(document.contains("color:rgba(1,2,3,1.0)") && document.contains("a{color:#00f}") && !document.contains("script"))
    #expect(htmlContentOpenable == ["http", "https", "mailto", "tel"])
  }
}
