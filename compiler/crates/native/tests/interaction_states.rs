//! Bloom's interaction states (`docs/interaction-states.mdx`) on the native backends: a surface takes the layer by its role, so a view
//! with only `.onPress` (a logo, a count, a story's ring) draws none and a row asks with `.interactionStates(true)`; the press is drawn
//! in the view's corner whatever the order the corner is written in, and `.interactionStates(…)` reaches the press (Kotlin's
//! `bloomOnPress(states =)`, SwiftUI's `BloomPressTarget`, right after its press).

fn package(name: &str, source: &str) -> std::path::PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-states-{name}-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rows.bloom"), source).expect("source");
    root
}

const ROWS: &str = "public struct Rows: View {\n  let open: () -> Unit\n\n  var body: some View {\n    VStack {\n      HStack { Text(\"Who to follow\") }\n        .corner(.lg)\n        .interactionStates(true)\n        .onPress { open() }\n      HStack { Text(\"Clip\") }\n        .interactionStates(false)\n        .onPress { open() }\n        .corner(.sm)\n    }\n  }\n}\n";

#[test]
fn kotlin_hands_the_press_its_corner_and_its_states() {
    let root = package("kotlin", ROWS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(", states = true, stateShape = cornerShape(Corner.lg))"), "{text}");
    assert!(text.contains(", states = false, stateShape = cornerShape(Corner.sm))"), "{text}");
    assert!(!text.contains("bloomInteractionStates"), "{text}");
}

#[test]
fn swiftui_unclipped_rows_round_the_background_and_press_without_clipping_the_badge() {
    let root = package(
        "swift-overflow",
        r#"
public struct Destinations: View {
  let selected: Bool
  let open: () -> Unit
  var body: some View {
    VStack {
      HStack { Icon(.notification3).glyphBadge(TabBadge.count(3), selected) }
        .background(selected ? .primary : .transparent)
        .corner(.full)
        .clipped(false)
        .when(.focused) { v in v.ring(.primary, .thick) }
        .interactionStates(true)
        .onPress { open() }
      ZStack { Icon(.notification3).glyphBadge(TabBadge.count(42)) }
        .corner(.full)
        .clipped(false)
        .when(.hovered) { v in v.background(.popover) }
      HStack { Text("Default") }.background(.primary).corner(.lg)
      HStack { Text("Clipped") }.corner(.sm).clipped()
    }
  }
}
"#,
    );
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Destinations:")).unwrap().text;
    assert!(view.contains(".bloomGlyphBadge("), "{view}");
    // Both fills (normal and hover) and the focus ring take the same outline.
    assert_eq!(view.matches(", corners: [BloomCornerLayer(.full)])").count(), 3, "{view}");
    assert!(view.contains(".bloomUnclippedCorners([BloomCornerLayer(.full)])"), "{view}");
    assert!(view.contains(".bloomPressCorners([BloomCornerLayer(.full)])"), "{view}");
    assert!(view.contains(".bloomRing(.primary, .thick, corners: [BloomCornerLayer(.full)])"), "{view}");
    assert!(view.contains(".bloomBackground(.popover, corners: [BloomCornerLayer(.full)])"), "{view}");
    assert!(!view.contains(".bloomCorner(.full)"), "{view}");
    assert!(view.contains(".bloomCorner(.lg)"), "{view}");
    assert!(view.contains(".bloomCorner(.sm)"), "{view}");
    assert!(view.contains(".bloomClipped()"), "{view}");
}

