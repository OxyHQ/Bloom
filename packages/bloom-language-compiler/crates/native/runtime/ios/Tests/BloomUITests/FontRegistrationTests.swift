#if canImport(SwiftUI)
import CoreText
import Foundation
import Testing
@testable import BloomUI

@Suite struct FontRegistrationTests {
  /// Verify the name against the actual shared font rather than another hard-coded name.
  @Test func nativeTextUsesTheRegisteredBloomAsset() throws {
    var parent = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    let path = "packages/bloom-language/assets/fonts/InterVariable.ttf"
    while !FileManager.default.fileExists(atPath: parent.appendingPathComponent(path).path) {
      let next = parent.deletingLastPathComponent()
      if next == parent { return } // A standalone Swift runtime package has no front-end assets.
      parent = next
    }
    let url = parent.appendingPathComponent(path) as CFURL
    let descriptors = try #require(CTFontManagerCreateFontDescriptorsFromURL(url) as? [CTFontDescriptor])
    let assetNames = descriptors.map { CTFontCopyPostScriptName(CTFontCreateWithFontDescriptor($0, 14, nil)) as String }
    #expect(assetNames.contains(BloomTextStyle.default.postScriptName))
    _ = CTFontManagerRegisterFontsForURL(url, .process, nil)
    let font = CTFontCreateWithName(BloomTextStyle.default.postScriptName as CFString, 14, nil)
    #expect(CTFontCopyPostScriptName(font) as String == BloomTextStyle.default.postScriptName)
  }
}
#endif
