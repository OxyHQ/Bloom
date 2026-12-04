#if canImport(SwiftUI)
import SwiftUI

/// A horizontal series of labelled stops. The labels are supplied by the app in reading order.
public struct DetentTrack: View {
  @Binding private var value: Int
  private let labels: [String]
  @Environment(\.bloomPalette) private var palette
  @Environment(\.layoutDirection) private var direction
  @Environment(\.isEnabled) private var enabled
  @State private var selectionEvents = 0

  public init(_ value: Binding<Int>, _ labels: [String]) {
    _value = value
    self.labels = labels
  }

  private var selected: Int { min(max(value, 0), max(labels.count - 1, 0)) }

  /// Programmatic changes and first layout are silent. An unchanged stop does not tick again.
  private func select(_ next: Int) {
    guard enabled, labels.indices.contains(next), next != selected else { return }
    value = next
    selectionEvents &+= 1
  }

  private func fromTouch(_ x: CGFloat, width: CGFloat) -> Int {
    let length = width - 2 * Self.inset
    guard labels.count > 1, length > 0 else { return selected }
    let physical = min(max((x - Self.inset) / length, 0), 1)
    let position = direction == .rightToLeft ? 1 - physical : physical
    return Int((position * CGFloat(labels.count - 1)).rounded())
  }

  private static let height: CGFloat = 44
  private static let inset: CGFloat = 22
  private static let thumb: CGFloat = 36
  private static let tick: CGFloat = 5

  private var track: some View {
    GeometryReader { bounds in
      let count = labels.count
      SwiftUI.Canvas { context, size in
        let width = size.width
        let centerY = size.height / 2
        let diameter = min(Self.thumb, min(size.width, size.height))
        let inset = min(Self.inset, width / 2)
        let distance = max(0, width - 2 * inset)
        func x(_ index: Int) -> CGFloat {
          guard count > 1 else { return width / 2 }
          let fraction = CGFloat(index) / CGFloat(count - 1)
          return inset + (direction == .rightToLeft ? 1 - fraction : fraction) * distance
        }
        let capsule = SwiftUI.Path(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: size.height / 2)
        context.fill(capsule, with: .color(palette.color(.mutedFill)))
        guard count > 0 else { return }
        let point = x(selected)
        var fill = context
        let leading = direction == .rightToLeft ? point : 0
        let length = direction == .rightToLeft ? width - point : point
        fill.clip(to: SwiftUI.Path(CGRect(x: leading, y: 0, width: length, height: size.height)))
        fill.fill(capsule, with: .color(palette.color(.primary)))
        // The thumb covers the selected tick, leaving one mark on each remaining stop.
        for index in labels.indices where index != selected {
          let dot = CGRect(x: x(index) - Self.tick / 2, y: centerY - Self.tick / 2, width: Self.tick, height: Self.tick)
          let ink = index < selected ? palette.color(.onPrimary) : palette.color(.foreground).opacity(0.5)
          context.fill(SwiftUI.Path(ellipseIn: dot), with: .color(ink))
        }
        let thumb = CGRect(x: point - diameter / 2, y: centerY - diameter / 2, width: diameter, height: diameter)
        context.fill(SwiftUI.Path(ellipseIn: thumb), with: .color(palette.color(.foreground)))
        context.fill(SwiftUI.Path(ellipseIn: thumb.insetBy(dx: 2.5, dy: 2.5)), with: .color(palette.color(.background)))
      }
      .contentShape(Rectangle())
      .gesture(DragGesture(minimumDistance: 0).onChanged { event in
        select(fromTouch(event.location.x, width: bounds.size.width))
      })
    }
    .frame(height: Self.height)
    .accessibilityElement(children: .ignore)
    .accessibilityValue(SwiftUI.Text(verbatim: labels.indices.contains(selected) ? labels[selected] : ""))
    .accessibilityAdjustableAction { adjustment in
      switch adjustment {
      case .increment: select(selected + 1)
      case .decrement: select(selected - 1)
      @unknown default: break
      }
    }
    .disabled(!enabled || labels.count < 2)
    .bloomHaptic(.selection, trigger: selectionEvents)
  }

  public var body: some View {
    if #available(iOS 17, macOS 14, *) {
      track.focusable()
        .onKeyPress(.leftArrow) {
          select(selected + (direction == .rightToLeft ? 1 : -1))
          return .handled
        }
        .onKeyPress(.rightArrow) {
          select(selected + (direction == .rightToLeft ? -1 : 1))
          return .handled
        }
    } else {
      track
    }
  }
}
#endif
