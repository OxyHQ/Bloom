// Bloom's `toast` on iOS, written as the language writes it (Android's Toast.kt): the callable `toast(m)` / `toast(m, type: "error")`
// and the typed members `toast.success(m)`, `.error`, `.warning`, `.info` and `.loading`, each with the callable's named options, and
// `toast.dismiss(id)`. A toast is an event, not a view: it lands on the app's one stack (`BloomToasts`), callable from any code (the main
// actor's or not), and `BloomToastStack` draws it.
//
// `BloomToastStack` is drawn as Bloom's toaster is on a phone (Android's `BloomToastStack`, src/toast): the notification card at its compact
// scale, the newest in front at the bottom edge above the safe area, up to three stacked behind it, each dismissed after its duration or
// with a swipe to the left. The app root draws it over `App` with `.bloomToastHost()`.
//
// A view can host the stack instead (`.toastHost()`, `.bloomHostsToasts()`): of the hosts on screen, the one that appeared last draws it
// (a thread over the app's root, a sheet over the screen under it), in its own layout: directly above the bottom toolbar of the screen it
// holds (the bar draws it, its foot 16 above the bar's top, so it rides the composer and the keyboard), else at its foot above the safe
// area. Exactly one host or the root draws at a time (the old kit's single outlet), so a toast is never drawn twice.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// One toast as the program asked for it: its kind (`"success"`, `"error"`, `"warning"`, `"info"`, `"loading"`, or the callable's `type`,
/// `nil` when it names none), its title and Bloom's options.
public struct BloomToast: Sendable {
  public var type: String?
  public var title: String
  public var description: String?
  /// Milliseconds on screen (`nil`: 3 s, a `loading` one until dismissed).
  public var duration: Double?
  /// A toast with the `id` of one on screen replaces it.
  public var id: (any Hashable & Sendable)?
  /// `false`: no swipe takes it away.
  public var dismissible: Bool?
  /// `true`: no timer; it stays until one of its buttons, a swipe or `toast.dismiss` takes it away (`duration` is not read).
  public var persistent: Bool?
  /// A button on the toast: its label, and what it does (the toast goes after it).
  public var action: String?
  public var onAction: (@MainActor @Sendable () -> Void)?
  /// A second button, before the first and quieter (a question's "Not now"): its label, and what it does (the toast goes after it). With
  /// it the two are a row of their own, the first one filled in the accent.
  public var secondaryAction: String?
  public var onSecondaryAction: (@MainActor @Sendable () -> Void)?

  public init(
    type: String?, title: String, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    self.type = type
    self.title = title
    self.description = description
    self.duration = duration
    self.id = id
    self.dismissible = dismissible
    self.persistent = persistent
    self.action = action
    self.onAction = onAction
    self.secondaryAction = secondaryAction
    self.onSecondaryAction = onSecondaryAction
  }
}

/// Bloom's `toast` (the prelude's): the callable and its typed members.
public struct BloomToastFunction: Sendable {
  public init() {}

  public func callAsFunction(
    _ message: String, type: String? = nil, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    post(BloomToast(type: type, title: message, description: description, duration: duration, id: id, dismissible: dismissible, persistent: persistent, action: action, onAction: onAction,
      secondaryAction: secondaryAction, onSecondaryAction: onSecondaryAction))
  }

  public func success(
    _ message: String, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    post(BloomToast(type: "success", title: message, description: description, duration: duration, id: id, dismissible: dismissible, persistent: persistent, action: action, onAction: onAction,
      secondaryAction: secondaryAction, onSecondaryAction: onSecondaryAction))
  }

  public func error(
    _ message: String, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    post(BloomToast(type: "error", title: message, description: description, duration: duration, id: id, dismissible: dismissible, persistent: persistent, action: action, onAction: onAction,
      secondaryAction: secondaryAction, onSecondaryAction: onSecondaryAction))
  }

  public func warning(
    _ message: String, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    post(BloomToast(type: "warning", title: message, description: description, duration: duration, id: id, dismissible: dismissible, persistent: persistent, action: action, onAction: onAction,
      secondaryAction: secondaryAction, onSecondaryAction: onSecondaryAction))
  }

