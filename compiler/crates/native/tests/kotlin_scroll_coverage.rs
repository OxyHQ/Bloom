//! A scroll's and a list's modifiers on the Kotlin backend, each drawn as the DOM draws it (`scripts/check-modifier-coverage.mjs`):
//! `ScrollView.spacing` is its content column's (`contentSpacing`), `VirtualList.spacing` the room between its items, `.keyboardTaps`
//! what a tap does to the keyboard ([KeyboardTaps]) and `ScrollArea.scrollbar` its indicator ([ScrollbarVisibility]).

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root =
        std::env::temp_dir().join(format!("bloom-native-scroll-coverage-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shell\",\n  platforms: [.android(26)],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Shell.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

fn view(body: &str) -> String {
    format!(
        "public struct Shell: View {{\n  @State var text = \"\"\n  var body: some View {{\n{body}\n  }}\n}}\n"
    )
}

#[test]
fn a_scroll_views_spacing_is_its_content_columns() {
    let (text, problems) =
        emit(&view("    ScrollView {\n      Text(\"a\")\n      Text(\"b\")\n    }\n    .spacing(.md)"));
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("contentSpacing = Space.md"), "{text}");
}

#[test]
fn a_lists_spacing_is_the_room_between_its_items() {
    let (text, problems) =
        emit(&view("    VirtualList([\"a\", \"b\"], { row in Text(row.item) })\n      .spacing(.sm)"));
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("spacing = Space.sm"), "{text}");
}

#[test]
fn keyboard_taps_reach_the_scroll_and_the_scroll_area() {
    let (text, problems) = emit(&view(
        "    VStack {\n      ScrollView { TextField($text, \"x\") }\n        .keyboardTaps(.handled)\n      ScrollArea { Text(\"a\") }\n        .keyboardTaps(.never)\n    }",
    ));
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("keyboardTaps = KeyboardTaps.handled"), "{text}");
    assert!(text.contains("keyboardTaps = KeyboardTaps.never"), "{text}");
}

#[test]
fn a_scroll_areas_indicator_is_its_scrollbar() {
    let (text, problems) = emit(&view(
        "    VStack {\n      ScrollArea { Text(\"a\") }\n        .scrollbar(.always)\n      ScrollArea { Text(\"b\") }\n        .scrollbar(.never)\n    }",
    ));
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("scrollbar = ScrollbarVisibility.always"), "{text}");
    assert!(text.contains("scrollbar = ScrollbarVisibility.never"), "{text}");
}
