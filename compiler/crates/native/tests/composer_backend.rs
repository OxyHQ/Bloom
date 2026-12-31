use std::path::Path;

#[test]
fn standalone_composer_calls_the_shared_compiled_view_on_each_platform() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/packages/message-composer");
    let path = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("standalone-composer");
    std::fs::create_dir_all(path.join("Sources/Screen")).unwrap();
    for rel in ["Package.bloom", "Sources/Screen/Screen.bloom"] {
        std::fs::copy(fixture.join(rel), path.join(rel)).unwrap();
    }
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    for target in [bloom_native::Target::KotlinCompose, bloom_native::Target::SwiftUI] {
        let files = bloom_native::emit(&program, target).unwrap_or_else(|p| panic!("{p:?}"));
        let src = files.iter().map(|f| f.text.as_str()).collect::<String>();
        assert_eq!(src.matches("PortableComposer(").count(), 4, "{src}");
        if matches!(target, bloom_native::Target::KotlinCompose) {
            assert_eq!(src.matches("dockEdge = dockControlEdge").count(), 4, "{src}");
            assert_eq!(src.matches("dockActionEdge = dockActionEdge").count(), 4, "{src}");
        }
        for value in ["\"pill\"", "\"chat\"", "maxLines", "onSubmit", "grow"] {
            assert!(src.contains(value), "{value} missing in {src}");
        }
        let separator = if matches!(target, bloom_native::Target::KotlinCompose) { " = " } else { ": " };
        for option in ["true", "false", "grow"] {
            assert!(src.contains(&format!("expandOnFocus{separator}{option}")), "{src}");
        }
        assert!(!src.contains("ComposerLayout."), "a string layout was emitted as a Kotlin enum");
    }
}

/// One bar, one geometry (`ComposerBar.bloom`): every circular control of the composer takes the
/// bar's single `edge`. Controls beside slots inherit the button size. Plain pills,
/// joined actions and the detached disc in a chat keep the bar's geometry.
#[test]
fn every_circular_control_of_a_bar_has_the_bars_one_edge() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let view = std::fs::read_to_string(root.join("PortableComposer.generated.kt")).unwrap();
    let bar = std::fs::read_to_string(root.join("ComposerBar.generated.kt")).unwrap();
    let circles = view.matches("shape = ButtonShape.circle").count();
    assert_eq!(circles, 3, "the stop, the microphone and the send: {view}");
    assert_eq!(view.matches("bloomFrame(width = edge, height = edge)").count(), circles, "{view}");
    // The host chooses the dock diameter and the joined action target together.
    // Only the joined editor can grow, using the inset left by its own action.
    assert_eq!(view.matches(", pillActionEdge, onSubmit").count(), 3, "{view}");
    for rule in [
        "val hasLeading = onAccessory != null || leading != null || modeControl != null",
        "val hasInlineControls = hasLeading || emptyAction != null || (!expandOnFocus && trailing != null)",
        "val joined = inDock && !expandOnFocus && !hasLeading",
        "val pillActionEdge: Double? = (if (hasInlineControls && !joined) null else actionEdge)",
    ] {
        assert!(view.contains(rule), "missing {rule}: {view}");
    }
    assert_eq!(view.matches(", barEdge, onSubmit").count(), 1, "{view}");
    assert!(view.contains("dockEdge: Double = outerDiscEdge"), "{view}");
    assert!(view.contains("val barEdge = (if (inDock) dockEdge else islandEdge)"), "{view}");
    assert!(view.contains("dockActionEdge: Double = controlEdge"), "{view}");
    assert!(view.contains("val barInset = (barEdge - actionEdge) / 2.0"), "{view}");
    assert!(view.contains("val editorInset = (actionEdge - controlEdge) / 2.0"), "{view}");
    assert!(view.contains("onMicrophone, emptyAction, inDock)"), "{view}");
    assert!(view.contains("if (inDock) VAlign.end else VAlign.center"), "{view}");
    assert_eq!(view.matches("minHeight = barEdge").count(), 5, "{view}");
    assert!(
        bar.contains("val outerDiscSize = Math.addExact(controlSize, Math.multiplyExact(2L, capsuleInset))"),
        "{bar}"
    );
    assert!(bar.contains("val outerDiscEdge: Double = (outerDiscSize).toDouble()"), "{bar}");
}

