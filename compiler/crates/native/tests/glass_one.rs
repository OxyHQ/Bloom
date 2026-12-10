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
    assert!(set.contains(&"refractionHeight") && !set.contains(&"sweep"), "{set:?}");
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

// Kyant's AGSL, from AndroidLiquidGlass (https://github.com/Kyant0/AndroidLiquidGlass, commit e09a0cb,
// `backdrop/src/commonMain/kotlin/com/kyant/backdrop/internal/Shaders.kt`), Copyright 2025 Kyant, Apache License 2.0 (see
// NOTICE); each line's trailing spaces dropped.

/// Kyant's `RoundedRectSDF` (`$RoundedRectSDF` left out of the shaders: it is checked on its own).
const ROUNDED_RECT_SDF: &str = r#"
float radiusAt(float2 centeredCoord, float4 radii) {
    if (centeredCoord.x >= 0.0) {
        if (centeredCoord.y <= 0.0) return radii.y;
        else return radii.z;
    } else {
        if (centeredCoord.y <= 0.0) return radii.x;
        else return radii.w;
    }
}

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return sign(coord) * normalize(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sign(coord) * float2(gradX, 1.0 - gradX);
    }
}"#;

/// Kyant's `RoundedRectRefractionShaderString` (`$RoundedRectSDF` left out of the shaders: it is checked on its own).
const REFRACTION: &str = r#"
uniform shader content;

uniform float2 size;
uniform float2 offset;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;


float circleMap(float x) {
    return 1.0 - sqrt(1.0 - x * x);
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = (coord + offset) - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        return content.eval(coord);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord));

    float2 refractedCoord = coord + d * grad;
    return content.eval(refractedCoord);
}"#;

/// Kyant's `RoundedRectRefractionWithDispersionShaderString` (`$RoundedRectSDF` left out of the shaders: it is checked on its own).
const REFRACTION_WITH_DISPERSION: &str = r#"
uniform shader content;

uniform float2 size;
uniform float2 offset;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float chromaticAberration;


float circleMap(float x) {
    return 1.0 - sqrt(1.0 - x * x);
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = (coord + offset) - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        return content.eval(coord);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord));

    float2 refractedCoord = coord + d * grad;
    float dispersionIntensity = chromaticAberration * ((centeredCoord.x * centeredCoord.y) / (halfSize.x * halfSize.y));
    float2 dispersedCoord = d * grad * dispersionIntensity;

    half4 color = half4(0.0);

    half4 red = content.eval(refractedCoord + dispersedCoord);
    color.r += red.r / 3.5;
    color.a += red.a / 7.0;

    half4 orange = content.eval(refractedCoord + dispersedCoord * (2.0 / 3.0));
    color.r += orange.r / 3.5;
    color.g += orange.g / 7.0;
    color.a += orange.a / 7.0;

    half4 yellow = content.eval(refractedCoord + dispersedCoord * (1.0 / 3.0));
    color.r += yellow.r / 3.5;
    color.g += yellow.g / 3.5;
    color.a += yellow.a / 7.0;

    half4 green = content.eval(refractedCoord);
    color.g += green.g / 3.5;
    color.a += green.a / 7.0;

    half4 cyan = content.eval(refractedCoord - dispersedCoord * (1.0 / 3.0));
    color.g += cyan.g / 3.5;
    color.b += cyan.b / 3.0;
    color.a += cyan.a / 7.0;

    half4 blue = content.eval(refractedCoord - dispersedCoord * (2.0 / 3.0));
    color.b += blue.b / 3.0;
    color.a += blue.a / 7.0;

    half4 purple = content.eval(refractedCoord - dispersedCoord);
    color.r += purple.r / 7.0;
    color.b += purple.b / 3.0;
    color.a += purple.a / 7.0;

    return color;
}"#;

/// Kyant's `DefaultHighlightShaderString` (`$RoundedRectSDF` left out of the shaders: it is checked on its own).
const DEFAULT_HIGHLIGHT: &str = r#"
uniform float2 size;
uniform float4 cornerRadii;
layout(color) uniform half4 color;
uniform float angle;
uniform float falloff;


