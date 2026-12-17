// `Accordion($open) { AccordionItem("a") { AccordionTrigger("Shipping"); AccordionContent { … } } }` on SwiftUI, as Android's
// Accordion.kt and the DOM's `accordion.ts` draw it: sections that open and close under their headings, a hairline under each. The
// binding says which are open: a `String` is the one open item's id (opening another closes it, pressing the open one closes it, ""
// is none); a `[String]` holds every open item's id, each toggling on its own. The trigger is a button VoiceOver reads as expanded or
// collapsed; the content grows and shrinks from what it holds (200 ms), and the chevron turns with it.
#if canImport(SwiftUI)
import SwiftUI

/// What an accordion tells its items: whether an id is open, and the press that toggles it.
struct AccordionScope: Sendable {
  let isOpen: @MainActor (String) -> Bool
  let toggle: @MainActor (String) -> Void
}

/// What an item tells its trigger and content: whether it is open, and its press.
struct AccordionItemScope: Sendable {
  let open: Bool
  let toggle: @MainActor () -> Void
}

private struct AccordionKey: EnvironmentKey { static let defaultValue: AccordionScope? = nil }
private struct AccordionItemKey: EnvironmentKey { static let defaultValue: AccordionItemScope? = nil }

extension EnvironmentValues {
  fileprivate var bloomAccordion: AccordionScope? {
    get { self[AccordionKey.self] }
    set { self[AccordionKey.self] = newValue }
  }
  fileprivate var bloomAccordionItem: AccordionItemScope? {
    get { self[AccordionItemKey.self] }
    set { self[AccordionItemKey.self] = newValue }
  }
}

/// `Accordion($open) { … }`: the items in a column, open as the binding says.
public struct Accordion<Content: View>: View {
  let scope: AccordionScope
  let content: Content

  /// The one open item's id ("" is none).
  public init(_ open: Binding<String>, @ViewBuilder content: () -> Content) {
    scope = AccordionScope(
      isOpen: { open.wrappedValue == $0 },
      toggle: { id in withAnimation(.easeInOut(duration: 0.2)) { open.wrappedValue = open.wrappedValue == id ? "" : id } })
    self.content = content()
  }

  /// Every open item's id.
  public init(_ open: Binding<[String]>, @ViewBuilder content: () -> Content) {
    scope = AccordionScope(
      isOpen: { open.wrappedValue.contains($0) },
      toggle: { id in
        withAnimation(.easeInOut(duration: 0.2)) {
          open.wrappedValue = open.wrappedValue.contains(id) ? open.wrappedValue.filter { $0 != id } : open.wrappedValue + [id]
        }
      })
    self.content = content()
  }

  public var body: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 0) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .environment(\.bloomAccordion, scope)
  }
}

/// `AccordionItem(id) { … }`: one section, a hairline under it, open while the accordion's binding holds the id.
public struct AccordionItem<Content: View>: View {
  let id: String
  let content: Content
  @Environment(\.bloomAccordion) private var accordion
  @Environment(\.bloomPalette) private var palette

  public init(_ id: String, @ViewBuilder content: () -> Content) {
    self.id = id
    self.content = content()
  }

  public var body: some View {
    let open = accordion?.isOpen(id) ?? false
    SwiftUI.VStack(alignment: .leading, spacing: 0) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .overlay(alignment: .bottom) { Rectangle().fill(palette.color(.border)).frame(height: 1) }
      .environment(\.bloomAccordionItem, AccordionItemScope(open: open) { [accordion, id] in accordion?.toggle(id) })
  }
}

/// `AccordionTrigger("Shipping")`: the section's heading, a button that opens and closes it, its chevron turning as it does.
///
/// `AccordionTrigger(HStack { Icon(.sparkling); Text("Summary") })`: a heading titled by a view, drawn as it is in the title's place.
public struct AccordionTrigger: View {
  let label: AnyView
  @Environment(\.bloomAccordionItem) private var item
  @Environment(\.bloomPalette) private var palette

  public init(_ label: String) {
    self.label = AnyView(Text(label).bloomFont(.md).bloomWeight(.medium).bloomForeground(.foreground))
  }

  public init<Label: View>(_ label: Label) { self.label = AnyView(label.bloomForeground(.foreground)) }

  public init<Label: View>(@ViewBuilder _ label: () -> Label) { self.init(label()) }

  public var body: some View {
    let open = item?.open ?? false
    SwiftUI.HStack(spacing: 8) {
      label
        .frame(maxWidth: .infinity, alignment: .leading)
      Chevron().stroke(palette.color(.muted), style: StrokeStyle(lineWidth: 1.5, lineCap: .square))
        .frame(width: 7, height: 7)
        .rotationEffect(.degrees(open ? 225 : 45))
        .animation(.easeInOut(duration: 0.2), value: open)
    }
    .padding(.vertical, 14)
    .contentShape(Rectangle())
    .onTapGesture { item?.toggle() }
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits([.isButton, .isHeader])
    .accessibilityValue(open ? "expanded" : "collapsed")
  }

  /// The chevron's two strokes: its right side and its foot, turned to point down (closed) or up (open).
  private struct Chevron: Shape {
    func path(in rect: CGRect) -> Path {
      var p = Path()
      p.move(to: CGPoint(x: rect.maxX, y: rect.minY))
      p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
      p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
      return p
    }
  }
}

/// `AccordionContent { … }`: what the section holds, shown while its item is open.
public struct AccordionContent<Content: View>: View {
  let content: Content
  @Environment(\.bloomAccordionItem) private var item

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    if item?.open ?? false {
      SwiftUI.VStack(alignment: .leading, spacing: 0) { content }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.bottom, 14)
        .bloomForeground(.muted)
        .transition(.opacity.combined(with: .move(edge: .top)))
    }
  }
}
#endif
