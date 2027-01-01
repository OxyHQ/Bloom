#if canImport(SwiftUI)
import Bloom
import SwiftUI

/// The view owns the observation and its cancellation. SwiftUI tears its
/// task down on disappearance, or before installing a different identity.
private struct QueryObserver<T>: ViewModifier {
  let reader: QueryReader<T>
  let request: QueryRequest<T>
  @Environment(\.scenePhase) private var phase

  func body(content: Content) -> some View {
    content
      .task(id: request.identity) { @MainActor in await reader.observe(request) }
      .onChange(of: phase, initial: true) { _, value in reader.focus(value == .active, request: request) }
      .onScreenFocus(initial: false) { reader.screenFocused(request) }
  }
}

extension View {
  public func bloomQuery<T>(_ reader: QueryReader<T>, _ request: QueryRequest<T>) -> some View {
    modifier(QueryObserver(reader: reader, request: request))
  }
}
#endif
