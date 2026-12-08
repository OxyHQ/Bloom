import SwiftUI
import UIKit
import BloomUI

@MainActor func registerMeasuredNote() {
  BloomIslands.register("MeasuredNote") { text, _ in
    AnyView(SwiftUI.Text(verbatim: text).font(.body).padding(6))
  }
}

private struct NoteHost: UIViewControllerRepresentable {
  let text: String
  let large: Bool
  let report: (CGSize) -> Void
  func makeUIViewController(context: Context) -> BloomIslandController { BloomIslandController() }
  func updateUIViewController(_ controller: BloomIslandController, context: Context) {
    if #available(iOS 17, *) {
      controller.traitOverrides.preferredContentSizeCategory = large ? .accessibilityExtraExtraLarge : .large
    }
    controller.onContentSizeChange = report
    controller.update(name: "MeasuredNote", key: "", props: text, preset: "", scheme: "", colors: "", measureContent: true)
  }
}

struct MeasuredPanel: View {
  @State private var narrow = false
  @State private var short = false
  @State private var large = false
  @State private var size = CGSize.zero

  var body: some View {
    SwiftUI.VStack {
      NoteHost(text: short ? "One" : "Content wraps to fit the width supplied by the enclosing screen without clipping a description.", large: large) {
        size = $0
      }.frame(width: narrow ? 126 : 280, height: size.height)
      SwiftUI.Text("\(Int(size.width))").accessibilityIdentifier("measured-width")
      SwiftUI.Text("\(Int(size.height))").accessibilityIdentifier("measured-height")
      SwiftUI.Button("Change width") { narrow.toggle() }
      SwiftUI.Button("Change content") { short.toggle() }
      SwiftUI.Button("Large text") { large.toggle() }
    }
  }
}
