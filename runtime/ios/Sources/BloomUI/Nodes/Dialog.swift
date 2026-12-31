// `Dialog(content).presented($open)` and `Deferred { … } placeholder: { … }`, ported from the Kotlin runtime: a dialog is Bloom's
// sheet (`BloomDialog` over `BloomSheet`, Sheets.kt): Bloom's one backdrop (the scrim) and the overlay glass (ADR 0015), its buttons
// Bloom Buttons; a deferred view is drawn at once (one binary holds every view, as Kotlin's one APK does).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// A dialog's button (`.buttons([{ label, color, onPress, disabled, loading, shouldCloseOnPress }])`, Bloom's DialogAction):
/// `color` is `default` (solid, accent), `secondary` (the toolbar's glass, neutral), `cancel` (subtle, neutral) or `destructive`
/// (solid, danger).
public struct DialogButton: BloomOptions {
  public var label: String = ""
  public var color: Tokens.DialogActionColor?
  public var onPress: (@MainActor () -> Void)?
  public var disabled: Bool?
  public var loading: Bool?
  public var shouldCloseOnPress: Bool?
  public var initialFocus: Bool?
  public var testID: String?
  public init() {}

  /// The Button's style and tone for the colour.
  public var look: (style: Tokens.ButtonStyle, tint: Tokens.ButtonTint) {
    switch color ?? .default {
    case .secondary: (.glass, .neutral)
    case .cancel: (.subtle, .neutral)
    case .destructive: (.solid, .danger)
    case .default: (.solid, .accent)
    }
  }
}

/// A dialog's buttons (Android's `DialogActions` in ActionsAfterExit.kt, the DOM's `afterExit`): a press of a closing one asks the dialog to close and keeps its
/// action, which runs once the dialog has gone, after `.onDismissed`, in the order they were pressed; one with `shouldCloseOnPress: false`
/// runs its action at once and leaves the dialog up. Reopened before it has gone, the dialog keeps them for its next leaving. A plain
/// reference: it publishes nothing and drives no drawing.
@MainActor public final class DialogActions {
  private var afterExit: [@MainActor () -> Void] = []

  public init() {}

  /// A button pressed: `closes` is its `shouldCloseOnPress`, `close` asks the dialog to close.
  public func press(closes: Bool, action: (@MainActor () -> Void)?, close: () -> Void) {
    guard closes else {
      action?()
      return
    }
    if let action { afterExit.append(action) }
    close()
  }

  /// The dialog has gone, its exit finished: `onDismissed` (`.onDismissed`), then each closing button's action.
  public func gone(_ onDismissed: (@MainActor () -> Void)?) {
    onDismissed?()
    let queued = afterExit
    afterExit = []
    for run in queued { run() }
  }
}

/// The optional breakpoint overrides of a dialog's placement, built by the backend as `.with { $0.md = .center }`.
public struct DialogTiers: BloomOptions, Sendable {
  public var sm: Tokens.DialogPlacement?
  public var md: Tokens.DialogPlacement?
  public var lg: Tokens.DialogPlacement?
  public var xl: Tokens.DialogPlacement?
  public init() {}

  /// The widest named tier reached by this window wins, including the breakpoint itself.
  func placement(at width: CGFloat, base: Tokens.DialogPlacement) -> Tokens.DialogPlacement {
    if let xl, width >= Tokens.Breakpoint.xl.value { return xl }
    if let lg, width >= Tokens.Breakpoint.lg.value { return lg }
    if let md, width >= Tokens.Breakpoint.md.value { return md }
    if let sm, width >= Tokens.Breakpoint.sm.value { return sm }
    return base
  }
}

/// SwiftUI positions and transitions from semantic edges. Convert physical
/// edges once, before holding the surface for the lifetime of an opening.
enum DialogSurface: Equatable {
  case bottom, center, side(SwiftUI.HorizontalEdge)

  var alignment: Alignment {
    switch self {
    case .bottom: return .bottom
    case .center: return .center
    case .side(let edge): return edge == .leading ? .leading : .trailing
    }
  }

  var transition: AnyTransition {
    switch self {
    case .bottom: return .move(edge: .bottom)
    case .center: return .scale(scale: 0.96).combined(with: .opacity)
    case .side(let edge): return .move(edge: edge == .leading ? .leading : .trailing)
    }
  }
}