  public func info(
    _ message: String, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    post(BloomToast(type: "info", title: message, description: description, duration: duration, id: id, dismissible: dismissible, persistent: persistent, action: action, onAction: onAction,
      secondaryAction: secondaryAction, onSecondaryAction: onSecondaryAction))
  }

  public func loading(
    _ message: String, description: String? = nil, duration: Double? = nil, id: (any Hashable & Sendable)? = nil,
    dismissible: Bool? = nil, persistent: Bool? = nil, action: String? = nil, onAction: (@MainActor @Sendable () -> Void)? = nil,
    secondaryAction: String? = nil, onSecondaryAction: (@MainActor @Sendable () -> Void)? = nil
  ) {
    post(BloomToast(type: "loading", title: message, description: description, duration: duration, id: id, dismissible: dismissible, persistent: persistent, action: action, onAction: onAction,
      secondaryAction: secondaryAction, onSecondaryAction: onSecondaryAction))
  }

  /// `toast.dismiss(id)` takes the toast `id` off the screen, `toast.dismiss()` every toast.
  public func dismiss(_ id: (any Hashable & Sendable)? = nil) {
    bloomToastOnMain { BloomToasts.shared.dismiss(id.map { AnyHashable($0) }) }
  }

  private func post(_ toast: BloomToast) {
    bloomToastOnMain { BloomToasts.shared.show(toast) }
  }
}

/// Bloom's `toast`: `toast("Saved")`, `toast("Failed", type: "error")`, `toast.success("Copied")`, `toast.dismiss("upload")`.
public let toast = BloomToastFunction()

/// Runs `body` on the main actor: at once on the main thread, else on its queue.
private func bloomToastOnMain(_ body: @escaping @MainActor @Sendable () -> Void) {
  if Thread.isMainThread {
    MainActor.assumeIsolated { body() }
  } else {
    DispatchQueue.main.async { body() }
  }
}

/// A toast on the stack: what it says, its kind, and how long it stays (`nil`: until dismissed).
public struct BloomToastEntry: Identifiable {
  public let id: AnyHashable
  public let title: String
  public let type: String?
  public let description: String?
  public let durationMs: Double?
  /// `dismissible: false`: no swipe takes it away.
  public let dismissible: Bool
  public let action: String?
  public let onAction: (@MainActor @Sendable () -> Void)?
  /// The quieter second answer (`secondaryAction:`): with it the two are a row of their own.
  public let secondaryAction: String?
  public let onSecondaryAction: (@MainActor @Sendable () -> Void)?
  /// Which showing of `id` it is: a replacement is a new one (its timer starts again).
  let generation: Int
}

/// The key of a toast shown without an `id` (never equal to one the program gives).
private struct BloomToastAutoKey: Hashable { let n: Int }

/// The toasts on screen, newest last (`toast-store.ts`). Every `BloomToastStack` draws this one stack.
@MainActor
@Observable
public final class BloomToasts {
  public static let shared = BloomToasts()

  public private(set) var entries: [BloomToastEntry] = []
  @ObservationIgnored private var next = 0
  @ObservationIgnored private var timers: [AnyHashable: Task<Void, Never>] = [:]
  /// The hosts on screen (`.bloomHostsToasts()`), in the order they appeared: the last one draws the stack, the root none meanwhile.
  public private(set) var hosts: [ObjectIdentifier] = []

  public init() {}

  /// A host appeared: it draws from now on, over every host that appeared before it.
  public func enter(host: ObjectIdentifier) {
    hosts.removeAll { $0 == host }
    hosts.append(host)
  }

  /// A host is covered, or gone: the one that appeared before it draws again (the root's stack, with none).
  public func leave(host: ObjectIdentifier) {
    hosts.removeAll { $0 == host }
  }

  /// `toastDefaults.duration`.
  public nonisolated static let defaultDurationMs = 3000.0

