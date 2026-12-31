#if canImport(SwiftUI)
import SwiftUI

// Each container indexes only its mounted items. Geometry changes during a
// scroll update the index without publishing a new value to the view tree.
@MainActor private final class SelectionIndex {
  struct Item: Equatable {
    let key: String
    let rect: CGRect
  }
  var items: [UUID: Item] = [:]
  var owner: UUID?
  var last: (id: UUID, key: String)?
}

private struct SelectionGroup: Sendable {
  let index: SelectionIndex
  let send: @MainActor @Sendable (String, String) -> Void
}

private struct SelectionHost: EnvironmentKey {
  static let defaultValue: SelectionGroup? = nil
}

private extension EnvironmentValues {
  var selectionHost: SelectionGroup? {
    get { self[SelectionHost.self] }
    set { self[SelectionHost.self] = newValue }
  }
}

extension EnvironmentValues {
  var bloomHasSelectionDrag: Bool { selectionHost != nil }
}

private struct SelectionContainer: ViewModifier {
  let action: @MainActor (String, String) -> Void
  @State private var index = SelectionIndex()

  func body(content: Content) -> some View {
    content.environment(\.selectionHost, SelectionGroup(index: index, send: action))
  }
}

private struct SelectableItem: ViewModifier {
  let key: String
  @Environment(\.selectionHost) private var host
  @State private var token = UUID()
  @GestureState private var tracking = false

  private func begin(_ host: SelectionGroup) {
    guard host.index.owner == nil else { return }
    host.index.owner = token
    host.index.last = (token, key)
    host.send(key, "began")
  }

  private func move(_ point: CGPoint, in host: SelectionGroup) {
    guard host.index.owner == token else { return }
    let index = host.index
    if let last = index.last, index.items[last.id]?.rect.contains(point) == true { return }
    guard let (id, hit) = index.items.first(where: { $0.value.rect.contains(point) }), hit.key != index.last?.key else { return }
    index.last = (id, hit.key)
    host.send(hit.key, "changed")
  }

  private func finish(_ host: SelectionGroup, phase: String) {
    guard host.index.owner == token, let last = host.index.last else { return }
    host.index.owner = nil
    host.index.last = nil
    host.send(last.key, phase)
  }

  @ViewBuilder func body(content: Content) -> some View {
    if let host, !key.isEmpty {
      // A scroll or horizontal swipe can win until the hold is recognized.
      let gesture = LongPressGesture(minimumDuration: 0.44, maximumDistance: 10)
        .sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .global))
        .updating($tracking) { _, value, _ in value = true }
        .onChanged { value in
          guard case let .second(true, drag) = value else { return }
          begin(host)
          if let drag { move(drag.location, in: host) }
        }
        .onEnded { value in
          guard case let .second(true, drag) = value else { finish(host, phase: "cancelled"); return }
          begin(host)
          if let drag { move(drag.location, in: host) }
          finish(host, phase: "ended")
        }
      content
        .contentShape(Rectangle())
        .highPriorityGesture(gesture)
        .onGeometryChange(for: SelectionIndex.Item.self) { proxy in
          SelectionIndex.Item(key: key, rect: proxy.frame(in: .global))
        } action: { host.index.items[token] = $0 }
        .onChange(of: tracking) { _, active in if !active { finish(host, phase: "cancelled") } }
        .onDisappear {
          host.index.items[token] = nil
          finish(host, phase: "cancelled")
        }
    } else {
      content
    }
  }
}

extension View {
  public func bloomSelectionItem(_ key: String) -> some View { modifier(SelectableItem(key: key)) }
  public func bloomOnSelectionDrag(_ action: @escaping @MainActor (String, String) -> Void) -> some View {
    modifier(SelectionContainer(action: action))
  }
}
#endif
