#if canImport(SwiftUI)
import Testing
import SwiftUI
@testable import BloomUI
#if canImport(AppKit)
import AppKit
#endif

@Suite struct FieldTests {
  @Test @MainActor func theErrorReplacesTheHintUntilItIsCleared() {
    let field = BloomUI.Field("Name") { BloomUI.TextField(.constant(""), "Your name") }
      .description("Shown with messages")
      .required()
    #expect(field.hint == "Shown with messages")
    #expect(field.error("Missing name").hint == "Missing name")
    #expect(field.error("").hint == field.hint)
    #expect(field.error("Error").error(nil).hint == field.hint)
    #expect(field.spokenLabel == "Name *")
    #expect(field.multiple().individualLabel == nil)
    #expect(field.multiple(false).individualLabel == "Name *")
  }

  #if canImport(AppKit)
  @Test @MainActor func validationMaintainsTheMountedInputAndReleasesItsTint() {
    final class Log { var errors: [String?] = [] }
    struct Probe: View {
      @Environment(\.bloomFieldError) var error
      var log: Log
      var body: some View {
        let _ = log.errors.append(error)
        BloomUI.TextField(.constant("Ada"))
      }
    }
    let log = Log()
    func group(_ error: String?) -> some View {
      BloomUI.Field("Name") { Probe(log: log) }.error(error)
    }
    let host = NSHostingView(rootView: group(nil))
    host.frame = NSRect(x: 0, y: 0, width: 290, height: 190)
    for error in [nil, "Invalid name", ""] as [String?] {
      host.rootView = group(error)
      host.layoutSubtreeIfNeeded()
      _ = host.fittingSize
      #expect(!log.errors.isEmpty)
      #expect((log.errors.last ?? nil) == (error == "" ? nil : error))
    }
  }
  #endif
}
#endif
