//! EmptyState's type on Kotlin is React Native's: each style's title and description are the
//! steps `src/empty-state/constants.ts` names (`EMPTY_STATE_GEOMETRY`), at the sizes, line heights
//! and weights `src/typography/scale.ts` gives them. Parity measured the title ~19% too large on
//! a bench (12-03); this pins the runtime's choice and the ramp under it, so a drift in either
//! fails here instead of on a device.

use std::path::Path;

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// `'headline-semibold'` -> `headlineSemibold`, the Kotlin `Font` member.
fn member(step: &str) -> String {
    let mut out = String::new();
    let mut upper = false;
    for c in step.chars() {
        if c == '-' {
            upper = true;
        } else if upper {
            out.extend(c.to_uppercase());
            upper = false;
        } else {
            out.push(c);
        }
    }
    out
}

/// The `title` and `description` steps of one style's block in `EMPTY_STATE_GEOMETRY`.
fn rn_steps(constants: &str, style: &str) -> (String, String) {
    let block = constants
        .split("EMPTY_STATE_GEOMETRY")
        .nth(1)
        .and_then(|s| s.split(&format!("{style}: {{")).nth(1))
        .and_then(|s| s.split('}').next())
        .unwrap_or_else(|| panic!("no `{style}` block in EMPTY_STATE_GEOMETRY"));
    let field = |name: &str| {
        block
            .lines()
            .find_map(|l| l.trim().strip_prefix(&format!("{name}: '")))
            .and_then(|v| v.split('\'').next())
            .unwrap_or_else(|| panic!("no `{name}` in `{style}`"))
            .to_string()
    };
    (field("title"), field("description"))
}

/// The two `Font.<step>` arguments of a Kotlin `EmptyStateGeometry(...)` value.
fn kotlin_steps(runtime: &str, value: &str) -> (String, String) {
    let args = runtime
        .split(&format!("private val {value} = EmptyStateGeometry("))
        .nth(1)
        .and_then(|s| s.split(')').next())
        .unwrap_or_else(|| panic!("no `{value}` in EmptyState.kt"));
    let fonts: Vec<String> =
        args.split(',').filter_map(|a| a.trim().strip_prefix("Font.").map(str::to_string)).collect();
    assert_eq!(fonts.len(), 2, "`{value}` takes a title and a description font: {args}");
    (fonts[0].clone(), fonts[1].clone())
}

/// `(size, line, weight)` of a step in `TYPE_SCALE`.
fn rn_ramp(scale: &str, step: &str) -> (u32, u32, u32) {
    let line = scale
        .lines()
        .find(|l| l.trim().starts_with(&format!("'{step}': {{")))
        .unwrap_or_else(|| panic!("no `{step}` in TYPE_SCALE"));
    let num = |key: &str| -> u32 {
        let rest = line.split(&format!("{key}: ")).nth(1).unwrap_or_else(|| panic!("no {key} in {line}"));
        rest.trim_start_matches('\'')
            .chars()
            .take_while(char::is_ascii_digit)
            .collect::<String>()
            .parse()
            .unwrap()
    };
    (num("fontSize"), num("lineHeight"), num("fontWeight"))
}

/// `(size, line, weight)` of a `Font` member's `ramp(...)`.
fn kotlin_ramp(theme: &str, member: &str) -> (u32, u32, u32) {
    let args = theme
        .split(&format!("val {member} = ramp("))
        .nth(1)
        .and_then(|s| s.split(')').next())
        .unwrap_or_else(|| panic!("no `Font.{member}` ramp"));
    let n: Vec<&str> = args.split(',').map(str::trim).collect();
    (n[0].parse().unwrap(), n[1].parse().unwrap(), n[3].parse().unwrap())
}

#[test]
fn empty_state_type_is_react_natives() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let bloom = manifest.join("../../../..");
    let ui = manifest.join("runtime/android/so/oxy/bloom/ui");
    let constants = read(&bloom.join("src/empty-state/constants.ts"));
    let scale = read(&bloom.join("src/typography/scale.ts"));
    let runtime = read(&ui.join("EmptyState.kt"));
    let theme = read(&ui.join("BloomTheme.generated.kt"));
    for (style, value) in [("comfortable", "COMFORTABLE"), ("compact", "COMPACT")] {
        let (rn_title, rn_description) = rn_steps(&constants, style);
        let (kt_title, kt_description) = kotlin_steps(&runtime, value);
        for (part, rn, kt) in
            [("title", &rn_title, &kt_title), ("description", &rn_description, &kt_description)]
        {
            assert_eq!(kt, &member(rn), "the `{style}` {part} is React Native's `{rn}`");
            assert_eq!(
                kotlin_ramp(&theme, kt),
                rn_ramp(&scale, rn),
                "`Font.{kt}` is `{rn}`'s size, line and weight"
            );
        }
    }
}
