//! `Button(…).stopPropagation()` on Android: nothing to stop. Compose gives a press to the innermost clickable alone, so a Button
//! inside a pressable row presses only itself, with or without it; the spec says so (`modifierPlatforms`: the web's and iOS's), and
//! the Compose backend accepts it, reports nothing and writes the same Button.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-stop-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rows.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    let root = package(tag, source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

/// Homiio's notification row: a delete Button in the trailing slot of a row that opens the notification.
fn row(stop: &str) -> String {
    format!(
        "public struct Row: View {{\n  let open: () -> Void\n  let delete: () -> Void\n  public var body: some View {{\n    ListItem(Text(\"Rent is due\"))\n      .trailing(Button(\"Delete\"){stop}.onPress {{ delete() }})\n      .onPress {{ open() }}\n  }}\n}}\n"
    )
}

#[test]
fn a_buttons_press_is_its_own_with_or_without_it() {
    let stopped = emit("on", &row(".stopPropagation()"));
    let plain = emit("off", &row(""));
    // The row's press and the Button's are two clickables, the Button's inside the row's: Compose runs the innermost alone.
    assert!(stopped.contains("delete()"), "{stopped}");
    assert!(stopped.contains("open()"), "{stopped}");
    assert_eq!(stopped, plain.replace("bloom-native-stop-off", "bloom-native-stop-on"));
}
