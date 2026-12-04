#if canImport(SwiftUI)
import SwiftUI

/// A continuous touch track with discrete, labelled values for keyboards and VoiceOver.
public struct DetentTrack: View {
  @Binding private var value: Int
  private let labels: [String]
  private let onCommit: (() -> Void)?
  @Environment(\.bloomInk) private var style
  @Environment(\.bloomPalette) private var palette
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.layoutDirection) private var direction
  @Environment(\.isEnabled) private var enabled
  @GestureState private var draggingFraction: CGFloat?
  @State private var selectionEvents = 0

  public init(_ value: Binding<Int>, _ labels: [String], _ onCommit: (() -> Void)? = nil) {
    _value = value
    self.labels = labels
    self.onCommit = onCommit
  }

  private var selected: Int { min(max(value, 0), max(labels.count - 1, 0)) }
  private var interactive: Bool { enabled && labels.count > 1 }

  private func select(_ next: Int) {
    guard interactive, labels.indices.contains(next), next != selected else { return }
    value = next
    selectionEvents &+= 1
  }

  private static let inset: CGFloat = 36
  private func fraction(_ x: CGFloat, width: CGFloat) -> CGFloat {
    let length = width - 2 * Self.inset
    guard length > 0 else { return labels.count > 1 ? CGFloat(selected) / CGFloat(labels.count - 1) : 0 }
    let physical = min(max((x - Self.inset) / length, 0), 1)
    return direction == .rightToLeft ? 1 - physical : physical
  }

  private func update(_ x: CGFloat, width: CGFloat) {
    select(Int((fraction(x, width: width) * CGFloat(max(0, labels.count - 1))).rounded()))
  }

  private var track: some View {
    GeometryReader { bounds in
      let count = labels.count
      let rtl = direction == .rightToLeft
      SwiftUI.Canvas { context, size in
        let inset = min(Self.inset, size.width / 2)
        let y = size.height / 2
        let distance = size.width - 2 * inset
        func x(_ fraction: CGFloat) -> CGFloat {
          inset + (rtl ? 1 - fraction : fraction) * distance
        }
        let rail = CGRect(origin: .zero, size: size)
        let capsule = SwiftUI.Path(roundedRect: rail, cornerRadius: y)
        context.fill(capsule, with: .color(palette.color(.surface)))
        context.stroke(SwiftUI.Path(roundedRect: rail.insetBy(dx: 0.5, dy: 0.5), cornerRadius: max(0, y - 0.5)),
                       with: .color(palette.color(contrast == .increased ? .foreground : .border)), lineWidth: 1)
        guard count > 0 else { return }
        let progress = draggingFraction ?? (count > 1 ? CGFloat(selected) / CGFloat(count - 1) : 0)
        let origin = x(0), point = x(progress), radius = min(24, inset)
        let fill = CGRect(x: min(origin, point) - radius, y: y - radius,
                          width: abs(point - origin) + 2 * radius, height: 2 * radius)
        let tint = style.foregroundSource == nil ? palette.color(.primary) : style.foregroundColor(in: palette)
        context.fill(SwiftUI.Path(roundedRect: fill, cornerRadius: radius), with: .color(tint))
        for index in labels.indices {
          let fraction = count > 1 ? CGFloat(index) / CGFloat(count - 1) : 0
          let r = min(6, inset)
          let dot = CGRect(x: x(fraction) - r, y: y - r, width: 2 * r, height: 2 * r)
          context.fill(SwiftUI.Path(ellipseIn: dot), with: .color(fraction <= progress ? palette.color(.onPrimary) : palette.color(contrast == .increased ? .foreground : .muted)))
        }
        let r = min(20, radius)
        let thumb = CGRect(x: point - r, y: y - r, width: 2 * r, height: 2 * r)
        context.fill(SwiftUI.Path(ellipseIn: thumb), with: .color(palette.color(.onPrimary)))
      }
      .contentShape(Rectangle())
      .gesture(DragGesture(minimumDistance: 0)
        .updating($draggingFraction) { event, state, _ in
          guard interactive else { return }
          state = fraction(event.location.x, width: bounds.size.width)
        }
        .onChanged { event in update(event.location.x, width: bounds.size.width) }
        .onEnded { event in
          guard interactive else { return }
          update(event.location.x, width: bounds.size.width)
          onCommit?()
        })
    }
    .frame(height: 72)
    .accessibilityElement(children: .ignore)
    .accessibilityValue(SwiftUI.Text(verbatim: labels.indices.contains(selected) ? labels[selected] : ""))
    .accessibilityAdjustableAction { adjustment in
      switch adjustment {
      case .increment: select(selected + 1)
      case .decrement: select(selected - 1)
      @unknown default: break
      }
    }
    .disabled(!interactive)
    .bloomHaptic(.selection, trigger: selectionEvents)
  }

  @ViewBuilder private var accessibleTrack: some View {
    if let onCommit, interactive { track.accessibilityAction(.default) { onCommit() } }
    else { track }
  }

  public var body: some View {
    if #available(iOS 17, macOS 14, *) {
      accessibleTrack.focusable()
        .onKeyPress(.leftArrow) {
          guard interactive else { return .ignored }
          select(selected + (direction == .rightToLeft ? 1 : -1))
          return .handled
        }
        .onKeyPress(.rightArrow) {
          guard interactive else { return .ignored }
          select(selected + (direction == .rightToLeft ? -1 : 1))
          return .handled
        }
        .onKeyPress(keys: [.return], phases: .down) { _ in
          guard let onCommit, interactive else { return .ignored }
          onCommit()
          return .handled
        }
    } else {
      accessibleTrack
    }
  }
}
#endif