  /// How long `toast` stays: a `persistent` one until dismissed, else its own duration, else a `loading` one until dismissed, else 3 s.
  public nonisolated static func duration(of toast: BloomToast) -> Double? {
    if toast.persistent == true { return nil }
    if let ms = toast.duration { return ms }
    return toast.type == "loading" ? nil : defaultDurationMs
  }

  /// Puts `toast` on the stack: 3 s by default, a `loading` one until it is dismissed or replaced; one with the `id` of a toast on screen
  /// replaces it. Its key.
  @discardableResult
  public func show(_ toast: BloomToast) -> AnyHashable {
    next += 1
    let key = toast.id.map { AnyHashable($0) } ?? AnyHashable(BloomToastAutoKey(n: next))
    let entry = BloomToastEntry(
      id: key, title: toast.title, type: toast.type, description: toast.description, durationMs: Self.duration(of: toast),
      dismissible: toast.dismissible != false, action: toast.action, onAction: toast.onAction,
      secondaryAction: toast.secondaryAction, onSecondaryAction: toast.onSecondaryAction, generation: next)
    withAnimation(BloomToastMetrics.enter) {
      if let at = entries.firstIndex(where: { $0.id == key }) { entries[at] = entry } else { entries.append(entry) }
    }
    // Every toast runs its own timer, in front or behind; a replacement starts it again.
    timers[key]?.cancel()
    timers[key] = nil
    if let ms = entry.durationMs {
      let generation = entry.generation
      timers[key] = Task { [weak self] in
        try? await Task.sleep(nanoseconds: UInt64(max(0, ms) * 1_000_000))
        guard !Task.isCancelled, let self, self.entries.contains(where: { $0.id == key && $0.generation == generation }) else { return }
        self.dismiss(key)
      }
    }
    return key
  }

  /// Dismisses the toast `id`, or every toast.
  public func dismiss(_ id: AnyHashable? = nil) {
    withAnimation(BloomToastMetrics.exit) {
      if let id { entries.removeAll { $0.id == id } } else { entries.removeAll() }
    }
    if let id {
      timers[id]?.cancel()
      timers[id] = nil
    } else {
      timers.values.forEach { $0.cancel() }
      timers.removeAll()
    }
  }

  /// The toasts drawn: the newest `visibleToasts`, the newest last.
  public var shown: [BloomToastEntry] { Array(entries.suffix(BloomToastMetrics.visibleToasts)) }
}

/// The toaster's measures (`toastDefaults`, Android's `VISIBLE_TOASTS`, `STACK_GAP`, `MAX_ROW_WIDTH`, `MIN_STACK_SCALE_X`).
public enum BloomToastMetrics {
  public static let visibleToasts = 3
  /// The stacked offset between the tops of the rows behind.
  public static let stackGap = 8.0
  /// `TOAST_MAX_ROW_WIDTH`: 400 and 16 at each side.
  public static let maxRowWidth = 400.0 + 16 * 2
  public static let minStackScaleX = 0.8
  /// Above the bottom safe area.
  public static let bottomGap = 8.0
  /// A host's stack above what holds its foot (its bottom toolbar, which holds the safe area): `windowEdgeGap(0, 8)`.
  public static let hostGap = 16.0
  /// The enter's and the exit's travel (from and to 50 below).
  public static let travel = 50.0

  /// A row `behind` the front one is narrower by `stackGap` at each side per row, down to 80%.
  public static func stackScale(behind: Int, rowWidth: Double) -> Double {
    guard behind > 0, rowWidth > 0 else { return 1 }
    return max(minStackScaleX, 1 - (stackGap * Double(behind) * 2) / rowWidth)
  }

  /// A row's lift above the front one's bottom.
  public static func lift(behind: Int) -> Double { stackGap * Double(behind) }

  /// A swipe to the left past a third of the row takes it away.
  public static func swipeDismisses(_ dx: Double, rowWidth: Double) -> Bool { dx < -rowWidth / 3 }

  /// Enter over 300 ms, exit over 200 ms (`ENTERING_ANIMATION_DURATION`; Compose's `tween` easing).
  static let enter = Animation.timingCurve(0.4, 0, 0.2, 1, duration: 0.3)
  static let exit = Animation.timingCurve(0.4, 0, 0.2, 1, duration: 0.2)

