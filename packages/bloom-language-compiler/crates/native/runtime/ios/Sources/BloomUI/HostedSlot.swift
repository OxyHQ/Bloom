#if canImport(SwiftUI)
import SwiftUI

/// Placement of an existing host child, in logical points. The host owns the child and
/// its interactions. The compiled layout decides where to place it.
public struct BloomHostedSlot: Codable, Sendable, View {
  public var index: Int
  public var width: CGFloat
  public var height: CGFloat
  public init(index: Int, width: CGFloat, height: CGFloat) {
    self.index = index; self.width = width; self.height = height
  }
  public var body: some View {
    #if canImport(UIKit)
    SlotSource(index: index).frame(width: max(0, width), height: max(0, height))
    #else
    Color.clear.frame(width: max(0, width), height: max(0, height))
    #endif
  }
}

#if canImport(UIKit)
import UIKit

@MainActor public final class BloomIslandSlots: ObservableObject {
  @Published fileprivate var children: [UIView] = []

  public init() {}
  public func mount(_ child: UIView, at index: Int) {
    precondition((0...children.count).contains(index))
    children.insert(child, at: index)
  }
  public func unmount(_ child: UIView) {
    guard let index = children.firstIndex(where: { $0 === child }) else { return }
    children.remove(at: index)
    child.removeFromSuperview()
  }
  public func clear() {
    for child in children { child.removeFromSuperview() }
    children.removeAll()
  }
}

private struct IslandSlotsKey: EnvironmentKey {
  static let defaultValue: BloomIslandSlots? = nil
}
extension EnvironmentValues {
  var bloomHostedSlots: BloomIslandSlots? {
    get { self[IslandSlotsKey.self] }
    set { self[IslandSlotsKey.self] = newValue }
  }
}

private struct SlotSource: View {
  let index: Int
  @Environment(\.bloomHostedSlots) private var slots
  var body: some View {
    if let slots { RegisteredSlot(index:index, slots:slots) }
  }
}

private struct RegisteredSlot: View {
  let index: Int
  @ObservedObject var slots: BloomIslandSlots
  var body: some View {
    SlotRepresentable(child: slots.children.indices.contains(index) ? slots.children[index] : nil)
  }
}

private struct SlotRepresentable: UIViewRepresentable {
  let child: UIView?
  func makeUIView(context: Context) -> Container { Container() }
  func updateUIView(_ container: Container, context: Context) { container.attach(child) }
  static func dismantleUIView(_ container: Container, coordinator: ()) { container.attach(nil) }

  final class Container: UIView {
    private weak var hosted: UIView?
    func attach(_ child: UIView?) {
      guard child !== hosted || child?.superview !== self else { return }
      if hosted?.superview === self { hosted?.removeFromSuperview() }
      hosted = child
      if let child {
        addSubview(child)
        setNeedsLayout()
      }
    }
    override func layoutSubviews() {
      super.layoutSubviews()
      if let hosted, hosted.superview === self, hosted.frame != bounds { hosted.frame = bounds }
    }
  }
}
#endif
#endif
