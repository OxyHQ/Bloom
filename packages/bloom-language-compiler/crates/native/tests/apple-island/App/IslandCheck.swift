import SwiftUI
import BloomUI
import IslandKeyedSuggestions
import NewSkill
import ControlFace
import SettingsChoiceCheck

@main
struct IslandCheck: App {
  init() {
    IslandKeyedSuggestions__register()
    NewSkill__register()
    ControlFace__register()
    BloomIslands.register("KeyboardPowerCheck") { _, _ in AnyView(KeyboardPowerCheck()) }
    registerMeasuredNote()
    registerHostedPanel()
  }

  var body: some Scene {
    WindowGroup {
      if ProcessInfo.processInfo.arguments.contains("-keyboard-power") {
        KeyboardPowerHost()
      } else if ProcessInfo.processInfo.arguments.contains("-settings-select") {
        ChoicesCheckScreen()
      } else if ProcessInfo.processInfo.arguments.contains("-host-slots") {
        HostedPanelCheck()
      } else if ProcessInfo.processInfo.arguments.contains("-test-map") {
        PressCheck()
      } else if ProcessInfo.processInfo.arguments.contains("-measure") {
        MeasuredPanel()
      } else if ProcessInfo.processInfo.arguments.contains("-test-control") {
        NativeControlScreen()
      } else if ProcessInfo.processInfo.arguments.contains("-test-form") {
        NativeFormScreen()
      } else {
        CheckScreen()
      }
    }
  }
}

private struct CompiledChoices: UIViewControllerRepresentable {
  let choices: [Choice]
  let scheme: String
  let onEvent: (String, String) -> Void

  func makeUIViewController(context: Context) -> BloomIslandController { BloomIslandController() }

  func updateUIViewController(_ controller: BloomIslandController, context: Context) {
    controller.onEvent = onEvent
    let bytes = try! JSONEncoder().encode(["choices": choices])
    controller.update(name: "IslandKeyedSuggestions", key: "", props: String(decoding: bytes, as: UTF8.self),
                      preset: "", scheme: scheme, colors: ##"{"foreground":"#2255bb"}"##)
  }
}

private struct CheckScreen: View {
  @State private var swapped = false
  @State private var event = "None"
  @State private var secondEvent = "None"

  var body: some View {
    let first = Choice(id: "a", title: "First choice")
    let second = Choice(id: "b", title: "Second choice")
    return SwiftUI.VStack {
      CompiledChoices(choices: swapped ? [second, first] : [first, second], scheme: swapped ? "dark" : "light") { name, payload in
        guard name == "onPick", let value = try? JSONDecoder().decode(String.self, from: Data(payload.utf8)) else { return }
        event = value
      }.frame(height: 60)
      SwiftUI.Text("Picked \(event)").accessibilityIdentifier("last-pick")
      SwiftUI.Button("Reorder") { swapped.toggle() }
      CompiledChoices(choices: [Choice(id: "other", title: "Other conversation")], scheme: "light") { name, payload in
        guard name == "onPick", let value = try? JSONDecoder().decode(String.self, from: Data(payload.utf8)) else { return }
        secondEvent = value
      }.frame(height: 30)
      SwiftUI.Text("Picked \(secondEvent)").accessibilityIdentifier("second-pick")
    }
  }
}

private struct NativeFormScreen: View {
  @State private var saved = ""

  var body: some View {
    SwiftUI.VStack {
      CompiledForm { name, json in
        guard name == "onSave", let value = try? JSONDecoder().decode(String.self, from: Data(json.utf8)) else { return }
        saved = value
      }.frame(height: 120)
      SwiftUI.Text(saved).accessibilityIdentifier("saved-value")
    }
  }
}

private struct CompiledForm: UIViewControllerRepresentable {
  let onEvent: (String, String) -> Void

  func makeUIViewController(context: Context) -> BloomIslandController { BloomIslandController() }

  func updateUIViewController(_ controller: BloomIslandController, context: Context) {
    controller.onEvent = onEvent
    controller.update(name: "NewSkill", key: "", props: "{}", preset: "", scheme: "light", colors: "{}")
  }
}

private struct NativeControlScreen: View {
  @State private var active = false
  @State private var selected = false

  var body: some View {
    SwiftUI.VStack {
      BloomIslandRoot(name: "ControlFace", props: "{\"active\":\(active),\"selected\":\(selected)}") { name, _ in
        if name == "onToggle" { selected.toggle() }
      }
      SwiftUI.Button("Enable control") { active = true }
    }
  }
}

private struct ChoicesCheckScreen: View {
  @State private var value = "legacy"
  @State private var changes = 0
  @State private var locked = false

  var body: some View {
    SwiftUI.VStack {
      SettingsChoiceCheck(value: value, options: [
        OptionRecord(value: "es", label: "Español"), OptionRecord(value: "en", label: "English"),
      ], locked: locked) { next in
        value = next
        changes += 1
      }.frame(height: 76)
      SwiftUI.Text("Changes \(changes)").accessibilityIdentifier("choice-count")
      SwiftUI.Button("Lock choice") { locked = true }
    }
  }
}

private struct PressCheck: View {
  @State private var opens = 0
  @State private var holds = 0
  var body: some View {
    SwiftUI.VStack {
      SwiftUI.Text("Open location")
        .bloomFrame(width: .full, height: 100.0)
        .bloomOnPress { opens += 1 }
        .bloomOnLongPress { holds += 1 }
      SwiftUI.Text("\(opens) opens, \(holds) holds").accessibilityIdentifier("receipts")
    }
  }
}

private struct KeyboardPowerCheck: View {
  @State private var open = false
  var body: some View {
    SwiftUI.Button("Power") { open = true }
      .background(KeyboardOverlay($open) {
        SwiftUI.Button("Pick power") { open = false }
          .frame(maxWidth: .infinity, minHeight: 50)
      })
  }
}

private struct KeyboardPowerHost: View {
  @State private var draft = ""
  var body: some View {
    SwiftUI.VStack {
      BloomIslandRoot(name: "KeyboardPowerCheck", props: "{}") { _, _ in }
        .frame(width: 90, height: 44).clipped()
      SwiftUI.TextField("Draft", text: $draft)
      Spacer()
    }
  }
}
