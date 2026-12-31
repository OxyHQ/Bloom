#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// The separator owns the gap. Drag coordinates are global so moving the gap
/// while resizing never changes the distance relative to the initial touch.
public struct ResizeHandle: View {
  private let resize: @MainActor (Double) -> Void
  private var start: (@MainActor () -> Void)?
  private var finish: (@MainActor () -> Void)?
  private var nudge: (@MainActor (Double) -> Void)?
  private var direction = Tokens.Axis.vertical
  private var handleStyle = Tokens.ResizeHandleStyle.grip
  private var hitDepth: Double?
  private var name = "Resize panels"
  @Environment(\.layoutDirection) private var layoutDirection
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var dragging = false
  @GestureState private var tracking = false
  @State private var hovering = false
  @FocusState private var focused: Bool

  public init(_ resize: @escaping @MainActor (Double) -> Void) { self.resize = resize }
  public func onResizeStart(_ run: @escaping @MainActor () -> Void) -> Self { var h = self; h.start = run; return h }
  public func onResizeEnd(_ run: @escaping @MainActor () -> Void) -> Self { var h = self; h.finish = run; return h }
  public func onNudge(_ run: @escaping @MainActor (Double) -> Void) -> Self { var h = self; h.nudge = run; return h }
  public func axis(_ axis: Tokens.Axis) -> Self { var h = self; h.direction = axis; return h }
  public func style(_ style: Tokens.ResizeHandleStyle) -> Self { var h = self; h.handleStyle = style; return h }
  public func bloomLabel(_ value: String) -> Self { var h = self; h.name = value; return h }
  public func thickness(_ length: Tokens.Space) -> Self { thickness(length.value) }
  public func thickness(_ value: Double) -> Self { var h = self; h.hitDepth = value; return h }

  private var horizontal: Bool { direction == .horizontal }
  private var sign: Double { !horizontal && layoutDirection == .rightToLeft ? -1 : 1 }
  private func end() {
    guard dragging else { return }
    dragging = false
    finish?()
  }

  @ViewBuilder private var handle: some View {
    let ink = palette.color(BloomColor(.foreground))
    let active = hovering || focused
    if handleStyle == .pill {
      Capsule().fill(ink)
        .frame(width: horizontal ? 36 : 4, height: horizontal ? 4 : 36)
        .opacity(dragging ? 0.55 : active ? 0.32 : 0)
    } else {
      RoundedRectangle(cornerRadius: 4)
        .fill(palette.color(BloomColor(.background)))
        .overlay { RoundedRectangle(cornerRadius: 4).stroke(ink.opacity(0.28), lineWidth: 0.5) }
        .overlay {
          SwiftUI.HStack(spacing: 2) {
            ForEach(0..<3, id: \.self) { _ in Capsule().fill(ink.opacity(0.5)).frame(width: 1, height: 12) }
          }
        }
        .frame(width: 15, height: 25)
        .rotationEffect(.degrees(horizontal ? 90 : 0))
        .opacity(dragging || active ? 1 : 0)
    }
  }

  public var body: some View {
    let inset = max(0, ((hitDepth ?? (handleStyle == .pill ? 12 : 20)) - 8) / 2)
    SwiftUI.Color.clear
      .frame(width: horizontal ? nil : 8, height: horizontal ? 8 : nil)
      .overlay { handle.allowsHitTesting(false) }
      .contentShape(Rectangle().inset(by: -inset))
      #if !os(tvOS)
      .gesture(DragGesture(minimumDistance: 2, coordinateSpace: .global)
        .updating($tracking) { _, value, _ in value = true }
        .onChanged { drag in
          if !dragging { dragging = true; start?() }
          resize(sign * (horizontal ? drag.translation.height : drag.translation.width))
        }
        .onEnded { drag in
          resize(sign * (horizontal ? drag.translation.height : drag.translation.width))
          end()
        })
      .onChange(of: tracking) { _, active in if !active { end() } }
      .onHover { hovering = $0 }
      #endif
      .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: dragging || hovering || focused)
      .focusable(nudge != nil)
      .focused($focused)
      .onKeyPress { press in
        guard let nudge else { return .ignored }
        if press.key == (horizontal ? .upArrow : .leftArrow) { nudge(-16 * sign); return .handled }
        if press.key == (horizontal ? .downArrow : .rightArrow) { nudge(16 * sign); return .handled }
        return .ignored
      }
      .accessibilityElement()
      .accessibilityLabel(name)
      .accessibilityAdjustableAction { value in
        switch value {
        case .increment: nudge?(16)
        case .decrement: nudge?(-16)
        @unknown default: break
        }
      }
      .onDisappear { end() }
  }
}
#endif
