//! A view handle's runtime holder on Kotlin: `BloomRef<H>` and `BindHandle` (Bloom's `ViewRef`,
//! core's view handles). The compiler emits `remember { BloomRef<FieldHandle>() }` for
//! `ViewRef<Field>()`, `ref.current?.f()` for `ref?.f()`, and a `ref: BloomRef<FieldHandle>?`
//! parameter that the view fills with `BindHandle(ref, handle)`.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file),
    )
    .unwrap()
}

#[test]
fn a_ref_is_a_stable_holder_whose_current_recomposes_nothing() {
    let kt = runtime("BloomRef.kt");
    let class = kt.find("@Stable\nclass BloomRef<H : Any> {").expect("BloomRef is a @Stable class");
    let body = &kt[class..kt[class..].find("\n}").unwrap() + class];
    // React's ref.current: a plain field, never snapshot state.
    assert!(body.contains("var current: H? = null"), "{body}");
    assert!(!body.contains("mutableStateOf"), "setting a ref must not recompose:\n{body}");
}

#[test]
fn a_view_binds_its_handle_while_composed_and_clears_only_its_own() {
    let kt = runtime("BloomRef.kt");
    assert!(kt.contains("fun <H : Any> BindHandle(ref: BloomRef<H>?, handle: H) {"));
    assert!(kt.contains("DisposableEffect(ref, handle) {"));
    assert!(kt.contains("ref?.current = handle"));
    // A ref moved to another view keeps that view's handle.
    assert!(kt.contains("if (ref != null && ref.current === handle) ref.current = null"));
}

#[test]
fn an_app_carries_the_ref_runtime() {
    let android =
        std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("src/android.rs")).unwrap();
    assert!(android.contains(
        r#"("so/oxy/bloom/ui/BloomRef.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/BloomRef.kt")),"#
    ));
}