#[test]
fn chat_composer_is_the_same_compiled_composer_with_its_own_option_names() {
    let path = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("standalone-chat-composer");
    std::fs::create_dir_all(path.join("Sources/Screen")).unwrap();
    std::fs::write(
        path.join("Package.bloom"),
        "let package = Package(name: \"Chat\", platforms: [.android(26)], targets: [.module(\"Screen\")])\n",
    )
    .unwrap();
    std::fs::write(
        path.join("Sources/Screen/Screen.bloom"),
        "public struct Ask: View {
  @State private var draft = \"\"
  func send(_ text: String) { draft = \"\" }
  func dictate() {}
  public var body: some View {
    ChatComposer($draft, { onSend: send, onMicPress: dictate, maxLines: 3 })
  }
}
",
    )
    .unwrap();
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    let files =
        bloom_native::emit(&program, bloom_native::Target::KotlinCompose).unwrap_or_else(|p| panic!("{p:?}"));
    let src = files.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(
        src.contains("PortableComposer(draft = Binding({ draft }, { draft = it }), layout = \"chat\""),
        "{src}"
    );
    assert!(src.contains("onSubmit = ::send") && src.contains("onMicrophone = ::dictate"), "{src}");
    assert!(src.contains("maxLines = 3L"), "{src}");
}

