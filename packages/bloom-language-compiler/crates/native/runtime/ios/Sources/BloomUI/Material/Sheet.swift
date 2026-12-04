// The detached sheet: today's Bloom sheet on iOS (src/bottom-sheet/BottomSheetBase.tsx,
// pan-dismiss.ts, src/dialog/SheetShell.tsx), which the system's `.sheet` cannot draw (it is
// attached to the screen's edges). It floats 16 from the sides and the bottom, rounded all round,
// on the one material, over `BloomBackdrop`; it rises with the sheet spring, follows a drag down
// (a drag up gives a third), and closes past the dismiss rule, the backdrop fading with it. Menus
// and selects present as this sheet on iOS, as today.
#if canImport(SwiftUI)
import SwiftUI

/// The sheet's numbers (today's), in points.
public enum BloomSheetMetrics {
  public static let gap = 16.0
  /// SheetShell's (menus, selects, context menus); the raw BottomSheet's is 24, a Dialog's 28.
  public static let radius = 20.0
  public static let maxWidth = 500.0
  public static let padding = 20.0
  /// The grabber: 35 × 5, radius 3, 8 from the top of a 20 tall strip, the foreground at 0.5.
  public static let grabber = (width: 35.0, height: 5.0, top: 8.0, strip: 20.0)
  /// The backdrop's dim (SheetShell and Dialog pass 0.7; the library's own default is 0.28).
  public static let dim = 0.7
  /// A drag above the rest moves the sheet a third as far.
  public static let overdrag = 0.3
  /// How far the sheet shrinks as it travels the screen's height (1 → 0.95).
  public static let travelScale = 0.05

  /// pan-dismiss.ts: close on a fling down, or past the distance unless flung back up.
  public static func closes(distance: Double, velocity: Double, screenHeight: Double) -> Bool {
    velocity > 900 || (distance > max(140, 0.25 * screenHeight) && velocity > -300)
  }
}

// A nested presenter can be a button inside the rounded card. Its layer belongs to the
// covering viewport, outside the parent card's clip, drag gesture and content padding.
private struct NestedSheet: Identifiable {
  let id: Namespace.ID
  let view: AnyView
}
private struct NestedSheets: PreferenceKey {
  static var defaultValue: [NestedSheet] { [] }
  static func reduce(value: inout [NestedSheet], nextValue: () -> [NestedSheet]) { value += nextValue() }
}
private struct InDetachedSheet: EnvironmentKey { static let defaultValue = false }
private extension EnvironmentValues {
  var inDetachedSheet: Bool {
    get { self[InDetachedSheet.self] }
    set { self[InDetachedSheet.self] = newValue }
  }
}

private struct SheetPresentations: ViewModifier {
  func body(content: Content) -> some View {
    content.overlayPreferenceValue(NestedSheets.self) { requests in
      SwiftUI.ZStack { ForEach(requests) { $0.view } }
    }
    .transformPreference(NestedSheets.self) { $0.removeAll() }
  }
}

private struct SheetAccessibilityName: ViewModifier {
  let label: String?
  func body(content: Content) -> some View {
    if let label { content.accessibilityLabel(SwiftUI.Text(verbatim: label)) } else { content }
  }
}

private struct SheetShape: Shape {
  var radius: CGFloat
  var detached: Bool
  func path(in rect: CGRect) -> Path {
    var path = RoundedRectangle(cornerRadius: radius, style: .continuous).path(in: rect)
    if !detached {
      path.addRect(CGRect(x: rect.minX, y: rect.midY, width: rect.width, height: rect.height / 2))
    }
    return path
  }
}

private struct DetachedSheet<Body: View>: ViewModifier {
  @Binding var isPresented: Bool
  let radius: Double
  let maxWidth: Double
  let material: BloomMaterial
  let detached: Bool
  let showDragIndicator: Bool
  let label: String?
  let sheet: () -> Body
  @Environment(\.inDetachedSheet) private var nested
  @Namespace private var identity

  func body(content: Content) -> some View {
    if nested {
      content.preference(key: NestedSheets.self, value: [
        NestedSheet(id: identity, view: AnyView(presentation))
      ])
    } else {
      content.accessibilityHidden(isPresented).overlay { presentation }
    }
  }

  private var presentation: some View {
    SheetLayer(isPresented: $isPresented, radius: radius, maxWidth: maxWidth, material: material, detached: detached,
      showDragIndicator: showDragIndicator, label: label, sheet: sheet)
  }
}

