//! Bloom has one backdrop on Android, as on the DOM (`backdrop.ts`): every overlay in a window of its own (a sheet, a dialog's
//! card) and a navigation sheet draws `bloomBackdrop` (`Material.kt`: the scrim, spec.glass.scrim, over the window's blur), and no overlay
//! paints a scrim of its own. A full-screen video has its own black stage. The screensaver is an opaque page.
//! Gallery uses the same backdrop when the platform can blur.

use std::path::Path;

fn runtime() -> Vec<(String, String)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let mut files: Vec<(String, String)> = std::fs::read_dir(&dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "kt"))
        .map(|p| {
            (p.file_name().unwrap().to_string_lossy().into_owned(), std::fs::read_to_string(&p).unwrap())
        })
        .collect();
    files.sort();
    files
}

#[test]
fn every_overlay_window_draws_the_one_backdrop() {
    for (name, text) in runtime() {
        let opens_a_window = text.lines().any(|l| l.trim_start().starts_with("Dialog("));
        if !opens_a_window || ["VideoControls.kt", "Screensaver.kt"].contains(&name.as_str()) {
            continue;
        }
        assert!(
            text.contains(".bloomBackdrop"),
            "{name} opens an overlay window without Bloom's backdrop (`bloomBackdrop`)"
        );
    }
}

#[test]
fn no_overlay_paints_a_scrim_of_its_own() {
    for (name, text) in runtime() {
        if name == "Material.kt" {
            continue;
        }
        for (at, line) in text.lines().enumerate() {
            let own_dim = line.contains(".background(Color.Black.copy(alpha =")
                && (line.contains("0.4f") || line.contains("0.7f") || line.contains("0.92f"));
            assert!(!own_dim, "{name}:{}: a scrim of its own: {line}", at + 1);
            assert!(
                !line.contains("0x9E191919"),
                "{name}:{}: the backdrop's wash outside Material.kt: {line}",
                at + 1
            );
        }
    }
    let navigation = runtime().into_iter().find(|(n, _)| n == "Navigation.kt").unwrap().1;
    assert!(navigation.contains(".bloomBackdrop {"), "a navigation sheet's backdrop is Bloom's");
}

/// Changing only the platform blur radius can leave the text sharp until the
/// next window traversal. An accessibility dump caused that redraw on a Pixel
/// 8a. The source window must participate in each frame and release on exit.
#[test]
fn overlay_blur_tracks_the_presenting_scene() {
    for (name, text) in runtime() {
        if name == "Material.kt" {
            assert!(text.contains("val root = presenter.rootView"));
            assert!(text.contains("root.setRenderEffect("));
            assert!(text.contains("PresenterBlur.update(root, window, 0)"));
            assert!(!text.contains(".blurBehindRadius ="));
        } else if text.contains("BloomWindowBlur(") {
            assert!(text.contains("BloomWindowBlur(window, presenter"), "{name} must blur its presenter");
            let (host, _) = text.split_once("Dialog(").expect("an overlay dialog");
            assert!(
                host.contains("val presenter = LocalView.current"),
                "capture {name}'s presenter before the dialog"
            );
        }
    }
}

/// Every window Bloom presents (a Compose `Dialog`, the keyboard overlay's `ComponentDialog`) is edge to edge through
/// `PresentationWindow.kt`, and nothing else sets a window's bars, its cutout or `decorFitsSystemWindows`. A dialog window is
/// floating: made edge to edge by hand without `FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS`, the media viewer covered the display but the
/// system painted both bars solid black over its backdrop (Mention, Pixel 8 Pro).
#[test]
fn every_presentation_window_is_edge_to_edge_through_one_implementation() {
    for (name, text) in runtime() {
        if name == "PresentationWindow.kt" {
            continue;
        }
        let windows = text
            .lines()
            .filter(|l| {
                let l = l.trim_start();
                l.starts_with("Dialog(") || l.contains("= ComponentDialog(")
            })
            .count();
        let edge_to_edge = text.matches("presentationWindow(lightBars").count()
            + text.matches("PresentationWindow.edgeToEdge(").count();
        assert_eq!(
            windows, edge_to_edge,
            "{name} opens {windows} window(s) but makes {edge_to_edge} edge to edge (`presentationWindow`, PresentationWindow.kt)"
        );
        for (at, line) in text.lines().enumerate() {
            for own in [
                "setDecorFitsSystemWindows(",
                "statusBarColor",
                "navigationBarColor",
                "layoutInDisplayCutoutMode",
                "FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS",
                "FLAG_LAYOUT_NO_LIMITS",
            ] {
                assert!(
                    !line.contains(own),
                    "{name}:{}: a window's bars set outside PresentationWindow.kt ({own}): {line}",
                    at + 1
                );
            }
        }
    }
    let shared = runtime().into_iter().find(|(n, _)| n == "PresentationWindow.kt").unwrap().1;
    for needed in [
        "FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS",
        "FLAG_LAYOUT_IN_SCREEN",
        "LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS",
        "setFitInsetsTypes(0)",
        "setDecorFitsSystemWindows(window, false)",
        "statusBarColor = Color.TRANSPARENT",
        "navigationBarColor = Color.TRANSPARENT",
        "isAppearanceLightStatusBars = lightBars",
        "isAppearanceLightNavigationBars = lightBars",
    ] {
        assert!(shared.contains(needed), "PresentationWindow.kt no longer sets {needed}");
    }
}

