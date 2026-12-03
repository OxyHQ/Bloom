#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct SettingsLayoutTests {
  @Test func multilineCopyGrowsWithoutIncreasingSingleLineRows() throws {
    let long = Array(repeating: "Settings detail", count: 20).joined(separator: " ")
    let row = GroupedSectionItem("Alerts").description(long)
    func height(_ item: GroupedSectionItem) throws -> Int {
      let renderer = ImageRenderer(content: item.frame(width: 240))
      return try #require(renderer.cgImage).height
    }
    #expect(try height(row.descriptionLines(0)) > height(row.descriptionLines(2)))
    #expect(try height(GroupedSectionItem("Alerts").lines(0)) == height(GroupedSectionItem("Alerts")))
  }

  @Test func importButtonKeepsItsSizeAndThemeWhileLoading() throws {
    let button = BloomUI.Button(BloomUI.Text("Import skill")).tint(.action)
    #expect(button.material == .glassProminent(.tertiary))
    #expect(button.inkKey == "tertiaryForeground")
    let ready = try #require(ImageRenderer(content: button).cgImage)
    let loading = try #require(ImageRenderer(content: button.loading()).cgImage)
    #expect(ready.width == loading.width)
    #expect(ready.height == loading.height)
    #expect(button.tint(.danger).inkKey == "errorForeground")
    #expect(button.style(.outline).inkKey == "tertiarySubtleForeground")
  }

  @Test func selectorFitsItsLabelAndTracksExternalSelection() throws {
    struct Choice { let value: String; let label: String }
    var value = "retired"
    let selector = SettingsSelect("Language", Binding(get: { value }, set: { value = $0 }), [
      Choice(value: "es", label: "Español"), Choice(value: "long", label: "A much longer language option"),
    ], value: \.value, label: \.label)
    #expect(selector.display == "retired")
    value = "es"
    #expect(selector.display == "Español")
    let short = try #require(ImageRenderer(content: selector.field).cgImage)
    value = "long"
    let long = try #require(ImageRenderer(content: selector.field).cgImage)
    #expect(long.width > short.width)
    #expect(long.height == short.height)
    let large = try #require(ImageRenderer(content: selector.size(.lg).field).cgImage)
    #expect(large.height >= long.height)
    #expect(large.width > long.width)
  }

  @Test func innerTextUsesItsOwnSizeAndLeading() throws {
    let content = BloomUI.Text("Details")
      .bloomFont(14).bloomLeading(20)
    let nested = BloomUI.Text("Open ", content).bloomFont(.body)
    let styled = try #require(nested.textRuns.last)
    #expect(styled.ink.pointSize == 14)
    #expect(styled.ink.font == nil)
    #expect(styled.ink.leading?.resolved(for: 14) == 20)
    let reset = try #require(content.bloomFont(.sm).bloomLeading(.normal).textRuns.first)
    #expect(reset.ink.pointSize == nil)
    #expect(reset.ink.font == .sm)
    #expect(reset.ink.leading?.resolved(for: 13) == 19.5)
  }
}
#endif
