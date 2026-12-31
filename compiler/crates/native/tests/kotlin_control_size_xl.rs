//! The Button scale's `xl` (56) on the Kotlin backend: the token is a case of the runtime's `ButtonSize` (ADR 0015: compact, regular, large, then
//! the older rungs), a button at it is 56 high, and a glass circle button's radius follows the box it is given (a capsule, not half of the rung's
//! height), so a frame on it stays a circle. A menu's trigger is that same button (`tests/circle-buttons`, `circle-buttons-device.mjs`).

mod scratch;

fn runtime(file: &str) -> String {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn xl_is_a_rung_of_the_runtimes_scale_and_a_button_draws_it() {
    assert!(
        runtime("Tokens.kt")
            .contains("enum class ButtonSize { compact, regular, large, xs, sm, md, lg, xl }")
    );
    let views = runtime("Views.kt");
    assert!(views.contains("ButtonSize.xl -> 56.dp to 20.dp"), "the button's 56");
    assert!(views.contains("ButtonSize.large, ButtonSize.xl -> 24.dp"), "the icon button's glyph");
}

#[test]
fn a_glass_circle_is_a_capsule_of_its_box() {
    let views = runtime("Views.kt");
    assert!(views.contains("else -> RoundedCornerShape(50)"), "the button's outline follows its box");
    assert!(
        views.contains("val glass = glassTint?.let { GlassValue.regular.tint(it) } ?: GlassValue.regular")
            && views.contains(".bloomGlass(glass.copy(opaqueTint = solid).interactive(), corner)"),
        "the glass takes the capsule corner, not h / 2"
    );
    assert!(
        views.contains("h * (ROUNDED_PERCENT / 100f) else Dp.Infinity"),
        "a capsule's corner unless the shape is rounded or a squircle"
    );
    assert!(!views.contains("bloomGlass(GlassValue.regular.interactive(), h / 2)"));
}

#[test]
fn the_programs_xl_buttons_and_menu_triggers_name_the_rung() {
    let root = scratch::fixture("circle-buttons");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.matches("size = ButtonSize.xl").count() >= 3, "{text}");
    assert!(text.contains("shape = ButtonShape.circle"), "{text}");
}

/// The glyph in an icon-only button: the rung's (`iconButtonGlyph`: 14, 16, 20, 20, 24 at xl, the DOM's table too), or the icon's own when it names one (`Icon(.phone)
/// .size(.xl)` is 28 whatever the button's size is): the button's size in scope is the icon's default, no longer its override.
#[test]
fn an_icon_that_names_its_size_keeps_it_in_a_button() {
    let views = runtime("Views.kt");
    assert!(
        views.contains("fun Icon(icon: IconData, size: IconSize? = null"),
        "the icon's own size is optional"
    );
    assert!(
        views.contains("val side = size?.dp ?: LocalIconSize.current ?: IconSize.sm.dp"),
        "its own, else the control's, else sm"
    );
    assert!(views.contains("ButtonSize.large, ButtonSize.xl -> 24.dp"), "the xl glyph");
    let root = scratch::fixture("circle-buttons");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("Icon(Icons.phone, size = IconSize.xl)"), "{text}");
    assert!(text.contains("Icon(Icons.phone, size = IconSize.sm)"), "{text}");
}

/// A button that holds a view of the program that is one icon (or one such view) is an icon-only button, as when it holds the `Icon`: the rung's glyph (24 at xl), not
/// the text one. `.iconOnly()` says it for any other content, and is passed once.
#[test]
fn a_button_over_a_view_that_is_one_icon_is_icon_only() {
    let root = scratch::fixture("circle-buttons");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    for call in ["Button(", "iconOnly = true"] {
        assert!(text.contains(call), "{text}");
    }
    for label in ["xl56", "viaView", "viaViews", "explicit"] {
        let at = text.find(&format!("label = \"{label}\"")).unwrap_or_else(|| panic!("{label} in {text}"));
        let start = text[..at].rfind("Button(").unwrap();
        // The call's own arguments end at its line's end: `iconOnly` follows the modifiers' (`label` among them).
        let end = at + text[at..].find('\n').unwrap();
        let button = &text[start..end];
        assert_eq!(button.matches("iconOnly = true").count(), 1, "{label}: {button}");
    }
}
