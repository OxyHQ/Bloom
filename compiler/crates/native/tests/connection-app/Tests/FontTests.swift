import BloomUI
import CoreText
import SwiftUI
import UIKit
import XCTest

@MainActor final class FontTests: XCTestCase {
  func testEveryDeclaredAppFontIsPresentAndRegistered() throws {
    let bundle = Bundle.main
    let fonts = try XCTUnwrap(bundle.object(forInfoDictionaryKey: "UIAppFonts") as? [String])
    let expected = [
      "BlomusModernus-Bold.ttf", "BlomusModernus-Regular.ttf", "Caveat-Variable.ttf",
      "InterVariable.ttf", "JetBrainsMono-Variable.ttf",
    ]
    XCTAssertEqual(fonts.sorted(), expected)
    for resource in fonts {
      let file = try XCTUnwrap(bundle.url(forResource: resource, withExtension: nil), resource)
      let descriptors = try XCTUnwrap(CTFontManagerCreateFontDescriptorsFromURL(file as CFURL) as? [CTFontDescriptor])
      let names = descriptors.compactMap { CTFontDescriptorCopyAttribute($0, kCTFontNameAttribute) as? String }
      XCTAssertFalse(names.isEmpty, resource)
      for name in names {
        XCTAssertEqual(UIFont(name: name, size: 14)?.fontName, name, resource)
      }
    }
  }

  @available(iOS 26.0, *) func testSwiftUIResolvesTheRampToThePackagedFaces() {
    let context = EnvironmentValues().fontResolutionContext
    func face(_ style: BloomTextStyle) -> String {
      CTFontCopyPostScriptName(style.font.resolve(in: context).ctFont) as String
    }
    XCTAssertEqual(face(.default), "InterVariable")
    XCTAssertEqual(face(.step(.caption1, weight: 500)), "InterVariable-Medium")
    XCTAssertEqual(face(.step(.body, weight: 600)), "InterVariable-SemiBold")
    XCTAssertEqual(face(.step(.title1, weight: 400)), "BlomusModernus-Reg")
    XCTAssertEqual(face(.step(.title1, weight: 700)), "BlomusModernus-Bold")
  }
}
