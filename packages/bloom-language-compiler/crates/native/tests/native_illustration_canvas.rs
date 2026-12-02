//! `IllustrationView(art, size:)` on Kotlin: the std's `illustrationCanvas` is the runtime's
//! Compose Canvas, written for a program that compiles `Bloom.Illustration`, and drawn as
//! illustration-canvas.ts draws it (xMidYMid meet, transform then clip, userSpaceOnUse gradients,
//! roles mixed toward the theme with JavaScript's rounding).

use std::path::Path;

fn canvas() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/std/IllustrationCanvas.kt"),
    )
    .unwrap()
}

#[test]
fn the_canvas_ships_with_the_illustration_module() {
    let list = std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("src/android.rs")).unwrap();
    assert!(list.contains("\"Illustration\",\n        \"so/oxy/bloom/std/IllustrationCanvas.kt\""));
    assert!(canvas().contains("@Composable\nfun illustrationCanvas(art: Illustration, size: Double) {"));
}

#[test]
fn the_art_fits_as_xmidymid_meet() {
    let c = canvas();
    assert!(c.contains("val s = minOf(w / art.width.toFloat(), h / art.height.toFloat())"));
    assert!(c.contains("translate((w - art.width.toFloat() * s) / 2f, (h - art.height.toFloat() * s) / 2f)"));
}

#[test]
fn a_group_transforms_then_clips() {
    let c = canvas();
    let t = c.find("if (t != null) transform(t.matrix())").unwrap();
    let k = c.find("if (g.clip.isNotEmpty()) clipPath(paths.clip(g.clip))").unwrap();
    assert!(t < k);
}

#[test]
fn roles_mix_with_javascripts_rounding() {
    let c = canvas();
    assert!(c.contains("jsRound(b * (1 - w) + t * w)"));
    assert!(c.contains("kotlin.math.floor(x + 0.5)"));
    assert!(c.contains("StrokeJoin.Round"));
}