  /// The status disc's colour and the glyph's ink by kind (`resolveNotificationPaint`, `resolveAccentColors(…, 'subtle')`).
  public static func paint(_ type: String?) -> (disc: Tokens.Color, ink: Tokens.Color) {
    switch type {
    case "success": (.successSubtle, .successText)
    case "error": (.errorSubtle, .errorText)
    case "warning": (.warningSubtle, .warningText)
    case "info": (.infoSubtle, .infoText)
    default: (.mutedFill, .muted)
    }
  }

  /// The kind's glyph; none for a plain toast (and a `loading` one, which spins).
  public static func glyph(_ type: String?) -> Glyph? {
    switch type {
    case "success": .checkboxCircleFill
    case "error": .errorWarningFill
    case "warning": .alertFill
    case "info": .informationFill
    default: nil
    }
  }
}

/// Bloom's toaster: the toast stack over the content beside it (the app's root), bottom-trailing, which on a phone is the bottom edge, 8
/// above the safe area, the row up to 432 wide with 16 at each side.
public struct BloomToastStack: View {
  public init() {}

  public var body: some View {
    // A host on screen draws the stack in its place (`.bloomHostsToasts()`): the root draws none meanwhile.
    BloomToastRows(shown: BloomToasts.shared.hosts.isEmpty ? BloomToasts.shared.shown : [])
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
      .padding(.bottom, BloomToastMetrics.bottomGap)
      // Over the keyboard's region as Android draws it (the navigation bar's inset alone).
      .ignoresSafeArea(.keyboard)
      // A mutation's `success:` and `failure:` (Bloom's Query.swift) are toasts once the stack is drawn.
      .onAppear { MutationNotices.show = { message, type in toast(message, type: type) } }
  }
}

/// The rows, the newest in front, up to 432 wide.
private struct BloomToastRows: View {
  let shown: [BloomToastEntry]

  var body: some View {
    BloomToastStackLayout {
      ForEach(Array(shown.enumerated()), id: \.element.id) { index, entry in
        BloomToastRow(entry: entry, behind: shown.count - 1 - index)
      }
    }
    .frame(maxWidth: BloomToastMetrics.maxRowWidth)
  }
}

/// The host that draws the toasts around a view (`.bloomHostsToasts()`), for the bottom toolbar inside it to draw them above itself.
private struct BloomToastHostKey: EnvironmentKey { static let defaultValue: ObjectIdentifier? = nil }

extension EnvironmentValues {
  var bloomToastHost: ObjectIdentifier? {
    get { self[BloomToastHostKey.self] }
    set { self[BloomToastHostKey.self] = newValue }
  }
}

/// Whether a bottom toolbar inside the host draws its stack (`ScreenBottomToolbarDock`): the host then draws none at its foot.
struct BloomToastBarDraws: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// A host's identity, kept for the view's life.
private final class BloomToastHostToken {}

/// `.toastHost()`: the view hosts the toasts while it is on screen; the bottom toolbar inside draws them above itself, else the view at
/// its foot, above the safe area.
private struct BloomHostsToasts: ViewModifier {
  @State private var token = BloomToastHostToken()
  @State private var barDraws = false

  func body(content: Content) -> some View {
    let host = ObjectIdentifier(token)
    let draws = BloomToasts.shared.hosts.last == host
    content
      .environment(\.bloomToastHost, host)
      .onPreferenceChange(BloomToastBarDraws.self) { inner in
        if inner != barDraws { barDraws = inner }
      }
      // A host around this one has a bar of its own to ask about.
      .transformPreference(BloomToastBarDraws.self) { $0 = false }
      .overlay(alignment: .bottom) {
        if draws && !barDraws {
          BloomToastRows(shown: BloomToasts.shared.shown)
            .frame(maxWidth: .infinity, alignment: .trailing)
            .padding(.bottom, BloomToastMetrics.bottomGap)
        }
      }
      .onAppear { BloomToasts.shared.enter(host: host) }
      .onDisappear { BloomToasts.shared.leave(host: host) }
  }
}