/// Only the default centre falls back to a sheet in a narrow window.
struct DialogPresentation {
  var base: Tokens.DialogPlacement = .center
  var tiers = DialogTiers()
  var width: Tokens.Length?
  var maxWidth: Double?
  var heightRatio: Double?

  var scrollable = true

  func surface(at width: CGFloat, direction: LayoutDirection) -> DialogSurface {
    switch tiers.placement(at: width, base: base) {
    case .bottom: return .bottom
    case .center: return width >= Tokens.Breakpoint.md.value ? .center : .bottom
    case .start: return .side(.leading)
    case .end: return .side(.trailing)
    case .left: return .side(direction == .leftToRight ? .leading : .trailing)
    case .right: return .side(direction == .leftToRight ? .trailing : .leading)
    }
  }

  /// A side panel leaves room to tap outside, even on a narrow window.
  func sideWidth(in viewport: CGFloat) -> CGFloat {
    let available = max(0, viewport - BloomDialogMetrics.sideGutter)
    let requested: CGFloat
    switch width?.measure {
    case .points(let points): requested = points
    case .fraction(let share): requested = viewport * share
    default: requested = BloomDialogMetrics.sideWidth
    }
    return max(0, min(requested, maxWidth ?? available, available))
  }

  func widthLimit(available: CGFloat, centered: Bool) -> CGFloat {
    let limit = max(0, maxWidth ?? (centered ? BloomDialogMetrics.cardMaxWidth : BloomSheetMetrics.maxWidth))
    switch width?.measure {
    case .points(let points): return min(limit, max(0, points))
    case .fraction(let share): return min(limit, max(0, available * share))
    default: return limit
    }
  }
}

extension View {
  /// Keep the dialog mounted through dismissal so its sheet can finish leaving and run its closing actions.
  /// The scene's sheet host presents the panel. Its source adds no space to the opener.
  public func bloomDialog<Panel: View>(_ isPresented: Binding<Bool>, _ dialog: Dialog<Panel>) -> some View {
    overlay { dialog.presented(isPresented) }
  }
}

/// The dialog's numbers.
public enum BloomDialogMetrics {
  /// A dialog's corner (the sheet's is 20).
  public static let radius = 28.0
  /// The centred card's defaults, as in Android's DialogPanelGeometry.
  static let cardMaxWidth = 480.0
  static let cardGutter: CGFloat = 20
  static let sideWidth: CGFloat = 460
  static let sideGutter: CGFloat = 24
  static let cardMaxHeightRatio = 0.9
  /// The title: 22 on 30, semibold, 16 above the content (4 above a message).
  public static let titleSize = 22.0
  public static let titleLeading = 30.0
  /// The buttons, one above the other, 8 apart.
  public static let buttonGap = 8.0
  /// The sheet's own body padding, which a dialog's `.padding` replaces.
  public static let sheetPadding = BloomSheetMetrics.padding
  /// The correction that turns the sheet's padding into the dialog's: `padding - sheet's`.
  public static func paddingCorrection(_ padding: Double) -> Double { padding - sheetPadding }
}

/// `Dialog(content).presented($open)`: Bloom's dialog, which a phone presents from the bottom as the sheet (as Android and the DOM below
/// `md` do), on the backdrop and the overlay glass, 28 round. It is up while `presented` holds; asked to close, it writes false.
/// `.illustration(view)` is the art above the title, centred, 16 above it; `.title` heads its body (22 on 30, semibold) and names it when it has no `.label`; `.message` follows in the muted text; `.padding`
/// is its body's, `.frame(maxWidth:)` its card's width at most; `.scrollable()` scrolls a tall body; `.dismissOnBackdrop(false)` keeps
/// it up on a press beside it. `.buttons([…])` stand under the content at its full width, 8 apart; a button closes the dialog and its
/// action runs once the dialog has gone, after `.onDismissed` ([DialogActions]), unless it says `shouldCloseOnPress: false`, when it runs
/// at once and the dialog stays up.
public struct Dialog<Content: View>: View {
  // A closed dialog can contain a deferred screen with its own model. Build it only inside the presented sheet.
  private let content: () -> Content
  private var presentedBinding: Binding<Bool>?
  private var titleText: String?
  private var art: AnyView?
  private var messageText: String?
  private var accessibilityName: String?
  private var actions: [DialogButton] = []
  private var closesOnBackdrop = true
  private var bodyPadding: Double = BloomSheetMetrics.padding
  private var presentation = DialogPresentation()
  private var dismissed: (@MainActor () -> Void)?
  private var identifier: String?
  /// A bottom dialog floats above the safe area unless explicitly attached. A centred card always floats.
  private var floats = true
  @State private var ownOpen = false
  @State private var exits = DialogActions()