/// The app's own parts of the bar, as the React composer's slots: the mode control beside the add button
/// (`modeControl`), an add button of its own (`leading`), a view between the field and the action
/// (`trailing`) and the voice action that takes send's place while the draft is empty (`emptyAction`).
/// A view given to a slot reaches the compiled composer as a composable lambda, and the compiled composer
/// draws each in the places the React pill does, with the microphone kept beside the empty action.
#[test]
fn a_composer_draws_the_apps_own_parts_in_its_slots() {
    let golden =
        std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/composer_slots.kt"))
            .unwrap();
    for slot in [
        "leading = null",
        "leading = {",
        "modeControl = {",
        "modeControl = null",
        "compactModeControl = {",
        "compactModeControl = null",
        "trailing = {",
        "emptyAction = {",
        "emptyAction = null",
    ] {
        assert!(golden.contains(slot), "{slot} missing in {golden}");
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let view = std::fs::read_to_string(root.join("PortableComposer.generated.kt")).unwrap();
    // The focus card holds the mode control apart from the add button (which stays at the pill's foot, folded or not), and the
    // pill's own row holds the add button, then the mode control.
    assert_eq!(view.matches("val mode = modeControl").count(), 2, "{view}");
    assert_eq!(view.matches("val leading = leading").count(), 3, "{view}");
    // The pill that expands on focus draws no folded mode icon, as Bloom's React pill does not.
    assert!(!view.contains("val compact = compactModeControl"), "{view}");
    // All four call sites keep the app's empty action and microphone. Only the chat pill
    // can join them to an enclosing panel's glass. The other rows keep their own discs.
    assert_eq!(view.matches(", onMicrophone, emptyAction)").count(), 3, "{view}");
    assert_eq!(view.matches(", onMicrophone, emptyAction, inDock)").count(), 1, "{view}");
    assert_eq!(view.matches("edge, microphone, joined").count(), 2, "{view}");
    assert_eq!(view.matches("PortableMicrophone(").count(), 3, "{view}");
}

/// The pill's states (`composer_states` golden): the files waiting to be sent are tiles in the card (`above`), the suggestions stand over it
/// (`outside`) and a recording takes the field's place (`recordingRow`), each from the options the app writes (`attachments`, `suggestions`,
/// `recording` and `levels`), and the handlers reach the runtime's parts.
#[test]
fn the_pill_draws_its_states_in_the_slots_the_options_name() {
    let golden = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/composer_states.kt"),
    )
    .unwrap();
    for part in [
        "above = { ComposerTiles(files.map { so.oxy.bloom.ui.ComposerTile(",
        "outside = { ComposerSuggestionRows(hints.map { so.oxy.bloom.ui.ComposerSuggestion(",
        "recordingRow = (if (recording)",
        "ComposerRecordingRow(levels = levels, onCancel = {",
        "selectedAt(",
    ] {
        assert!(golden.contains(part), "{part} missing in {golden}");
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let view = std::fs::read_to_string(root.join("PortableComposer.generated.kt")).unwrap();
    // The states are drawn in the card of the pill that expands on focus and in the pill with an accessory, not in the plain pill or the chat bar.
    // The islands (the chat layout) have the same states.
    assert_eq!(view.matches("val above = above").count(), 4, "{view}");
    assert_eq!(view.matches("val recordingRow = recordingRow").count(), 3, "{view}");
}

/// Importing ChatComposer also puts its PortableComposer declaration in the program.
/// That must not bypass the node path carrying the computed argument slots.
#[test]
fn an_imported_portable_composer_keeps_every_state() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let path = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("imported-composer");
    let screen = path.join("Sources/Screen");
    let composer = path.join("Sources/ChatComposer");
    std::fs::create_dir_all(&screen).unwrap();
    std::fs::create_dir_all(&composer).unwrap();
    std::fs::write(
        path.join("Package.bloom"),
        r#"
        let package = Package(name: "WithComposer", platforms: [.iOS(17), .android(26), .web],
            targets: [.module("ChatComposer"), .module("Screen", dependencies: ["ChatComposer"])])
    "#,
    )
    .unwrap();
    for file in ["ComposerBar.bloom", "PortableComposer.bloom", "RecordingMeter.bloom"] {
        std::fs::copy(root.join("../../../ui/Sources/ChatComposer").join(file), composer.join(file)).unwrap();
    }
    let ask = std::fs::read_to_string(root.join("tests/golden/composer_states.bloom")).unwrap();
    // A caller can use the same editor for its own preview and a list of files.
    let ask = ask.replace(
        "attachments: files,",
        r#"attachments: files, hasAttachments: recording, above: Text("Preview"),"#,
    );
    std::fs::write(screen.join("Ask.bloom"), format!("import ChatComposer\n{ask}")).unwrap();
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    let files =
        bloom_native::emit(&program, bloom_native::Target::KotlinCompose).unwrap_or_else(|p| panic!("{p:?}"));
    let call = files.iter().find(|f| f.text.contains("fun Ask(")).expect("Ask screen");
    for slot in [
        "above = if (files.isNotEmpty())",
        "ComposerTiles(",
        "\"Preview\"",
        "outside = { ComposerSuggestionRows(",
        "recordingRow = (if (recording)",
        "hasAttachments = files.isNotEmpty() || (recording)",
    ] {
        assert!(call.text.contains(slot), "{slot} missing in {}", call.text);
    }
    let swift =
        bloom_native::emit(&program, bloom_native::Target::SwiftUI).unwrap_or_else(|p| panic!("{p:?}"));
    let call = swift.iter().find(|f| f.text.contains("struct Ask:")).expect("Ask screen");
    for slot in [
        "hasAttachments: !files.isEmpty || (recording)",
        "above: { ComposerTiles(files, onRemove:",
        r"id: \.id, name: \.name, source: { $0.src }, preview: { Text(",
        "\"Preview\"",
        "outside: { ComposerSuggestionRows(hints, onSelect:",
        "recordingRow: { (recording) ? ComposerRecordingRow(",
        "ComposerRecordingRow(levels: levels, onCancel:",
    ] {
        assert!(call.text.contains(slot), "{slot} missing in {}", call.text);
    }
}

/// With files waiting the action is send, not the microphone: the composer hands the bar whether it holds attachments
/// (`hasAttachments`), and the bar's three choices (the app's empty action, the microphone, a disabled send) read it.
#[test]
fn a_composer_with_files_hands_the_bar_whether_it_holds_attachments() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let view = std::fs::read_to_string(root.join("PortableComposer.generated.kt")).unwrap();
    assert_eq!(view.matches("message.isEmpty() && !hasAttachments").count(), 3, "{view}");
    assert_eq!(view.matches("PortableMessageAction(draft.value, hasAttachments,").count(), 4, "{view}");
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden");
    let with = std::fs::read_to_string(golden.join("composer_states.kt")).unwrap();
    assert!(with.contains("hasAttachments = files.isNotEmpty()"), "{with}");
    // The chat layout's attachments are the stack's own rows; the bar still learns that it holds some.
    let chat = std::fs::read_to_string(golden.join("composer_parts.kt")).unwrap();
    assert!(chat.contains("hasAttachments = files.isNotEmpty()"), "{chat}");
    let without = std::fs::read_to_string(golden.join("chat_composer.kt")).unwrap();
    assert!(without.contains("hasAttachments = false"), "{without}");
}