/// What a screen's bottom toolbar draws for the host around it: the stack over the bar, its foot `hostGap` above the bar's top, while
/// that host draws.
struct BloomToastsAboveBar: View {
  let host: ObjectIdentifier

  var body: some View {
    if BloomToasts.shared.hosts.last == host {
      BloomToastRows(shown: BloomToasts.shared.shown)
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(.bottom, BloomToastMetrics.hostGap)
        .alignmentGuide(.top) { $0[.bottom] }
    }
  }
}

/// The rows over each other at the bottom, the front one sized first: a collapsed stack shows the rows behind at its height, their tops
/// `stackGap` apart, their content hidden. The height is handed over in the same layout pass, not reported back for the next.
private struct BloomToastStackLayout: Layout {
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let front = Self.front(subviews) else { return .zero }
    return front.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let height = Self.front(subviews)?.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil)).height
    for row in subviews {
      row.place(
        at: CGPoint(x: bounds.midX, y: bounds.maxY), anchor: .bottom,
        proposal: ProposedViewSize(width: bounds.width, height: row[BloomToastBehind.self] ? height : nil))
    }
  }

  /// The row in front: the last that is not behind (a row leaving keeps its place until it has gone).
  private static func front(_ subviews: Subviews) -> LayoutSubview? {
    subviews.last { !$0[BloomToastBehind.self] } ?? subviews.last
  }
}

/// Whether a row of the stack is behind the front one (its content hidden, its height the front's).
private struct BloomToastBehind: LayoutValueKey {
  static let defaultValue = false
}

private struct BloomToastRow: View {
  let entry: BloomToastEntry
  let behind: Int
  @State private var dx = 0.0
  /// The row's width, for the swipe's threshold.
  @State private var width = 0.0

  var body: some View {
    let rowWidth = width > 0 ? width : BloomToastMetrics.maxRowWidth
    let depth = behind
    BloomToastCard(entry: entry, contentVisible: behind == 0)
      .frame(maxWidth: .infinity)
      .onGeometryChange(for: Double.self) { Double($0.size.width) } action: { width = $0 }
      // Narrower the further behind, against the row's width as it is drawn.
      .visualEffect { content, proxy in
        content.scaleEffect(x: BloomToastMetrics.stackScale(behind: depth, rowWidth: Double(proxy.size.width)), y: 1)
      }
      .offset(x: dx, y: -BloomToastMetrics.lift(behind: behind))
      .zIndex(Double(-behind))
      .layoutValue(key: BloomToastBehind.self, value: behind > 0)
      .transition(.asymmetric(
        insertion: .offset(y: BloomToastMetrics.travel).combined(with: .opacity),
        removal: .offset(y: dx < 0 ? 0 : BloomToastMetrics.travel).combined(with: .opacity)))
      .gesture(swipe(rowWidth), including: entry.dismissible ? .all : .subviews)
      .accessibilityHidden(behind > 0)
      .onAppear { if behind == 0 { announce() } }
      .onChange(of: entry.generation) { _, _ in if behind == 0 { announce() } }
  }

  /// Swipe to the left (`swipeToDismissDirection`): past a third of the row, it goes.
  private func swipe(_ rowWidth: Double) -> some Gesture {
    DragGesture(minimumDistance: 10)
      .onChanged { value in dx = min(0, Double(value.translation.width)) }
      .onEnded { _ in
        if BloomToastMetrics.swipeDismisses(dx, rowWidth: rowWidth) {
          let id = entry.id
          withAnimation(BloomToastMetrics.exit) { dx = -rowWidth * 1.2 } completion: {
            BloomToasts.shared.dismiss(id)
          }
        } else {
          withAnimation(BloomToastMetrics.exit) { dx = 0 }
        }
      }
  }

  /// The card is a polite live region: VoiceOver reads it as it comes.
  private func announce() {
    let text = entry.description.map { "\(entry.title). \($0)" } ?? entry.title
    AccessibilityNotification.Announcement(text).post()
  }
}

