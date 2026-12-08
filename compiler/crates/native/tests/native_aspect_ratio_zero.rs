//! `.aspectRatio(r)` with a ratio of 0, a negative one or NaN sets no ratio on Kotlin, as React
//! Native ignores it. Compose's `Modifier.aspectRatio` throws `IllegalArgumentException` unless the
//! ratio is above 0, and an `Int` ratio read from data (an image whose size is unknown) can be 0.

use std::path::Path;

fn bloom_aspect_ratio() -> String {
    let text = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Modifiers.kt"),
    )
    .unwrap();
    let start = text.find("fun Modifier.bloomAspectRatio(").expect("no bloomAspectRatio");
    let rest = &text[start..];
    let end = rest.find("\n\n").unwrap_or(rest.len());
    rest[..end].to_string()
}

#[test]
fn a_ratio_not_above_zero_or_not_finite_sets_none() {
    let f = bloom_aspect_ratio();
    assert!(f.contains("ratio > 0.0"), "{f}");
    assert!(f.contains("ratio.isFinite()"), "{f}");
    assert!(f.contains("else this"), "{f}");
}
