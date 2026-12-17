//! `.when(.hovered)` and `.when(.focused)` on the Kotlin backend: the variant's modifiers while the
//! pointer is over the view or a key's focus is on it (`bloomViewStates`), `.when(.dark)`, and `.ring`.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-interaction-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Variants");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Variants\",\n  platforms: [.android(26)],\n  targets: [.module(\"Variants\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Variants.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, body: &str) -> String {
    let source = format!(
        "public struct Probe: View {{\n  let selected: Bool\n  let row: View\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let root = package(tag, &source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

/// SidebarItem's row (a row of content, not a lone glyph or label: that would be a Button made by hand): the chain is drawn in `bloomViewStates`, outside its press, and each variant holds while its state does,
/// in its place in the chain; a variant's background in the view's own's.
#[test]
fn a_state_variant_holds_while_the_view_is_in_it() {
    let text = emit(
        "row",
        "ZStack { Text(\"a\"); Text(\"b\") }\n.background(.transparent)\n.corner(.full)\n.when(.hovered) { v in v.background(.popover) }\n.when(.focused) { v in v.ring(.primary, .thick) }\n.onPress { }",
    );
    assert!(
        text.contains("modifier.bloomViewStates(hovered = true, focused = true) { bloomViewState -> Modifier.bloomOnPress("),
        "{text}"
    );
    // The hover's background is drawn over the view's own (the DOM's one background), inside its corner.
    assert!(
        text.contains(".bloomCorner(Corner.full).bloomBackground(Colors.transparent).then(if (bloomViewState.hovered) Modifier.bloomBackground(Colors.popover) else Modifier)"),
        "{text}"
    );
    assert!(text.contains(".then(if (bloomViewState.focused) Modifier.bloomRing("), "{text}");
}

/// A sidebar row lets its badge hang past the pill. Its fill, focus ring and press still use the pill.
#[test]
fn an_unclipped_row_keeps_its_paint_and_interaction_shape() {
    let text = emit(
        "unclipped",
        r#"HStack { Icon(.notification3).glyphBadge(TabBadge.count(7)); Text("Activity") }
          .background(.transparent)
          .corner(.full)
          .clipped(false)
          .when(.hovered) { v in v.background(.popover) }
          .when(.focused) { v in v.ring(.primary, .thick) }
          .onPress { }"#,
    );
    assert!(!text.contains(".bloomCorner("), "{text}");
    assert!(text.contains(".bloomBackground(Colors.transparent, corner = Corner.full)"), "{text}");
    assert!(text.contains(".bloomBackground(Colors.popover, corner = Corner.full)"), "{text}");
    assert!(text.contains("stateShape = cornerShape(Corner.full)"), "{text}");
    assert!(text.contains(".bloomRing(Colors.primary, BorderWidth.thick, corner = Corner.full)"), "{text}");

    let after = emit("unclipped-after", "Text(\"a\").corner(.lg).background(.primary).clipped(false)");
    assert!(after.contains(".bloomBackground(Colors.primary, corner = Corner.lg)"), "{after}");
    assert!(!after.contains(".bloomCorner("), "{after}");
}

/// A view held as a value (`row.when(.hovered) { … }`) follows its state the same way.
#[test]
fn a_view_value_follows_its_state() {
    let text = emit("value", "row.when(.focused) { v in v.opacity(.half) }");
    assert!(
        text.contains(
            "bloomViewStates(focused = true) { bloomViewState -> Modifier.then(if (bloomViewState.focused)"
        ),
        "{text}"
    );
}

/// A chain with no state variant is drawn as it was.
#[test]
fn a_chain_without_states_is_unchanged() {
    let text = emit("plain", "Text(\"a\").when(selected) { v in v.opacity(.half) }");
    assert!(!text.contains("bloomViewStates"), "{text}");
}

/// `.ring(color, width)`: the ring's colour and width, in the view's corner.
#[test]
fn a_ring_follows_the_corner() {
    let text = emit("ring", "Text(\"a\").ring(.primary, .thick).corner(.md)");
    assert!(text.contains(".bloomRing(Colors.primary, "), "{text}");
    assert!(text.contains("corner = Corner.md)"), "{text}");
}

/// MentionMark: `.when(.dark)` holds while the view is drawn in the dark scheme.
#[test]
fn a_scheme_variant_reads_the_scheme() {
    let text = emit("dark", "Text(\"a\").when(.dark) { v in v.hidden() }");
    assert!(text.contains(".bloomHidden(if (LocalDark.current) true else (false))"), "{text}");
}