  public init(_ content: @autoclosure @escaping () -> Content) { self.content = content }

  public init(@ViewBuilder content: @escaping () -> Content) { self.content = content }

  public var body: some View {
    let open = presentedBinding ?? $ownOpen
    let closes = closesOnBackdrop
    // The sheet's own closings (the backdrop, a drag, escape) pass here; a dialog that keeps up on the backdrop ignores them.
    let sheetBinding = Binding(get: { open.wrappedValue }, set: { next in if next || closes { open.wrappedValue = next } })
    SwiftUI.Color.clear
      .frame(width: 0, height: 0)
      .accessibilityHidden(true)
      .bloomDialogSheet(
        isPresented: sheetBinding, presentation: presentation, detached: floats,
        showDragIndicator: closes, label: accessibilityName ?? titleText, onDismissed: { [exits, dismissed] in exits.gone(dismissed) }
      ) {
        dialogBody(open)
      }
  }

  @ViewBuilder private func dialogBody(_ open: Binding<Bool>) -> some View {
    SwiftUI.VStack(alignment: .leading, spacing: 0) {
      if let art {
        art.frame(maxWidth: .infinity).padding(.bottom, 16)
      }
      if let titleText {
        Text(titleText)
          .bloomFont(BloomDialogMetrics.titleSize)
          .bloomLeading(BloomDialogMetrics.titleLeading)
          .bloomWeight(.semibold)
          .accessibilityAddTraits(.isHeader)
          .padding(.bottom, messageText == nil ? 16 : 4)
      }
      if let messageText {
        Text(messageText).bloomFont(16).bloomLeading(22).bloomForeground(BloomColor(.muted)).padding(.bottom, 16)
      }
      content()
      if !actions.isEmpty {
        SwiftUI.VStack(spacing: CGFloat(BloomDialogMetrics.buttonGap)) {
          ForEach(actions.indices, id: \.self) { i in
            let action = actions[i]
            let look = action.look
            Button(action.label)
              .size(.lg)
              .style(look.style)
              .tint(look.tint)
              .loading(action.loading ?? false)
              .bloomDisabled(action.disabled ?? false)
              .fullWidth()
              .bloomOnPress {
                if action.disabled == true || action.loading == true { return }
                exits.press(closes: action.shouldCloseOnPress ?? true, action: action.onPress) { open.wrappedValue = false }
              }
              .accessibilityIdentifier(action.testID ?? "")
          }
        }
        .padding(.top, 16)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    // The sheet pads its body by its own 20: the dialog's padding takes its place.
    .padding(CGFloat(BloomDialogMetrics.paddingCorrection(bodyPadding)))
    .accessibilityIdentifier(identifier ?? "")
  }

  public func presented(_ binding: Binding<Bool>) -> Self { var d = self; d.presentedBinding = binding; return d }
  public func bloomTitle(_ text: String) -> Self { var d = self; d.titleText = text; return d }
  public func title(_ text: String) -> Self { bloomTitle(text) }
  public func message(_ text: String) -> Self { var d = self; d.messageText = text; return d }
  /// `.illustration(view)`: the art above the title (two pictures and a chevron, a picture with a badge).
  public func illustration<V: View>(_ view: V?) -> Self { var d = self; d.art = view.map { AnyView($0) }; return d }
  public func bloomLabel(_ text: String) -> Self { var d = self; d.accessibilityName = text; return d }
  public func buttons(_ list: [DialogButton]) -> Self { var d = self; d.actions = list; return d }
  public func dismissOnBackdrop(_ value: Bool) -> Self { var d = self; d.closesOnBackdrop = value; return d }
  /// A sidebar with its own scrolling list keeps its header and footer fixed.
  public func scrollable(_ value: Bool = true) -> Self { var d = self; d.presentation.scrollable = value; return d }
  public func maxHeightRatio(_ value: Double) -> Self { var d = self; d.presentation.heightRatio = value; return d }
  /// `.onDismissed { … }`: run once the dialog has gone, its sheet's exit finished, however it was closed (`bloomDetachedSheet`'s).
  public func onDismissed(_ action: @escaping @MainActor () -> Void) -> Self { var d = self; d.dismissed = action; return d }
  public func bloomTestID(_ id: String) -> Self { var d = self; d.identifier = id; return d }
  public func id(_ id: String) -> Self { var d = self; d.identifier = id; return d }
  /// `.padding(.lg)`, `.padding(24)`: the body's padding on every edge (an edge's alone is taken as every edge's).
  public func bloomPadding(_ space: Tokens.Padding) -> Self { var d = self; d.bodyPadding = Double(space.points); return d }
  public func bloomPadding(_ points: Double) -> Self { var d = self; d.bodyPadding = points; return d }
  public func bloomPadding(_ edge: Tokens.Edge, _ space: Tokens.Padding) -> Self { bloomPadding(space) }
  public func bloomPadding(_ edge: Tokens.Edge, _ points: Double) -> Self { bloomPadding(points) }
  /// `.frame(maxWidth: 420)`: the card's width at most.
  public func bloomFrame(minWidth: Double? = nil, maxWidth: Double? = nil, minHeight: Double? = nil, maxHeight: Double? = nil) -> Self {
    var d = self
    if let maxWidth { d.presentation.maxWidth = maxWidth }
    return d
  }
  public func bloomFrame(width: Tokens.Length? = nil, height: Tokens.Length? = nil) -> Self {
    var d = self
    if let width { d.presentation.width = width }
    return d
  }
  public func bloomFrame(width: Double, height: Double? = nil) -> Self {
    bloomFrame(width: Tokens.Length(points: width))
  }
  public func presentAt(_ placement: Tokens.DialogPlacement) -> Self { presentAt(placement, DialogTiers()) }
  /// Resolve the placement in the presenting window when the dialog opens. A centre becomes a card from md up.
  public func presentAt(_ placement: Tokens.DialogPlacement, _ tiers: DialogTiers) -> Self {
    var d = self
    d.presentation.base = placement
    d.presentation.tiers = tiers
    return d
  }
  public func detached(_ value: Bool = true) -> Self { var d = self; d.floats = value; return d }
  public func sideGutter(_ points: Double) -> Self { self }
}

// ---- Deferred ----------------------------------------------------------------------------

/// `Deferred { X() } placeholder: { … }`: a view the web loads lazily (`import lazy`). One binary holds every view, so the content is
/// drawn at once and the placeholder never (as Kotlin's). `Deferred(after: { await load() }) { … } placeholder: { … }` keeps the
/// placeholder until the work has finished (a failure too).
public struct Deferred<Content: View, Placeholder: View>: View {
  let content: Content
  let placeholder: Placeholder
  private let work: (@MainActor () async throws -> Void)?
  @State private var settled = false

  public init(placeholder: () -> Placeholder, @ViewBuilder content: () -> Content) {
    self.content = content()
    self.placeholder = placeholder()
    self.work = nil
  }

  public init(@ViewBuilder content: () -> Content, @ViewBuilder placeholder: () -> Placeholder) {
    self.content = content()
    self.placeholder = placeholder()
    self.work = nil
  }

  public init(
    after work: @escaping @MainActor () async throws -> Void, @ViewBuilder content: () -> Content,
    @ViewBuilder placeholder: () -> Placeholder
  ) {
    self.content = content()
    self.placeholder = placeholder()
    self.work = work
  }

  public var body: some View {
    if let work, !settled {
      placeholder.task {
        _ = try? await work()
        settled = true
      }
    } else {
      content
    }
  }
}

extension Deferred where Placeholder == EmptyView {
  public init(@ViewBuilder content: () -> Content) {
    self.init(content: content, placeholder: { EmptyView() })
  }
}
#endif