/// The card (`ToastContent`): the notification card at the toast's compact scale, radius 16 with a 1 pt outline, 12 above and below, 16 at
/// the sides; a 28 status disc with the 20 glyph; the title in `body-medium`, the description in `body-regular`; on the solid card material
/// (ADR 0015), no shadow.
private struct BloomToastCard: View {
  let entry: BloomToastEntry
  let contentVisible: Bool
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    SwiftUI.HStack(alignment: entry.description == nil ? .center : .top, spacing: 12) {
      if contentVisible {
        content
      } else {
        SwiftUI.Color.clear.frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .frame(maxWidth: .infinity, maxHeight: contentVisible ? nil : .infinity, alignment: .leading)
    .bloomMaterial(.solid(.card), in: shape)
    .overlay { shape.strokeBorder(palette.color(BloomColor(.input)), lineWidth: 1) }
    .padding(.horizontal, 16)
  }

  @ViewBuilder private var content: some View {
    let paint = BloomToastMetrics.paint(entry.type)
    if entry.type == "loading" || BloomToastMetrics.glyph(entry.type) != nil {
      SwiftUI.ZStack {
        if entry.type == "loading" {
          BloomSpinner(diameter: 20, color: palette.color(BloomColor(paint.ink)))
        } else if let glyph = BloomToastMetrics.glyph(entry.type) {
          Icon(glyph).size(.md).bloomForeground(BloomColor(paint.ink))
        }
      }
      .frame(width: 28, height: 28)
      .bloomMaterial(.solid(paint.disc), in: Circle())
      .accessibilityHidden(true)
    }
    SwiftUI.VStack(alignment: .leading, spacing: 4) {
      Text(entry.title).bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.foreground))
      if let description = entry.description {
        Text(description).bloomFont(.body).bloomWeight(.regular).bloomForeground(BloomColor(.muted))
        // Two answers under the description, 10 below it (the column's 4 and 6 more).
        if entry.secondaryAction != nil { BloomToastAnswers(entry: entry).padding(.top, 6) }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    if entry.secondaryAction != nil {
      // Two answers with no description: a row after the title.
      if entry.description == nil { BloomToastAnswers(entry: entry) }
    } else if let action = entry.action {
      // The action: Bloom's Button, plain and compact in the accent (ADR 0015); it runs and the toast goes.
      let id = entry.id
      let run = entry.onAction
      Button(action) {
        run?()
        BloomToasts.shared.dismiss(id)
      }
      .size(.compact)
      .style(.plain)
      .tint(.accent)
    }
  }
}

/// A toast's two answers (`secondaryAction:` beside `action:`, the old kit's `cancel` and `action`): Bloom's Button, compact, the quieter
/// one first (subtle, neutral), then the first (solid, in the accent), 8 apart. Each runs and the toast goes.
private struct BloomToastAnswers: View {
  let entry: BloomToastEntry

  var body: some View {
    let id = entry.id
    SwiftUI.HStack(spacing: 8) {
      if let secondary = entry.secondaryAction {
        let run = entry.onSecondaryAction
        Button(secondary) {
          run?()
          BloomToasts.shared.dismiss(id)
        }
        .size(.compact)
        .style(.subtle)
        .tint(.neutral)
      }
      if let action = entry.action {
        let run = entry.onAction
        Button(action) {
          run?()
          BloomToasts.shared.dismiss(id)
        }
        .size(.compact)
        .style(.solid)
        .tint(.accent)
      }
    }
  }
}

extension View {
  /// Draws Bloom's toast stack over this view (the app's root: over its sheets, so it goes after `.bloomSheetHost()`).
  public func bloomToastHost() -> some View {
    overlay(alignment: .bottom) { BloomToastStack() }
  }

  /// `.toastHost()`: the view hosts the toasts raised while it is on screen (a thread above its composer, a sheet inside itself); of the
  /// hosts on screen, the one that appeared last draws them, the app's root with none.
  public func bloomHostsToasts() -> some View { modifier(BloomHostsToasts()) }
}
#endif