/// On a TV every window Bloom presents hides the system bars as the app's own window does (`BloomTvHost`, `docs/tv.mdx` §3): the bars
/// follow the window that holds the focus, so a sheet that hid none showed Android's status bar over the app (a film's About sheet). One
/// rule, `PresentationWindow.kt`'s, reading `LocalTv`: a dialog's (`presentationWindow`), a window added by hand
/// (`PresentationWindow.edgeToEdge(…, tv = …)`) and a popup that takes the focus (`presentationPopup`); no presenter hides them itself.
#[test]
fn every_window_presented_on_a_tv_hides_the_system_bars_through_one_rule() {
    let files = runtime();
    let shared = &files.iter().find(|(n, _)| n == "PresentationWindow.kt").unwrap().1;
    for needed in [
        "fun edgeToEdge(window: Window, view: View, lightBars: Boolean, tv: Boolean) {",
        "      if (tv) hideBars(this)",
        "controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE",
        "controller.hide(WindowInsetsCompat.Type.systemBars())",
        // A dialog's window: the TV read where it is presented, again whenever it changes.
        "  val tv = LocalTv.current\n  DisposableEffect(window, lightBars, tv) {\n    if (window != null) PresentationWindow.edgeToEdge(window, view, lightBars, tv)",
        // A popup's window (no `Window`): through its view, and its system UI flags before Android 11.
        "    if (tv) PresentationWindow.hideBars(view)",
        "hide(android.view.WindowInsets.Type.systemBars())",
        "View.SYSTEM_UI_FLAG_HIDE_NAVIGATION",
    ] {
        assert!(shared.contains(needed), "PresentationWindow.kt: {needed}");
    }
    for (name, text) in &files {
        if name == "PresentationWindow.kt" {
            continue;
        }
        // Nobody hides the bars but the one rule (the TV host, the full-screen video and the screensaver call it).
        for (at, line) in text.lines().enumerate() {
            assert!(
                !line.contains("Type.systemBars())") || line.contains("getInsets("),
                "{name}:{}: the bars hidden outside PresentationWindow.kt: {line}",
                at + 1
            );
            assert!(
                !line.contains("BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE"),
                "{name}:{}: the bars' behaviour set outside PresentationWindow.kt: {line}",
                at + 1
            );
        }
        // A window added by hand says whether it is on a TV.
        for call in text.match_indices("PresentationWindow.edgeToEdge(").map(|(at, _)| &text[at..]) {
            let line = call.lines().next().unwrap();
            assert!(line.contains("tv = tv)"), "{name}: {line}");
        }
        // Every popup that takes the focus (a menu) hides them on a TV; one that never takes it leaves them to the window under it.
        let focusable = text.matches("PopupProperties(focusable = true").count();
        assert_eq!(
            focusable,
            text.matches("presentationPopup()").count(),
            "{name} opens {focusable} focusable popup(s) without `presentationPopup()`"
        );
    }
    let tv = &files.iter().find(|(n, _)| n == "Tv.kt").unwrap().1;
    assert!(tv.contains(
        "if (window != null) PresentationWindow.hideBars(androidx.core.view.WindowCompat.getInsetsController(window, view))"
    ));
    let menu = &files.iter().find(|(n, _)| n == "AnchoredMenu.kt").unwrap().1;
    assert!(menu.contains("dismissOnClickOutside = true),\n  ) {\n    // It takes the focus: on a TV its window hides the system bars as the app's does.\n    presentationPopup()"));
}
