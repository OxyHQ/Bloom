//! The control scale's `xl` (56) on the Kotlin backend: the token is a case of the runtime's `ControlSize`, a button at it is 56 high, and a glass
//! circle button's radius follows the box it is given (a capsule, not half of the rung's height), so a frame on it stays a circle. A menu's trigger
//! is that same button (`tests/circle-buttons`, `circle-buttons-device.mjs`).

fn runtime(file: &str) -> String {
    let path =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui").join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn xl_is_a_rung_of_the_runtimes_scale_and_a_button_draws_it() {
    assert!(runtime("Tokens.kt").contains("enum class ControlSize { xs, sm, md, lg, xl }"));
    let views = runtime("Views.kt");
    assert!(views.contains("ControlSize.xl -> 56.dp to 20.dp"), "the button's 56");
    assert!(views.contains("ControlSize.xl -> 24.dp"), "the icon button's glyph");
}

#[test]
fn a_glass_circle_is_a_capsule_of_its_box() {
    let views = runtime("Views.kt");
    assert!(views.contains("val outline = RoundedCornerShape(50)"), "the button's outline follows its box");
    assert!(
        views.contains("ButtonStyle.glass -> Modifier.bloomGlass(GlassValue.regular.interactive())"),
        "the glass takes the capsule corner, not h / 2"
    );
    assert!(!views.contains("bloomGlass(GlassValue.regular.interactive(), h / 2)"));
}

#[test]
fn the_programs_xl_buttons_and_menu_triggers_name_the_rung() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/circle-buttons");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.matches("size = ControlSize.xl").count() >= 3, "{text}");
    assert!(text.contains("shape = ButtonShape.circle"), "{text}");
}
