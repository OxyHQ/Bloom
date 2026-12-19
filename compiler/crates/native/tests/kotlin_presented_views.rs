//! What a view presents on the Kotlin backend: a `Dialog` node (`BloomDialog`), a sheet on a view value, and an
//! `@Observable` field its `init` writes (`BloomInitState`).

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-presented-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Presented");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Presented\",\n  platforms: [.android(26)],\n  targets: [.module(\"Presented\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Presented.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    let root = package(tag, source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

fn view(body: &str) -> String {
    format!(
        "let WIDTH = 420.0\npublic struct Probe: View {{\n  let content: View\n  @State private var open = false\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    )
}

/// OxyAccountSheet's centred card: `BloomDialog`, its binding, name, padding, width, ceiling and scroll.
#[test]
fn a_dialog_node_is_bloom_dialog() {
    let text = emit(
        "dialog",
        &view(
            "Dialog(Text(\"a\")).title(\"Welcome\").label(\"Sign in\").dismissOnBackdrop(false).scrollable().padding(.xl).maxHeightRatio(0.9).frame(maxWidth: WIDTH).presented($open)",
        ),
    );
    assert!(text.contains("BloomDialog(presented = "), "{text}");
    for part in [
        "label = \"Sign in\"",
        "title = \"Welcome\"",
        "dismissOnBackdrop = false",
        "scrollable = true",
        "padding = Space.xl",
        "maxHeightRatio = (0.9).toFloat()",
        "maxWidth = androidx.compose.ui.unit.Dp((WIDTH).toFloat())",
    ] {
        assert!(text.contains(part), "{part}: {text}");
    }
}

/// A dialog's art (`.illustration(view)`, a composable lambda) and a neutral glass button (`color: "secondary"`).
#[test]
fn a_dialog_draws_its_illustration_and_a_secondary_button() {
    let text = emit(
        "dialog-art",
        &view(
            "Dialog(Text(\"a\")).illustration(Text(\"art\")).title(\"Leave?\").buttons([{ label: \"Appoint\", color: \"secondary\" }, { label: \"Leave\", color: .destructive }]).presented($open)",
        ),
    );
    for part in [
        "illustration = {",
        "DialogButton(label = \"Appoint\", color = \"secondary\")",
        "DialogButton(label = \"Leave\", color = \"destructive\")",
    ] {
        assert!(text.contains(part), "{part}: {text}");
    }
}

/// A dialog's `.message(text)`, as on the web and SwiftUI: the muted line under the title, a string or a value that may be `none`, on a
/// `Dialog` node and on one a view presents (`.dialog($open, Dialog(…))`). It was a problem (`.message` "not supported").
#[test]
fn a_dialog_says_its_message() {
    let text = emit(
        "dialog-message",
        &view("Dialog(Text(\"a\")).title(\"Delete?\").message(\"This cannot be undone.\").presented($open)"),
    );
    assert!(text.contains("title = \"Delete?\", message = \"This cannot be undone.\""), "{text}");
    let text = emit(
        "dialog-message-presented",
        "public struct Probe: View {\n  let note: String?\n  @State private var open = false\n  var body: some View {\n    Text(\"x\").dialog($open, Dialog { Text(\"a\") }.title(\"Rename\").message(note))\n  }\n}\n",
    );
    assert!(text.contains("message = note"), "{text}");
}

/// `content.sheet(open, { … })`: the value as it is, and the sheet after it, its content any view (no `BottomSheet`).
#[test]
fn a_view_value_presents_a_sheet() {
    let text = emit("sheet", &view("content.sheet(open, { Text(\"b\") })"));
    assert!(text.contains("content()\n"), "{text}");
    assert!(text.contains("BloomSheet(open = open"), "{text}");
}

/// SidebarState: `var collapsed: Bool`, written by `init`.
#[test]
fn an_observable_field_its_init_writes_is_init_state() {
    let text = emit(
        "observable",
        "@Observable\npublic final class Panel {\n  public var collapsed: Bool\n  public init(collapsed: Bool = false) {\n    self.collapsed = collapsed\n  }\n}\n",
    );
    assert!(text.contains("var collapsed: Boolean by BloomInitState()"), "{text}");
}

/// `.frame(width:)` on a dialog: its card's width (never past its `maxWidth`) and a side sheet's, as the DOM's `--bl-dialog-width`; it
/// was "not supported". `.full` is the dialog's own width (all its room): nothing to write.
#[test]
fn a_dialog_has_its_width() {
    let text = emit(
        "dialog-width",
        &view("Dialog(Text(\"a\")).frame(width: \"360\", maxWidth: WIDTH).presented($open)"),
    );
    assert!(text.contains("width = androidx.compose.ui.unit.Dp(360.0f)"), "{text}");
    assert!(text.contains("maxWidth = androidx.compose.ui.unit.Dp((WIDTH).toFloat())"), "{text}");
    let text = emit("dialog-full", &view("Dialog(Text(\"a\")).frame(width: .full).presented($open)"));
    assert!(text.contains("BloomDialog(presented = ") && !text.contains("width ="), "{text}");
}
