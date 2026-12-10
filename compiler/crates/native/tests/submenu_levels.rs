//! Submenus on Android (the owner's call on submenus): a submenu is a panel of its own grown out of its row over the menu (the stacked
//! layer), a row chosen in it closes every level, a press outside it goes back one level, and Back, Escape and the left arrow close
//! one level at a time (the predictive gesture already did), the menu itself only from its root.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

const OVERLAY: &str = "../../../runtime/android/so/oxy/bloom/glassmenu/overlay";

#[test]
fn a_submenu_grows_out_of_its_row_over_the_menu() {
    let session = read(&format!("{OVERLAY}/GlassMenuSession.kt"));
    assert!(
        session.contains("internal const val GLASS_SUBMENU_LAYERS = true"),
        "submenus are stacked layers"
    );
    assert!(session.contains("layer.open(rowRect, panel)"), "the layer opens from the tapped row's rect");
    let layer = read(&format!("{OVERLAY}/GlassSubmenuLayer.kt"));
    assert!(layer.contains("fun open(rowRect: RectF, panel: RectF)"));
}

#[test]
fn choosing_a_row_in_a_submenu_closes_every_level() {
    let session = read(&format!("{OVERLAY}/GlassMenuSession.kt"));
    let select = session.split("private fun selectChild(").nth(1).expect("selectChild");
    let body = &select[..select.find("\n  }\n").expect("end of selectChild")];
    assert!(
        body.contains("overlay.requestClose()"),
        "a chosen row closes the whole menu, not only its level"
    );
}

#[test]
fn back_escape_and_the_left_arrow_go_one_level_at_a_time() {
    let session = read(&format!("{OVERLAY}/GlassMenuSession.kt"));
    let back = session.split("fun backOneLevel(): Boolean {").nth(1).expect("backOneLevel");
    let body = &back[..back.find("\n  }\n").expect("end of backOneLevel")];
    assert!(body.contains("closeChild()"), "a stacked submenu goes back to its menu");
    assert!(body.contains("leaveLevel()"), "a submenu shown in place goes back to the root's rows");
    let overlay = read(&format!("{OVERLAY}/GlassMenuOverlay.kt"));
    assert!(overlay.contains("KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE ->"));
    assert!(overlay.contains("!active.backOneLevel()) requestClose()"), "the menu closes only from its root");
    assert!(overlay.contains("KeyEvent.KEYCODE_DPAD_LEFT"));
    assert!(
        overlay.contains("OnBackInvokedCallback { if (session?.backOneLevel() != true) requestClose() }"),
        "a back without the predictive gesture goes one level too"
    );
}
