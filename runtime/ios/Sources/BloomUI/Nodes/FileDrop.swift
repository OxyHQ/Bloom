// `FileDrop(onDrop:onPaste:) { … }` (stdlib/Bloom/FileDrop.bloom): files dropped onto a view, the web's drag and drop, and files pasted
// into it. A phone's files come from the pickers, so on iOS, as on Android, it draws its content as it is.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct FileDrop<Content: View>: View {
  let onDrop: ([PickedDocument]) -> Void
  let onPaste: (([PickedDocument]) -> Void)?
  let content: Content

  public init(
    onDrop: @escaping ([PickedDocument]) -> Void,
    onPaste: (([PickedDocument]) -> Void)? = nil,
    @ViewBuilder content: () -> Content
  ) {
    self.onDrop = onDrop
    self.onPaste = onPaste
    self.content = content()
  }

  public var body: some View { content }
}
#endif
