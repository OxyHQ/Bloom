//! The D-pad's focus on the Kotlin backend (`docs/tv.mdx` §2): `.focusable()`, `.focusSection()`, `.defaultFocus()` and the remote's keys
//! are the runtime's modifiers (`Focus.kt`), `.onMoveCommand`'s closure is given its direction, and every view the D-pad can focus (a
//! press, a focusable) wears the focus look as its outermost modifier, in its own corner.

fn kotlin_of(source: &str) -> (String, Vec<String>) {
    let root =
        std::env::temp_dir().join(format!("bloom-native-focus-{}-{}", std::process::id(), source.len()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rows.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.as_str()).collect(), problems.iter().map(|p| p.message.clone()).collect())
}

#[test]
fn focus_modifiers_are_the_runtimes() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  @State private var seen = \"\"\n  @State private var playing = false\n  var body: some View {\n    VStack {\n      HStack {\n        Text(\"a\").focusable().defaultFocus()\n        Text(\"b\").focusable(false)\n      }\n      .focusSection()\n      Text(seen)\n        .focusable()\n        .onMoveCommand { direction in\n          if direction == .left { seen = \"left\" }\n        }\n        .onPlayPauseCommand { playing = !playing }\n        .onExitCommand { seen = \"\" }\n    }\n    .onFocusChange { focused in seen = focused ? \"in\" : \"out\" }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    for call in [
        ".bloomFocusSection()",
        ".bloomDefaultFocus()",
        ".bloomFocusable(false)",
        ".bloomOnMoveCommand(",
        ".bloomOnPlayPauseCommand(",
        ".bloomOnExitCommand(",
        ".bloomOnFocusChange(",
    ] {
        assert!(kotlin.contains(call), "{call} in {kotlin}");
    }
    // The direction is the runtime's `MoveCommandDirection` (`Focus.kt`), as the closure is given it.
    assert!(kotlin.contains("direction == MoveCommandDirection.left"), "{kotlin}");
    // Each focusable view wears the look; the one that is not focusable wears none.
    assert_eq!(kotlin.matches(".bloomFocusLook(").count(), 2, "{kotlin}");
}

#[test]
fn a_press_wears_the_focus_look_outside_its_corner() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  @State private var n = 0\n  var body: some View {\n    VStack {\n      Text(\"card\").padding(.md).corner(.lg).onPress { n += 1 }\n      Text(\"plain\").corner(.lg)\n      Text(\"again\").onPress { n += 1 }.focusable(false)\n      Text(\"once\").onPress { n += 1 }.focusable()\n      Text(\"own\").onPress { n += 1 }.when(.focused) { v in v.ring(.primary, .thick) }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    // The card and the press that is a stop once; not the press `.focusable(false)` takes out of the order, nor the one with a
    // focused look of its own.
    assert_eq!(kotlin.matches(".bloomFocusLook(").count(), 2, "{kotlin}");
    assert_eq!(kotlin.matches(".bloomFocusable(").count(), 1, "{kotlin}");
    assert!(kotlin.contains(".bloomFocusable(false)"), "{kotlin}");
    // Compose's chain runs from the outside in: the look comes before the card's press and its clip.
    let look = kotlin.find(".bloomFocusLook(corner = Corner.lg)").expect("the look in the card's corner");
    let corner = kotlin.find(".bloomCorner(Corner.lg)").expect("the clip");
    let press = kotlin.find(".bloomOnPress(").expect("the press");
    assert!(look < press && press < corner, "{kotlin}");
}

/// A screen of a stack in front always has the focus (`screenFocus`, `Focus.kt`): coming back, the view it left; pushed, its
/// `.defaultFocus()` or, without one, its first view, as soon as a focusable view joins it, so a page with the rail hidden (a player, a
/// channel) is never left with nothing the D-pad can move.
#[test]
fn a_screen_in_front_always_takes_the_focus() {
    let focus = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Focus.kt"),
    )
    .expect("Focus.kt");
    let screen = &focus[focus.find("internal fun Modifier.screenFocus").expect("screenFocus")..];
    assert!(screen.contains("LaunchedEffect(inFront, keys)"), "{screen}");
    // No timer: with nothing focusable yet, the screen waits for a focusable view to join it (`FocusLookNode`, a Button), then enters.
    assert!(screen.contains("snapshotFlow { state.joined }.first { it != joined }"), "{screen}");
    assert!(!screen.contains("delay("), "{screen}");
    assert!(focus.contains("currentValueOf(LocalScreenFocus)?.join()"), "{focus}");
    assert!(screen.contains("runCatching { requester.requestFocus() }"), "{screen}");
    // The TV host lets that request in before the first key, as it lets a starting `.defaultFocus()` in.
    assert!(screen.contains("BloomFocusStart.taking = true"), "{screen}");
}
