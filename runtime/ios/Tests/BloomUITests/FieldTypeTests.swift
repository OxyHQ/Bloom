#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

/// A field's `.font`s set the words typed (a code in a box of its own: `.font("24").font(.mono)`), and a face keeps the size it is
/// set in, on a text too.
@MainActor @Suite struct FieldTypeTests {
  @Test func aFaceKeepsTheSizeASizeOrAStepSets() {
    var type = BloomInk()
    type.pointSize = 24
    type.setFont(.mono)
    #expect(type.fieldStyle.size == 24)
    #expect(type.fieldStyle.family == BloomTextStyle.monoFamily)
    // A field with no `.font` is the body's.
    #expect(BloomInk().fieldStyle == BloomTextStyle.step(.body))
    // A step replaces a size, the face stays.
    type.setFont(.title2)
    #expect(type.fieldStyle.size == BloomTextStyle.step(.title2).size)
    #expect(type.fieldStyle.family == BloomTextStyle.monoFamily)
  }

  @Test func aTextsMonoFaceKeepsItsSize() {
    let code = BloomUI.Text("BCDF-2345").bloomFont(24).bloomFont(.mono)
    #expect(code.textRuns.first?.ink.pointSize == 24)
    #expect(code.textRuns.first?.ink.face == .mono)
    #expect(BloomTextStyle.step(.body).inFace(.systemMono).family == BloomTextStyle.systemMonoFamily)
    #expect(BloomTextStyle.step(.body).inFace(nil) == BloomTextStyle.step(.body))
  }

  @Test func aFieldTakesItsFontAndAlignment() {
    let draft = Binding.constant("BCDF-2345")
    _ = BloomUI.TextField(draft, "Code").bloomFont(24).bloomFont(.mono).textAlign(.center)
    _ = BloomUI.SecureField(draft, "Pin").bloomFont(.mono).textAlign(.end)
    _ = BloomUI.TextEditor(draft, "Notes").bloomFont(.lg).bloomFont(.mono)
  }
}
#endif
