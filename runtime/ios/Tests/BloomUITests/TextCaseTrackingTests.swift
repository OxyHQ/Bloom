#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@MainActor @Suite struct TextCaseTrackingTests {
  @Test func richTextPreservesCaseTrackingAndLineLimit() throws {
    let site = BloomUI.Text("Straße").textCase(.uppercase).lines(1).bloomTracking(.wide)
    let link = BloomUI.Text("visit ", site).textCase(.lowercase).bloomTracking(.points(2))
    #expect(site.maxLines == 1)
    #expect(link.textRuns.map { $0.ink.textCase?.applied(to: $0.content) } == ["visit ", "STRASSE"])
    #expect(link.textRuns.map { $0.ink.tracking?.resolved(for: 20) } == [2, 0.5])
    #expect(Tokens.TextCase.capitalize.applied(to: "aPI  test") == "API  Test")
  }

  @Test func renderedUppercaseMatchesTheTransformedStringBeforeTruncation() throws {
    let original = "Mixed case, Straße, café"
    func pixels(_ text: BloomUI.Text) throws -> Data {
      let image = try #require(ImageRenderer(content: text.lines(1).frame(width: 85)).cgImage)
      return try #require(image.dataProvider?.data) as Data
    }
    #expect(try pixels(BloomUI.Text(original).textCase(.uppercase)) == pixels(BloomUI.Text(original.uppercased())))
    #expect(try pixels(BloomUI.Text(original).textCase(.uppercase)) != pixels(BloomUI.Text(original)))
  }

  @Test func renderedTrackingResolvesAgainstTheRunFont() throws {
    func width(_ value: BloomTracking, font: Double) throws -> Int {
      try #require(ImageRenderer(content: BloomUI.Text("MMMMMMMMMM")
        .bloomFont(font).bloomTracking(value)).cgImage).width
    }
    let small = try width(.em(0.1), font: 10) - width(.points(0), font: 10)
    let large = try width(.em(0.1), font: 20) - width(.points(0), font: 20)
    #expect(small >= 8)
    #expect(large >= small * 2 - 2)
  }
}
#endif
