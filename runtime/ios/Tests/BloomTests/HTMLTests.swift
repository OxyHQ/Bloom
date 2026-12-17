// HTML.bloom on iOS: the sanitizer is HTML.bloom itself, compiled by the Swift backend (`HTML.generated.swift`), so these are the
// vectors the Bloom package test reads on the web and Android (compiler/crates/bloomc/tests/html-package, KitTests), read here.
import Foundation
import Testing
@testable import Bloom

/// The policy the vectors draw mail with: Oxy's image proxy, Oxy's own hosts, one inline picture.
private func mailPolicy() -> HTMLPolicy {
  HTMLPolicy(
    imageProxy: "https://api.oxy.so/email/proxy", internalHosts: ["oxy.so"], inlineImages: ["<logo@x>": "https://cloud.oxy.so/f/logo.png"],
    videoLinkLabel: "Open video", audioLinkLabel: "Open audio")
}

private func safe(_ html: String) -> String { serializeHTML(sanitizeHTML(html, policy: mailPolicy()).nodes) }

@Suite struct HTMLTests {
  @Test func markupReadsAsABrowserReadsIt() {
    #expect(serializeHTML(parseHTML("<p>One<p>Two")) == "<p>One</p><p>Two</p>")
    #expect(serializeHTML(parseHTML("<ul><li>a<li>b</ul>")) == "<ul><li>a</li><li>b</li></ul>")
    #expect(serializeHTML(parseHTML("<b>bold<i>both</b>")) == "<b>bold<i>both</i></b>")
    #expect(serializeHTML(parseHTML("a<!-- note -->b<!DOCTYPE html>c<?xml?>d")) == "abcd")
    #expect(serializeHTML(parseHTML("<img src=a.png alt='x > y'><br/>")) == #"<img src="a.png" alt="x &gt; y"><br>"#)
    #expect(decodeHTMLEntities("Caf&eacute; &amp; t&#233; &#x1F600; &unknown; &") == "Café & té 😀 &unknown; &")
  }

  @Test func scriptsHandlersAndUnsafeLinksGo() {
    #expect(safe("<p>a</p><script>alert(1)</script><p>b</p>") == "<p>a</p><p>b</p>")
    #expect(safe("<iframe src=https://x.example></iframe><object data=x></object><embed src=x>") == "")
    #expect(safe("<svg><style><img src=x onerror=alert(1)></style></svg>") == "")
    #expect(safe(#"<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>"#) == #"<img>"&gt;"#)
    #expect(safe("<img src=https://oxy.so/a.png onerror=alert(1) onload='x'>") == #"<img src="https://oxy.so/a.png">"#)
    #expect(safe("<div ONCLICK=alert(1) data-x=1 formaction=javascript:alert(1)>t</div>") == "<div>t</div>")
    #expect(safe("<a href=https://x.example ping=https://t.example>t</a>") == #"<a href="https://x.example">t</a>"#)
    #expect(safe("<a href='java&#x09;script:alert(1)'>x</a>") == "<a>x</a>")
    #expect(safe("<a href=data:text/html,<script>alert(1)</script>>x</a>") == "<a>alert(1)&gt;x</a>")
    #expect(
      safe("<a href=mailto:a@b.example>x</a><a href=tel:+34600>y</a><a href=#top>z</a>")
        == ##"<a href="mailto:a@b.example">x</a><a href="tel:+34600">y</a><a href="#top">z</a>"##)
    #expect(safeLinkURL("https://") == nil)
  }

  @Test func picturesLoadOnlyThroughTheProxyOrFromTheAppsHosts() {
    #expect(safe("<img src=https://t.example/p.gif>") == #"<img src="https://api.oxy.so/email/proxy?url=aHR0cHM6Ly90LmV4YW1wbGUvcC5naWY%3D">"#)
    #expect(safe("<img src=https://cloud.oxy.so/a.png#frag>") == #"<img src="https://cloud.oxy.so/a.png">"#)
    #expect(safe("<img src='cid:logo@x'>") == #"<img src="https://cloud.oxy.so/f/logo.png">"#)
    #expect(safe("<img src=data:image/svg+xml;base64,PHN2Zz4=>") == "<img>")
    #expect(
      safe("<img srcset='https://t.example/a.png 1x, data:x 2x, https://oxy.so/b.png 3x'>")
        == #"<img srcset="https://api.oxy.so/email/proxy?url=aHR0cHM6Ly90LmV4YW1wbGUvYS5wbmc%3D 1x, https://oxy.so/b.png 3x">"#)
    #expect(
      safe("<video src=https://v.example/a.mp4 poster=https://t.example/p.png>Old client</video>")
        == #"Old client<a href="https://v.example/a.mp4">Open video</a>"#)
  }

  @Test func stylesStayUnlessTheyCouldRunOrLoadSomethingUnrouted() {
    #expect(safe("<p style='color: red; font-weight: bold'>t</p>") == #"<p style="color: red; font-weight: bold">t</p>"#)
    #expect(safe("<p style='width: expression(alert(1))'>t</p>") == "<p>t</p>")
    #expect(!safe("<p style='width: ex/**/pression(alert(1))'>t</p>").contains("expression"))
    #expect(safe("<p style='background:url(javascript:alert(1))'>t</p>") == "<p>t</p>")
    #expect(safe("<style>@import url(https://t.example/x.css); p{color:red}</style>") == "")
    #expect(safe("<style>p{color:red}</style><p>t</p>") == "<style>p{color:red}</style><p>t</p>")
  }

  @Test func aDrawnDocumentLoadsOnlyFromTheRoutedHosts() {
    #expect(sanitizeHTML("<p> </p><br>", policy: mailPolicy()).isEmpty)
    #expect(!sanitizeHTML("<img src=https://oxy.so/a.png>", policy: mailPolicy()).isEmpty)
    let nodes = sanitizeHTML(
      "<img src=https://t.example/a.png><p style='background:url(https://cloud.oxy.so/b.png)'>x</p><img srcset='https://oxy.so/c.png 2x'>",
      policy: mailPolicy()
    ).nodes
    #expect(htmlLoadedHosts(nodes) == ["api.oxy.so", "cloud.oxy.so", "oxy.so"])
    // An element's attribute is the one of that name (the backend once dropped `attribute(_:)`'s `where`).
    let link = parseHTML("<a title=t href=https://x.example>x</a>")
    guard case .element(let a) = link.first else {
      Issue.record("no element")
      return
    }
    #expect(a.attribute("href") == "https://x.example" && a.attribute("title") == "t" && a.attribute("rel") == nil)
  }
}
