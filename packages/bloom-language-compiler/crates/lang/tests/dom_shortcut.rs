//! `.keyboardShortcut(…)` and `Command` on the DOM: the modifier is the runtime's own `m$keyboardShortcut` with the key and its flags as
//! tokens (strings), the palette's nodes are `Command`, `CommandGroup` and `CommandItem` from the DOM runtime, and a flag that is not one
//! of the set is a checker error, as for every token.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_shortcut").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), &dom())
}

#[test]
fn a_shortcut_is_the_runtimes_modifier_with_its_key_and_flags() {
    let source = "public struct Bar: View {\n  @State private var open = false\n  var body: some View {\n    VStack {\n      Button(\"Commands\") { open = true }.keyboardShortcut(\"k\", .command, .textFields)\n      Button(\"Help\") { open = false }.keyboardShortcut(\"/\", .command, .shift, .global)\n      Text(\"j\").onPress { open = true }.keyboardShortcut(\"j\")\n    }\n  }\n}\n";
    let root = package("modifier", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bar.bloom", source)]);
    let out = build(&root, "Sources/Settings/Bar.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$keyboardShortcut(") && js.contains("\"k\", \"command\", \"textFields\")"), "{js}");
    assert!(js.contains("\"/\", \"command\", \"shift\", \"global\")"), "{js}");
    assert!(js.contains("\"j\")"), "{js}");
    assert!(js.contains("@oxy.so/bloom-language/dom\""), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

#[test]
fn a_flag_outside_the_set_is_an_error() {
    let source = "public struct Bar: View {\n  var body: some View {\n    Button(\"x\") {}.keyboardShortcut(\"k\", .cmd)\n  }\n}\n";
    let root = package("flag", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bar.bloom", source)]);
    let out = build(&root, "Sources/Settings/Bar.bloom");
    assert!(
        out.diagnostics.iter().any(|d| d.message.contains("shortcutFlag") && d.message.contains("`.cmd`")),
        "{:#?}",
        out.diagnostics
    );
}

#[test]
fn a_palette_is_the_runtimes_command_nodes() {
    let source = "public struct Palette: View {\n  @State private var open = false\n  @State private var last = \"\"\n  var body: some View {\n    Command(\n      CommandGroup(\"Go to\",\n        CommandItem(\"Settings\").icon(.settings).shortcut(\"⌘,\").onPress { last = \"s\" },\n        CommandItem(\"New\").subtitle(\"Create\").keywords(\"add\", \"new\").disabled(open)\n      ),\n      CommandItem(\"Out\").onPress { last = \"o\" }\n    )\n    .placeholder(\"Search\")\n    .emptyLabel(\"None\")\n    .presented($open)\n  }\n}\n";
    let root = package("palette", &[("Package.bloom", MANIFEST), ("Sources/Settings/Palette.bloom", source)]);
    let out = build(&root, "Sources/Settings/Palette.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    for expected in [
        "Command(",
        "CommandGroup(\"Go to\"",
        "CommandItem(\"Settings\")",
        "m$keywords(",
        "m$shortcut(",
        "m$emptyLabel(",
        "m$presented(",
    ] {
        assert!(js.contains(expected), "{expected}: {js}");
    }
    assert!(js.contains("\"add\", \"new\""), "{js}");
}

#[test]
fn a_closure_a_sequence_and_the_scoped_flag_are_the_runtimes() {
    let source = "public struct Keys: View {\n  @State private var n = 0\n  public var body: some View {\n    VStack {\n      Text(\"a\").keyboardShortcut(\"j\", .scoped) { n += 1 }\n      Button(\"Home\") { n = 0 }.keyboardShortcut(\"g h\")\n      Button(\"Palette\") { n = 1 }.keyboardShortcut(\"Mod+K\", .textFields)\n      Kbd(\"g h\")\n      Kbd(\"Mod+K\").size(.sm)\n    }\n  }\n}\n";
    let root = package("closure", &[("Package.bloom", MANIFEST), ("Sources/Settings/Keys.bloom", source)]);
    let out = build(&root, "Sources/Settings/Keys.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The closure is the last argument, after the key and its flags.
    assert!(js.contains("\"j\", \"scoped\", () => {"), "{js}");
    assert!(js.contains("\"g h\")"), "{js}");
    assert!(js.contains("\"Mod+K\", \"textFields\")"), "{js}");
    assert!(js.contains("Kbd(\"g h\")") && js.contains("m$size(Kbd(\"Mod+K\"), \"sm\")"), "{js}");
}

#[test]
fn a_flag_outside_the_set_is_an_error_with_a_closure_too() {
    let source = "public struct Bar: View {\n  var body: some View {\n    Text(\"x\").keyboardShortcut(\"k\", .panel) {}\n  }\n}\n";
    let root = package("scoped", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bar.bloom", source)]);
    let out = build(&root, "Sources/Settings/Bar.bloom");
    assert!(
        out.diagnostics.iter().any(|d| d.message.contains("shortcutFlag") && d.message.contains("`.panel`")),
        "{:#?}",
        out.diagnostics
    );
}