#[test]
fn swiftui_puts_the_corner_and_the_states_on_the_press() {
    let root = package("swift", ROWS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Rows:")).unwrap().text;
    // Each right after its press, where `BloomPressTarget` takes it, whatever the order written.
    let first = view.find(".bloomOnPress").expect("a press");
    let mut lines = view[first..].lines().map(str::trim);
    lines.next();
    assert_eq!(lines.next(), Some(".bloomInteractionStates(true)"), "{view}");
    let corners = view[first..].find(".bloomPressCorners([BloomCornerLayer(.lg)])").expect(view);
    assert!(!view[first..first + corners].contains(".bloomCorner("), "{view}");
    let second = first + 1 + view[first + 1..].find(".bloomOnPress").expect("a second press");
    let after = &view[second..];
    let mut lines = after.lines().map(str::trim);
    lines.next();
    assert_eq!(lines.next(), Some(".bloomInteractionStates(false)"), "{view}");
    assert_eq!(lines.next(), Some(".bloomPressCorners([BloomCornerLayer(.sm)])"), "{view}");
}

const TABS: &str = "public struct Tabs: View {\n  let open: () -> Unit\n\n  var body: some View {\n    HStack {\n      HStack { Text(\"Following\") }\n        .role(.tab)\n        .onPress { open() }\n    }\n  }\n}\n";

#[test]
fn a_tab_takes_no_layer_on_either_backend() {
    let root = package("tabs-kotlin", TABS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(", states = false)"), "{text}");
    let root = package("tabs-swift", TABS);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Tabs:")).unwrap().text;
    let press = view.find(".bloomOnPress").expect(view);
    let mut lines = view[press..].lines().map(str::trim);
    lines.next();
    assert_eq!(lines.next(), Some(".bloomInteractionStates(false)"), "{view}");
}

const MARK: &str = "public struct Mark: View {\n  let open: () -> Unit\n\n  var body: some View {\n    HStack { Text(\"Mention\") }\n      .corner(.full)\n      .onPress { open() }\n  }\n}\n";

/// A view with only `.onPress` (the sidebar's mark, a profile's counts, a story's ring) takes no layer on either backend: the compiler
/// writes no states and each runtime's press draws none unless asked, as React Native's `Pressable` drew nothing of its own.
#[test]
fn a_view_with_only_a_press_takes_no_layer() {
    let root = package("mark-kotlin", MARK);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("bloomOnPress("), "{text}");
    assert!(!text.contains("states = true"), "{text}");
    let root = package("mark-swift", MARK);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Mark:")).unwrap().text;
    assert!(view.contains(".bloomOnPress"), "{view}");
    assert!(!view.contains(".bloomInteractionStates(true)"), "{view}");
    // The runtimes' own default is no layer.
    let runtime = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime");
    let kotlin =
        std::fs::read_to_string(runtime.join("android/so/oxy/bloom/ui/Modifiers.kt")).expect("Modifiers.kt");
    assert!(
        kotlin.contains("  states: Boolean = false,\n  stateShape: Shape"),
        "bloomOnPress draws a layer by default"
    );
    let swift = std::fs::read_to_string(runtime.join("ios/Sources/BloomUI/Modifiers.swift"))
        .expect("Modifiers.swift");
    assert!(swift.contains("  var states = false\n"), "BloomPressTarget draws a layer by default");
}

const MEDIA: &str = "public struct Shelf: View {\n  let open: () -> Unit\n\n  var body: some View {\n    VStack { Text(\"A video\") }\n      .corner(.lg)\n      .mediaCardHover()\n      .onPress { open() }\n  }\n}\n";

/// A media card's hover (`.mediaCardHover()`) is a mouse's on the web: both native backends compile it and draw nothing of it.
#[test]
fn a_media_card_hover_compiles_and_draws_nothing_natively() {
    let root = package("media-kotlin", MEDIA);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("ediaCardHover"), "{text}");
    assert!(!text.contains("states = true"), "{text}");
    let root = package("media-swift", MEDIA);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|file| file.text.contains("struct Shelf:")).unwrap().text;
    if view.contains("ediaCardHover") {
        let swift = std::fs::read_to_string(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../../runtime/ios/Sources/BloomUI/Modifiers.swift"),
        )
        .expect("Modifiers.swift");
        assert!(swift.contains("func bloomMediaCardHover("), "{view}");
    }
}

#[test]
fn swiftui_labels_the_combined_press_once() {
    let root = package(
        "swift-row-label",
        r#"
public struct Places: View {
  let open: () -> Unit
  var body: some View {
    HStack {
      Text("Presidio")
      Text("Tunnel Tops")
    }
      .label("Open Presidio")
      .interactionStates(true)
      .onPress { open() }
      .onLongPress { open() }
  }
}
"#,
    );
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let view = &files.iter().find(|f| f.text.contains("struct Places:")).unwrap().text;
    let label = ".bloomLabel(\"Open Presidio\")";
    assert_eq!(view.matches(label).count(), 1, "{view}");
    assert!(view.find(".bloomOnPress").unwrap() < view.find(".bloomInteractionStates").unwrap(), "{view}");
    assert!(view.find(".bloomOnLongPress").unwrap() < view.find(label).unwrap(), "{view}");
}
