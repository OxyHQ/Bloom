//! A menu grows out of its trigger on Android (ADR 0015, the owner's call on the profile's more button): the morph starts from the
//! trigger's rectangle and the menu's corner sits on the trigger's matching corner. Down from the trigger's top, up from its bottom
//! only when it does not fit below; horizontally `glassMenuLeft` (its numbers: `tests/jvm/GlassMenuPlacementConformance.kt`, run by
//! `scripts/glass-menu-placement-conformance.sh`).

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn a_menu_sits_on_its_triggers_corner() {
    let session = read("../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassMenuSession.kt");
    // Vertically: a menu that opens down starts at the trigger's top, one that opens up ends at its bottom (no clearance asked).
    assert!(session.contains("else source.bottom"), "a menu that opens above ends at the trigger's bottom");
    assert!(session.contains("else source.top"), "a menu that opens below starts at the trigger's top");
    // Horizontally: the trigger's matching edge, the trigger's own edge allowed by the clamp.
    assert!(session.contains("glassMenuLeft("), "the session places the menu with glassMenuLeft");
    assert!(
        !session.contains(".coerceIn(margin, max(windowWidth - width - margin, margin))"),
        "no clamp that moves the corner off a trigger near the edge"
    );
    // The morph starts from the trigger.
    assert!(session.contains("val fromRect = if (anchor.followsPress) throughRect else source"));
    let placement = read("../../../runtime/android/so/oxy/bloom/glassmenu/overlay/GlassMenuPlacement.kt");
    assert!(placement.contains("fromRight -> triggerRight - width"));
    assert!(placement.contains("else -> triggerLeft"));
    assert!(placement.contains("min(margin, max(0f, triggerLeft))"));
}