private struct SheetLayer<Body: View>: View {
  @Binding var isPresented: Bool
  let radius: Double
  let maxWidth: Double
  let material: BloomMaterial
  let detached: Bool
  let showDragIndicator: Bool
  let label: String?
  let sheet: () -> Body
  @State private var offset = 0.0
  @State private var height = 1.0
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    GeometryReader { proxy in
      SwiftUI.ZStack(alignment: .bottom) {
        SwiftUI.ZStack {
          if isPresented {
            BloomBackdrop(progress: min(max(1 - offset / max(height, 1), 0), 1), dim: BloomSheetMetrics.dim)
              .onTapGesture { isPresented = false }
              .transition(.opacity)
          }
        }
        .animation(BloomMotion.sheetFade, value: isPresented)
        SwiftUI.ZStack(alignment: .bottom) {
          if isPresented { card(proxy).transition(.move(edge: .bottom)) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
        .animation(isPresented ? BloomMotion.sheet() : BloomMotion.sheetLeave, value: isPresented)
      }
      .modifier(SheetPresentations())
    }
    .ignoresSafeArea()
    .allowsHitTesting(isPresented)
    .accessibilityHidden(!isPresented)
    .onChange(of: isPresented) { open in if open { offset = 0 } }
  }

  private func card(_ proxy: GeometryProxy) -> some View {
    let screen = Double(proxy.size.height)
    let width = Double(proxy.size.width)
    let side = detached ? max(BloomSheetMetrics.gap, (width - maxWidth) / 2) : 0
    let bottom = detached ? Double(proxy.safeAreaInsets.bottom) + BloomSheetMetrics.gap : 0
    let shape = SheetShape(radius: CGFloat(radius), detached: detached)
    return SwiftUI.VStack(spacing: 0) {
      if showDragIndicator {
        Capsule()
        .fill(palette.color(BloomColor(.foreground, opacity: 0.5)))
        .frame(width: CGFloat(BloomSheetMetrics.grabber.width), height: CGFloat(BloomSheetMetrics.grabber.height))
        .padding(.top, CGFloat(BloomSheetMetrics.grabber.top))
        .frame(height: CGFloat(BloomSheetMetrics.grabber.strip), alignment: .top)
        .onTapGesture { isPresented = false }
        .accessibilityLabel("Close")
      }
      sheet()
        .environment(\.inDetachedSheet, true)
        .padding(CGFloat(BloomSheetMetrics.padding))
        .padding(.bottom, detached ? 0 : proxy.safeAreaInsets.bottom)
    }
    .frame(maxWidth: .infinity)
    .bloomMaterial(material, in: shape)
    .clipShape(shape)
    .background {
      GeometryReader { sheet in
        SwiftUI.Color.clear
          .onAppear { height = Double(sheet.size.height) + bottom }
          .onChange(of: sheet.size.height + bottom) { height = Double($0) }
      }
    }
    .padding(.horizontal, CGFloat(side))
    .padding(.bottom, CGFloat(bottom))
    .scaleEffect(CGFloat(1 - BloomSheetMetrics.travelScale * min(max(offset, 0) / max(screen, 1), 1)), anchor: .bottom)
    .offset(y: CGFloat(offset))
    .gesture(drag(screen: screen))
    .accessibilityElement(children: .contain)
    .modifier(SheetAccessibilityName(label: label))
    .accessibilityAddTraits(.isModal)
    .accessibilityAction(.escape) { isPresented = false }
  }

  private func drag(screen: Double) -> some Gesture {
    DragGesture(minimumDistance: 8)
      .onChanged { value in
        let dy = Double(value.translation.height)
        var t = Transaction()
        t.disablesAnimations = true
        withTransaction(t) { offset = dy >= 0 ? dy : dy * BloomSheetMetrics.overdrag }
      }
      .onEnded { value in
        let distance = Double(value.translation.height)
        let velocity = Double(value.velocity.height)
        if BloomSheetMetrics.closes(distance: distance, velocity: velocity, screenHeight: screen) {
          isPresented = false
        } else {
          withAnimation(BloomMotion.sheet(velocity: velocity / max(height, 1))) { offset = 0 }
        }
      }
  }
}

extension View {
  /// The standalone scene owns every sheet's viewport, including one requested by a tiny label.
  /// Embedded islands that present from a native full-screen cover can use the modifier directly.
  public func bloomSheetHost() -> some View {
    environment(\.inDetachedSheet, true)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .modifier(SheetPresentations())
  }

  /// Presents `content` as Bloom's detached sheet while `isPresented` (a menu, a select, a
  /// sheet route). Applied at the root of what it covers (the navigation does).
  public func bloomDetachedSheet<Content: View>(
    isPresented: Binding<Bool>, radius: Double = BloomSheetMetrics.radius, maxWidth: Double = BloomSheetMetrics.maxWidth,
    material: Tokens.SheetMaterial = .surface, detached: Bool = true,
    showDragIndicator: Bool = true, label: String? = nil,
    @ViewBuilder content: @escaping () -> Content
  ) -> some View {
    modifier(DetachedSheet(isPresented: isPresented, radius: radius, maxWidth: maxWidth, material: material == .flat ? .solid(.background) : .glass(.regular),
      detached: detached, showDragIndicator: showDragIndicator, label: label, sheet: content))
  }
}
#endif
