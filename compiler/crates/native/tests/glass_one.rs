//! One glass on Android (ADR 0014), as on the web: `Modifier.glass` (`Material.kt`) makes every glass and the flat
//! material is `flatMaterial`, no glass. The old helpers are gone with no alias: a runtime file, the generated composer,
//! the emitter or an Android test that names one fails here.

use std::path::{Path, PathBuf};

/// The names the old material had, each written as a call or a declaration would write it.
const GONE: &[&str] = &[
    "bloomGlass(",
    "bloomMaterial(",
    "bloomSheetGlass(",
    "bloomWindowLens(",
    "bloomDialogGlass(",
    "bloomLens(",
    "rememberMaterialPress(",
    "fun Modifier.bloomBlur(corner",
    ".bloomBlur()",
    ".bloomBlur(corner",
];

fn files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            if path.file_name().is_some_and(|n| n == "build" || n == "golden" || n == "golden-swift") {
                continue;
            }
            files(&path, out);
        } else if path.extension().is_some_and(|e| e == "kt" || e == "rs") {
            out.push(path);
        }
    }
}

#[test]
fn the_old_glass_names_are_gone() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut all = Vec::new();
    files(&manifest.join("../../../runtime/android"), &mut all);
    files(&manifest.join("src"), &mut all);
    files(&manifest.join("tests/android"), &mut all);
    let mut found = Vec::new();
    for file in &all {
        let text = std::fs::read_to_string(file).unwrap();
        for (number, line) in text.lines().enumerate() {
            for name in GONE {
                if line.contains(name) {
                    found.push(format!("{}:{}: `{name}`", file.display(), number + 1));
                }
            }
        }
    }
    assert!(found.is_empty(), "the old glass is back (ADR 0014: one glass, `glass`):\n{}", found.join("\n"));
}

#[test]
fn every_glass_is_the_one_glass() {
    let ui = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let material = std::fs::read_to_string(ui.join("Material.kt")).unwrap();
    assert_eq!(material.matches("fun Modifier.glass(").count(), 1, "one glass function");
    // The glass styles and the islands bend at their rim; a solid button is flat.
    let views = std::fs::read_to_string(ui.join("Views.kt")).unwrap();
    assert!(views.contains("ButtonStyle.glassProminent -> Modifier.glass(GlassValue.regular.tint(tint.color).interactive(), refraction = true)"));
    assert!(views.contains("else -> Modifier.flatMaterial(outline, bg)"));
    let chrome = std::fs::read_to_string(ui.join("Chrome.kt")).unwrap();
    assert!(
        chrome.contains("modifier.height(chromeControl).glass(GlassValue.regular, refraction = true)"),
        "the group's island bends"
    );
}

/// The lens shader is compiled on the device, where a uniform the renderer sets and the shader does not declare throws: every
/// uniform `GlassRenderer` sets on the material is declared, and every one the material declares is set.
#[test]
fn the_lens_shader_declares_what_the_renderer_sets() {
    let render =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/glassmenu/render");
    let shaders = std::fs::read_to_string(render.join("GlassShaders.kt")).unwrap();
    let renderer = std::fs::read_to_string(render.join("GlassRenderer.kt")).unwrap();
    let declared = |name: &str| {
        shaders.lines().any(|l| {
            let l = l.trim();
            l.starts_with("uniform ")
                && (l.ends_with(&format!(" {name};")) || l.contains(&format!(" {name}[")))
        })
    };
    // `material.setFloatUniform("name", …)`, the name on the call's line or the next.
    let set: Vec<&str> = renderer
        .split("material.setFloatUniform(")
        .skip(1)
        .filter_map(|rest| rest.trim_start().strip_prefix('"')?.split('"').next())
        .collect();
    assert!(set.contains(&"lensHeight") && !set.contains(&"sweep"), "{set:?}");
    for name in &set {
        assert!(declared(name), "the renderer sets `{name}`, which the material shader does not declare");
    }
    let header = shaders.split("const val GlassMaterialShader = \"\"\"").nth(1).unwrap();
    let header = header.split("\"\"\" +").next().unwrap();
    for line in header.lines().map(str::trim).filter(|l| l.starts_with("uniform float")) {
        let name = line.trim_end_matches(';').rsplit(' ').next().unwrap();
        assert!(set.contains(&name), "the material declares `{name}`, which the renderer never sets");
    }
}
