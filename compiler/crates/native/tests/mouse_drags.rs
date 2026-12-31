//! `.mouseDrags(false)` on Kotlin: the drag beside it is told a mouse never starts it (`LayerGestures.kt`'s `bloomDrag(mouse = false)`), so a
//! row that swipes under a finger leaves a mouse (a Chromebook's, a tablet's) its click; alone it changes nothing.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-mouse-drags-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.iOS(17), .android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rows.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, body: &str) -> String {
    let source = format!(
        "public struct Row: View {{\n  @State private var travel: Double = 0.0\n  public var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let root = package(tag, &source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn the_drag_is_told_a_mouse_never_starts_it() {
    let text = emit("off", "Text(\"row\").drag(.horizontal) { d in travel = d.x }.mouseDrags(false)");
    assert!(text.contains(".bloomDrag(axis = \"horizontal\", mouse = false, onChange = "), "{text}");
}

#[test]
fn a_drag_without_it_takes_every_pointer_and_alone_it_draws_nothing() {
    let text = emit("on", "Text(\"row\").drag(.horizontal) { d in travel = d.x }");
    assert!(text.contains(".bloomDrag(axis = \"horizontal\", onChange = "), "{text}");
    let alone = emit("alone", "Text(\"row\").mouseDrags(false)");
    assert!(!alone.contains("mouse ="), "{alone}");
}

#[test]
fn the_runtimes_drag_leaves_a_mouses_press_when_told() {
    let kt = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/LayerGestures.kt"),
    )
    .expect("LayerGestures.kt");
    assert!(kt.contains("if (!mouse && down.type == PointerType.Mouse) return@awaitEachGesture"), "{kt}");
}

#[test]
fn the_parent_owns_range_selection_while_rows_only_label_their_keys() {
    let text = emit(
        "selection",
        r#"VStack { Text("First").selectionItem("first") }.onSelectionDrag { id, phase in if id == "first" && phase == "began" { travel = 1.0 } }"#,
    );
    assert_eq!(text.matches(".bloomOnSelectionDrag(").count(), 1, "{text}");
    assert!(text.contains(".bloomSelectionItem(\"first\")"), "{text}");
    assert!(text.contains("id, phase ->"), "{text}");
}

#[test]
fn the_same_drawer_can_hand_the_drag_to_its_scroll_view() {
    let text = emit(
        "scroll-top",
        "Text(\"photos\").dragFromScrollTop(travel > 0.0).drag(.vertical) { d in travel = d.y }",
    );
    assert!(text.contains(".bloomDrag(axis = \"vertical\", fromScrollTop = "), "{text}");
    assert!(text.contains("travel > 0.0"), "{text}");
}
