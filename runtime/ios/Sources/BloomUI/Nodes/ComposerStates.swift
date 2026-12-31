#if canImport(SwiftUI)
import Bloom
import SwiftUI

/// A host's own previews stay in the same slot when there are no pending files.
public struct ComposerTiles<File, Preview: View>: View {
  let files: [File]
  let onRemove: (@MainActor (String) -> Void)?
  let id: KeyPath<File, String>
  let name: KeyPath<File, String>
  let source: (File) -> String?
  let preview: Preview?
  @Environment(\.bloomPalette) private var palette

  public init(
    _ files: [File], onRemove: (@MainActor (String) -> Void)? = nil,
    id: KeyPath<File, String>, name: KeyPath<File, String>,
    source: @escaping (File) -> String? = { _ in nil },
    @ViewBuilder preview: () -> Preview?
  ) {
    self.files = files
    self.id = id
    self.name = name
    self.source = source
    self.onRemove = onRemove
    self.preview = files.isEmpty ? preview() : nil
  }

  public var body: some View {
    if files.isEmpty {
      preview
    } else {
      SwiftUI.ScrollView(.horizontal, showsIndicators: false) {
        SwiftUI.HStack(spacing: 8) {
          SwiftUI.ForEach(files, id: id) { file in
            let label = file[keyPath: name]
            SwiftUI.ZStack(alignment: .topTrailing) {
              if let picture = source(file), !picture.isEmpty {
                Image(picture, label).contentFit(.cover)
                  .frame(width: 156, height: 126)
                  .clipShape(RoundedRectangle(cornerRadius: 16))
              } else {
                SwiftUI.HStack(spacing: 8) {
                  Icon(.fileText).size(.sm)
                  Text(label).bloomFont(.body).lines(1).frame(maxWidth: 200)
                }
                .padding(.leading, 14).padding(.trailing, 44).frame(height: 56)
                .background(palette.color(BloomColor(.mutedFill)), in: RoundedRectangle(cornerRadius: 16))
              }
              if let onRemove {
                Button(Icon(.close).size(.xs)).iconOnly().style(.glass).size(.compact).shape(.circle)
                  .bloomLabel("\(String.common(.remove)) \(label)")
                  .bloomOnPress { onRemove(file[keyPath: id]) }
                  .padding(4)
              }
            }
          }
        }
        .padding([.horizontal, .top], 5).padding(.bottom, 12)
      }
    }
  }
}

/// Suggestions and dictation are children of the same editor. The panel size
/// decides whether the suggestions stack or scroll to the side.
public struct ComposerSuggestionRows<Row>: View {
  let rows: [Row]
  let onSelect: (@MainActor (Row, Int) -> Void)?
  @Environment(\.adaptiveControls) private var adaptive
  @Environment(\.bloomShortComposerPanel) private var short

  public init(_ rows: [Row], onSelect: (@MainActor (Row, Int) -> Void)? = nil) {
    self.rows = rows
    self.onSelect = onSelect
  }

  private var horizontal: Bool { short && adaptive && rows.count > 1 }

  @ViewBuilder private var prompts: some View {
    SwiftUI.ForEach(Array(rows.enumerated()), id: \.offset) { index, item in
      let row = SuggestionRowFields(reading: item)
      let prompt = SuggestionListRow(kind: .emoji, row: row, marked: false, prompt: adaptive) {
        if !row.disabled { onSelect?(item, index) }
      }
      .disabled(onSelect == nil)
      .frame(minHeight: adaptive ? 48 : 50)
      if horizontal {
        prompt.containerRelativeFrame(.horizontal) { width, _ in
          max(width / CGFloat(rows.count), min(width * 0.87, 200))
        }
      } else {
        prompt
      }
    }
  }

  @ViewBuilder private var panel: some View {
    if horizontal {
      SwiftUI.ScrollView(.horizontal, showsIndicators: false) {
        SwiftUI.HStack(spacing: 0) { prompts }
      }
    } else {
      SwiftUI.VStack(spacing: 0) { prompts }
    }
  }

  public var body: some View {
    if !rows.isEmpty {
      Group {
        if adaptive { panel.bloomGlass().bloomCorner(22) } else { panel }
      }
      .padding(.bottom, 10)
    }
  }
}

/// New samples enter at the trailing edge. Work per frame is bounded by the
/// visible marks, independent of how long the session has been recording.
public struct ComposerRecordingRow: View {
  let levels: [Double]
  let onCancel: (@MainActor () -> Void)?
  let onStop: (@MainActor () -> Void)?
  let onSend: (@MainActor () -> Void)?
  @Environment(\.bloomPalette) private var palette

  public init(
    levels: [Double], onCancel: (@MainActor () -> Void)? = nil,
    onStop: (@MainActor () -> Void)? = nil, onSend: (@MainActor () -> Void)? = nil
  ) {
    self.levels = levels
    self.onCancel = onCancel
    self.onStop = onStop
    self.onSend = onSend
  }

  private func action(_ glyph: Glyph, _ label: CommonString, _ run: (@MainActor () -> Void)?) -> some View {
    Button(Icon(glyph).size(.sm)).iconOnly().style(.glass).size(.regular).shape(.circle)
      .bloomLabel(String.common(label)).bloomDisabled(run == nil).bloomOnPress { run?() }
  }

  public var body: some View {
    let ink = palette.color(BloomColor(.foreground))
    SwiftUI.HStack(spacing: 10) {
      action(.close, .cancel, onCancel)
      SwiftUI.Canvas { context, size in
        let count = max(1, Int(size.width / 6))
        for slot in 0..<count {
          let index = levels.count - count + slot
          let level = index < 0 ? 0 : min(1, max(0, levels[index]))
          let dot = level < 0.02
          let w: CGFloat = dot ? 3.5 : 2
          let h: CGFloat = dot ? 3.5 : 4 + 26 * level
          let rect = CGRect(x: CGFloat(slot) * 6 + 3 - w / 2, y: (size.height - h) / 2, width: w, height: h)
          context.fill(SwiftUI.Path(roundedRect: rect, cornerRadius: w / 2), with: .color(ink.opacity(dot ? 0.45 : 0.78)))
        }
      }
      .frame(height: 34)
      .accessibilityHidden(true)
      action(.stop, .done, onStop)
      action(.arrowUp, .send, onSend)
    }
    .padding(.horizontal, 2)
  }
}
#endif