half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = coord - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
    float2 normal = float2(cos(angle), sin(angle));
    float d = dot(grad, normal);
    float intensity = pow(abs(d), falloff);
    return color * intensity;
}"#;

fn trimmed(text: &str) -> String {
    text.lines().map(str::trim_end).collect::<Vec<_>>().join("\n")
}

/// A function's body: what follows `signature` up to the first `}` at the start of a line.
fn body<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`")) + signature.len();
    let end = start + text[start..].find("\n}").unwrap();
    &text[start..end]
}

/// The material's lens, dispersion and highlight are Kyant's AGSL as he wrote it (ADR 0014): his rounded-rect SDF and
/// `circleMap` whole, his uniforms, and his three `main`s as functions of the one program, line for line but for the
/// read kept inside the node (`content.eval` is `glassContent`) and the lines that read Bloom's field where the glass is not
/// one rounded rectangle (`bloomFieldShape()`).
#[test]
fn the_lens_and_the_highlight_are_kyants_agsl() {
    let render =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/glassmenu/render");
    let shaders = trimmed(&std::fs::read_to_string(render.join("GlassShaders.kt")).unwrap());
    assert!(
        shaders.contains("   Copyright 2025 Kyant"),
        "Kyant's licence header stays on the file with his code"
    );
    assert!(shaders.contains(ROUNDED_RECT_SDF), "Kyant's RoundedRectSDF, verbatim");
    let circle_map = &REFRACTION[REFRACTION.find("float circleMap(").unwrap()..];
    let circle_map = &circle_map[..circle_map.find("\n}").unwrap() + 2];
    assert!(shaders.contains(circle_map), "Kyant's circleMap, verbatim");

    let header = shaders.split("const val GlassMaterialShader = \"\"\"").nth(1).unwrap();
    let header = header.split("\"\"\" +").next().unwrap();
    for kyant in [REFRACTION_WITH_DISPERSION, DEFAULT_HIGHLIGHT] {
        for line in kyant.lines().filter(|l| l.starts_with("uniform ")) {
            assert!(header.lines().any(|l| l == line), "the material declares Kyant's `{line}`");
        }
    }

    let kyant_main = "half4 main(float2 coord) {";
    for (kyant, bloom) in [
        (REFRACTION, "half4 refraction(float2 coord, float3 field) {"),
        (REFRACTION_WITH_DISPERSION, "half4 refractionWithDispersion(float2 coord, float3 field) {"),
        (DEFAULT_HIGHLIGHT, "half4 defaultHighlight(float2 coord, float3 field, half4 color) {"),
    ] {
        let theirs = body(kyant, kyant_main).replace("content.eval(", "glassContent(");
        let ours: Vec<&str> =
            body(&shaders, bloom).lines().filter(|l| !l.contains("if (bloomFieldShape())")).collect();
        assert_eq!(ours.join("\n"), theirs, "`{bloom}` is Kyant's main, line for line");
    }
    assert_eq!(
        shaders.matches("if (bloomFieldShape())").count(),
        5,
        "Bloom's field replaces sd and the normal, nothing else"
    );
    assert!(
        shaders.contains("return content.eval(clamp(coord, float2(0.5), sampleExtent - float2(0.5)));"),
        "glassContent is Kyant's read kept inside the node"
    );

    let renderer = std::fs::read_to_string(render.join("GlassRenderer.kt")).unwrap();
    for set in [
        "material.setFloatUniform(\"refractionAmount\", min(state.lensAmount, -mix(",
        "material.setFloatUniform(\"depthEffect\", 0f)",
        "material.setFloatUniform(\"falloff\", HighlightFalloff)",
        "const val HighlightWidth = .5f",
        "const val HighlightAngle = 45f",
        "const val HighlightFalloff = 1f",
        "const val HighlightPaintAlpha = .5f",
        "if (radius > 0f) .57735f * radius + .5f else 0f",
    ] {
        assert!(renderer.contains(set), "the renderer sets Kyant's value: `{set}`");
    }
}
