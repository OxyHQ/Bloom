#if canImport(SwiftUI)
import Testing
import SwiftUI
@testable import BloomUI
#if canImport(AppKit)
import AppKit
#endif

@Suite struct TableTests {
  @Test func fixedAndFitAreReservedBeforeSharesAndFloors() {
    var table = TableTracks(columns: [
      TableTrack(width: .init(points: 60)), TableTrack(width: .fit),
      TableTrack(share: 1, minimum: 80), TableTrack(share: 3),
    ], fit: [0, 100])
    #expect(table.widths(in: 560) == [60, 100, 100, 300])
    #expect(table.widths(in: 400) == [60, 100, 80, 160])
    table.inset = true
    #expect(table.widths(in: 400) == [72, 100, 80, 148])
    table.columns[1].threshold = 401
    #expect(table.widths(in: 400) == [72, 0, 82, 246])
    #expect(table.widths(in: 401) == [72, 100, 80, 149])
    #expect(table.widths(in: 90) == [72, 0, 80, 0])
  }

  #if canImport(AppKit)
  @MainActor private final class Frames {
    var values: [String: CGRect] = [:]
  }

  private struct Probe: View {
    let name: String
    let frames: Frames
    var fixed: CGFloat?
    var body: some View {
      SwiftUI.Color.red.frame(width: fixed, height: 18)
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .named("bounds")) } action: {
          frames.values[name] = $0
        }
    }
  }

  @Test @MainActor func anEmptyBodyTracksTheRowsOfTheSameTable() {
    let frames = Frames()
    func grid(_ names: [String]) -> some View {
      BloomUI.Table {
        TableHeader {
          TableColumn("File").sort(.ascending) { }.width(.fit)
          TableColumn("Size").align(.end)
        }
        TableBody {
          ForEach(names, id: \.self) { name in
            TableRow {
              TableCell(Probe(name: name, frames: frames, fixed: 90))
              TableCell(17.0)
            }.selected(name == "First")
          }
        }.emptyState(Probe(name: "empty", frames: frames))
      }.minWidth(400).coordinateSpace(name: "bounds")
    }
    let host = NSHostingView(rootView: grid([]))
    host.sizingOptions = []
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 300, height: 280),
                          styleMask: [.borderless], backing: .buffered, defer: false)
    window.contentView = host
    defer { window.contentView = nil }
    func waitFor(_ key: String) {
      let end = Date().addingTimeInterval(1)
      repeat {
        host.layoutSubtreeIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.01))
      } while frames.values[key] == nil && Date() < end
    }
    waitFor("empty")
    #expect(frames.values["empty"]?.width == 400)
    host.rootView = grid(["First"])
    waitFor("First")
    #expect(frames.values["First"]?.width == 90)
    frames.values.removeValue(forKey: "empty")
    host.rootView = grid([])
    waitFor("empty")
    #expect(frames.values["empty"]?.width == 400)
  }

  @Test @MainActor func columnsFlowThroughErasedCellsAndRows() {
    let frames = Frames()
    let header = TableHeader {
      TableColumn(Probe(name: "label", frames: frames)).width(.fit)
      TableColumn(Probe(name: "date", frames: frames)).width(100).hiddenBelow(400)
      TableColumn(Probe(name: "notes", frames: frames)).share(1)
    }
    let body = TableBody {
      ForEach([30, 70], id: \.self) { width in
        TableRow {
          AnyView(TableCell(Probe(name: "name\(width)", frames: frames, fixed: CGFloat(width))))
          AnyView(TableCell(Probe(name: "date\(width)", frames: frames)))
          AnyView(TableCell(Probe(name: "notes\(width)", frames: frames)))
        }
      }
    }
    let root = BloomUI.Table(AnyView(header), AnyView(body)).coordinateSpace(name: "bounds")
    let host = NSHostingView(rootView: root)
    host.sizingOptions = []
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 500, height: 300),
                          styleMask: [.borderless], backing: .buffered, defer: false)
    window.contentView = host
    defer { window.contentView = nil }
    func resize(_ width: CGFloat, until ready: () -> Bool) {
      window.setContentSize(CGSize(width: width, height: 300))
      let end = Date().addingTimeInterval(1)
      repeat {
        host.layoutSubtreeIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.01))
      } while !ready() && Date() < end
    }
    resize(500) { frames.values["notes30"]?.minX == 206 }
    #expect(frames.values["notes30"]?.minX == 206)
    #expect(frames.values["date70"]?.width == 76)
    #expect(frames.values["notes"]?.minX == frames.values["notes70"]?.minX)
    resize(320) { frames.values["notes70"]?.minX == 106 }
    #expect(frames.values["notes70"]?.minX == 106)
    #expect(frames.values["notes30"]?.maxX == 308)
    #expect(frames.values["date30"]?.width == 0)
    #expect(frames.values["notes"]?.minX == frames.values["notes30"]?.minX)
  }
  #endif
}
#endif
