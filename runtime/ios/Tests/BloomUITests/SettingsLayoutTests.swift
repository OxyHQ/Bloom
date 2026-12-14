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
    // Every style but plain is the one glass base; the style and tint choose only its tint (ADR 0015's one Button).
    #expect(button.material == .glassProminent(.tertiary))
    #expect(button.style(.subtle).material == .tinted(BloomColor(.tertiarySubtle)))
    #expect(button.style(.outline).material == .glass(.regular, interactive: true))
    #expect(button.style(.glassProminent).material == .glassProminent(.tertiary))
    #expect(button.style(.glass).material == .glass(.regular, interactive: true))
    #expect(button.style(.plain).material == .flat)
    // Disabled: the glass in one surface step under the quiet text, not a dimming.
    #expect(button.bloomDisabled().material == .tinted(BloomColor(.popover)))
    #expect(BloomUI.Button(BloomUI.Text("Cancel")).tint(.neutral).material == .glass(.regular, interactive: true))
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

  @Test func compactIconButtonShapesKeepTheirTouchGeometry() throws {
    let icon = BloomUI.Button(BloomUI.Icon(.download)).size(.xs)
    func bounds(_ shape: Tokens.ButtonShape) throws -> CGSize {
      let image = try #require(ImageRenderer(content: icon.shape(shape)).cgImage)
      return CGSize(width: image.width, height: image.height)
    }
    #expect(try bounds(.circle) == CGSize(width: 24, height: 24))
    #expect(try bounds(.pill) == CGSize(width: 36, height: 24))
    #expect(try bounds(.fit).width >= 24)
    let title = try #require(ImageRenderer(content: BloomUI.Button(BloomUI.Text("Open library")).size(.xs).shape(.circle)).cgImage)
    #expect(title.width > 24)
  }

  /// One Button at one size is one height, whatever it holds: a text Button and an icon Button at each of the three sizes, and a group's
  /// island beside a regular Button (Mention's profile: Edit Profile and Insights, Settings, "…").
  @Test func aTextButtonAndAnIconButtonOfOneSizeAreOneHigh() throws {
    for size in [Tokens.ButtonSize.compact, .regular, .large] {
      let text = try #require(ImageRenderer(content: BloomUI.Button(BloomUI.Text("Edit Profile")).size(size)).cgImage)
      let icon = try #require(ImageRenderer(content: BloomUI.Button(BloomUI.Icon(.download)).iconOnly().size(size)).cgImage)
      #expect(text.height == icon.height, "\(size)")
    }
    let alone = try #require(ImageRenderer(content: BloomUI.Button(BloomUI.Text("Edit Profile"))).cgImage)
    let island = try #require(ImageRenderer(content: ButtonGroup {
      BloomUI.Button(BloomUI.Icon(.download)).bloomLabel("Insights")
      BloomUI.Button(BloomUI.Icon(.close)).bloomLabel("Settings")
    }).cgImage)
    #expect(alone.height == island.height)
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