/// A view-typed prop of the caller handed to a slot of another view (`emptyAction: emptyAction`) is the content of the slot's `@ViewBuilder`
/// closure in Swift: the value alone matches no overload (`generic parameter 'EmptyAction' could not be inferred`), so every call carries it
/// as `{ emptyAction }`, and none passes the bare value.
#[test]
fn the_swift_composer_hands_a_view_slot_as_the_closures_content() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/ios/Sources/BloomUI/Nodes");
    let view = std::fs::read_to_string(root.join("PortableComposer.generated.swift")).unwrap();
    assert_eq!(view.matches("emptyAction: { emptyAction })").count(), 4, "{view}");
    assert!(!view.contains("emptyAction: emptyAction)"), "{view}");
}

/// `Composer(…).autoFocus()` and `{ autoFocus: true }`: the compiled composer's field takes the focus when the composer appears, in a sheet once
/// the sheet has finished opening (the editor's `.focusWhenPresented()`, which waits for its sheet: `AutoFocusOnce`/`LocalSheetSettled` on
/// Android, `FocusWhenPresented`/`bloomSheetSettled` on SwiftUI). A composer that asks nothing hands the field no focus.
#[test]
fn a_composer_asked_to_focus_hands_its_field_the_auto_focus() {
    let path = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("composer-auto-focus");
    std::fs::create_dir_all(path.join("Sources/Screen")).unwrap();
    std::fs::write(
        path.join("Package.bloom"),
        "let package = Package(name: \"Ask\", platforms: [.android(26), .iOS(17)], targets: [.module(\"Screen\")])\n",
    )
    .unwrap();
    std::fs::write(
        path.join("Sources/Screen/Screen.bloom"),
        "public struct Ask: View {\n  @State private var draft = \"\"\n  @State private var open = false\n  var body: some View {\n    VStack {\n      Button(\"Ask\").onPress { open = true }\n      Composer($draft, { layout: \"chat\" })\n    }\n    .sheet($open) {\n      BottomSheet {\n        Composer($draft, { layout: \"pill\", onSubmit: { _ in } }).autoFocus()\n        Composer($draft, { layout: \"chat\", autoFocus: open })\n      }\n    }\n  }\n}\n",
    )
    .unwrap();
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    for target in [bloom_native::Target::KotlinCompose, bloom_native::Target::SwiftUI] {
        let files = bloom_native::emit(&program, target).unwrap_or_else(|p| panic!("{p:?}"));
        let src = files.iter().map(|f| f.text.as_str()).collect::<String>();
        let separator = if matches!(target, bloom_native::Target::KotlinCompose) { " = " } else { ": " };
        assert_eq!(src.matches("PortableComposer(").count(), 3, "{src}");
        assert_eq!(src.matches(&format!("autoFocus{separator}true")).count(), 1, "{src}");
        assert_eq!(src.matches(&format!("autoFocus{separator}open")).count(), 1, "{src}");
    }
    // The compiled composer hands it to its field, whose `.focusWhenPresented()` waits for the sheet.
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime");
    let kotlin =
        std::fs::read_to_string(root.join("android/so/oxy/bloom/ui/PortableComposer.generated.kt")).unwrap();
    assert_eq!(kotlin.matches("1L), autoFocus").count(), 4, "{kotlin}");
    assert!(kotlin.contains("focusWhenPresented = true"), "{kotlin}");
    let swift =
        std::fs::read_to_string(root.join("ios/Sources/BloomUI/Nodes/PortableComposer.generated.swift"))
            .unwrap();
    assert_eq!(swift.matches("autoFocus: autoFocus").count(), 4, "{swift}");
    assert!(swift.contains(".focusWhenPresented()"), "{swift}");
}
