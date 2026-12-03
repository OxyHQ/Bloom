import SwiftUI
import UIKit
import BloomUI

@MainActor func registerHostedPanel() {
  BloomIslands.register("HostedPanel") { raw, _ in
    guard let slots = try? JSONDecoder().decode([BloomHostedSlot].self, from: Data(raw.utf8)) else { return nil }
    return AnyView(SwiftUI.VStack { ForEach(slots, id: \.index) { $0 } })
  }
}

private struct HostPanel: UIViewControllerRepresentable {
  let swapped: Bool, removed: Bool
  let select: (String) -> Void

  @MainActor final class Coordinator {
    var first: UIButton?
  }
  func makeCoordinator() -> Coordinator { Coordinator() }
  func makeUIViewController(context: Context) -> BloomIslandController {
    let controller = BloomIslandController()
    for (index, name) in ["First native action", "Second native action"].enumerated() {
      let button = UIButton(type: .system, primaryAction: UIAction(title:name) { _ in select(name) })
      if index == 0 { context.coordinator.first = button }
      controller.contentSlots.mount(button, at:index)
    }
    return controller
  }
  func updateUIViewController(_ controller: BloomIslandController, context: Context) {
    if removed, let first = context.coordinator.first {
      controller.contentSlots.unmount(first)
      context.coordinator.first = nil
    }
    let order = removed ? [0] : (swapped ? [1,0] : [0,1])
    let data = try! JSONEncoder().encode(order.map { BloomHostedSlot(index:$0,width:220,height:44) })
    controller.update(name:"HostedPanel",key:"",props:String(decoding:data,as:UTF8.self),preset:"",scheme:"",colors:"")
  }
}

struct HostedPanelCheck: View {
  @State private var swapped = false
  @State private var removed = false
  @State private var selected = "None"
  var body: some View {
    SwiftUI.VStack {
      HostPanel(swapped:swapped,removed:removed) { selected = $0 }.frame(height:100)
      SwiftUI.Text(selected).accessibilityIdentifier("slot-result")
      SwiftUI.Button("Swap hosted rows") { swapped.toggle() }
      SwiftUI.Button("Remove first") { removed = true }
    }
  }
}
