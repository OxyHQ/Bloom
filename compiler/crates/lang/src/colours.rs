//! B0509: an app's view writes a colour instead of reading the theme in scope.
//!
//! The theme (the app's preset and scheme, or a screen's own colour such as a profile's) is set once, at the app's
//! root or on the screen that claims it, and every view under it reads Bloom's colour roles (`.foreground`,
//! `.surface`, `.primary`…), so a preset, a scheme or a profile's colour reaches all of it, portalled surfaces
//! included. A colour written into a view (`Color(hex: "#0095F6")`, `Color(red: 0.5, …)`, `"rgb(…)"`) follows none
//! of them: it is the same in light and dark, under every preset and on every profile.
//!
//! `bloom check` reads the package's own files with it (never a dependency's: that package's own check holds it).
//! A colour by name is allowed:
//! - an app colour token (`defineTokens({ color: { live: "#FF4458" } })`), which views read by name;
//! - an illustration's art (`IllustrationColor(hex:, role:)`, tinted by the role in scope);
//! - a shadow (`.textShadow("0 1px 3px rgb(0 0 0 / 0.8)")`, `.shadow(…)`), which is no colour role;
//! - a file whose colours are data, which says so and why on a line of its own: `// bloom:colour-data <why>` (the
//!   presets' seeds a profile colour resolves to, the palette a person picks a story's colour from).

use crate::ast::Span;
use crate::diagnostic::Diagnostic;

/// The line that marks a file's colours as data, followed by why.
pub const DATA_PRAGMA: &str = "// bloom:colour-data";

/// Calls whose arguments are colours by name, not a view's paint.
const ALLOWED_CALLS: [&str; 4] = ["defineTokens", "IllustrationColor", ".textShadow", ".shadow"];

/// The B0509 errors of an app's file, rendered against `source` as `filename`.
pub fn literal_colours(source: &str, filename: &str) -> Vec<Diagnostic> {
    let mut errors = offences(source)
        .into_iter()
        .map(|(start, end)| {
            Diagnostic::error(
                "B0509",
                Span::new(start as u32, end as u32),
                "a view writes a colour instead of reading the theme in scope",
            )
            .label("the same in light and dark, under every preset and on every profile")
            .help(
                "use a colour role (`.foreground`, `.surface`, `.primary`…); a brand colour is named once in \
                 `defineTokens({ color: { brand: \"#1877f2\" } })`; a file whose colours are data says so on a line of \
                 its own, `// bloom:colour-data <why>`",
            )
        })
        .collect::<Vec<_>>();
    crate::render_all(&mut errors, &mut [], source, filename);
    errors
}

/// The byte ranges of the colours a file's views write: each string literal that holds a colour, and each
/// `Color(red:…)` of written channels. None for a file marked as colour data.
pub fn offences(source: &str) -> Vec<(usize, usize)> {
    if source
        .lines()
        .any(|line| line.trim_start().strip_prefix(DATA_PRAGMA).is_some_and(|why| why.trim().len() >= 3))
    {
        return Vec::new();
    }
    let mut code = strip_comments(source);
    for call in ALLOWED_CALLS {
        blank_calls(&mut code, call);
    }
    let bytes = code.as_bytes();
    let mut found = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'"' {
            let start = i;
            i += 1;
            while i < bytes.len() && bytes[i] != b'"' && bytes[i] != b'\n' {
                if bytes[i] == b'\\' {
                    i += 1;
                }
                i += 1;
            }
            let end = (i + 1).min(bytes.len());
            if holds_colour(&String::from_utf8_lossy(&bytes[start..end])) {
                found.push((start, end));
            }
            i = end;
            continue;
        }
        // Bytes, not `str` slices: `i` walks every byte, and a byte inside a character is no boundary.
        if bytes[i..].starts_with(b"Color(") && (i == 0 || !is_ident(bytes[i - 1])) {
            let rest = bytes[i + "Color(".len()..].trim_ascii_start();
            if let Some(after) = rest.strip_prefix(b"red:")
                && after.trim_ascii_start().first().is_some_and(|c| c.is_ascii_digit() || *c == b'.')
            {
                found.push((i, i + "Color(".len()));
            }
        }
        i += 1;
    }
    found
}

fn is_ident(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// Whether a string literal (with its quotes) holds a colour: `#rgb` … `#rrggbbaa`, or a CSS colour function.
fn holds_colour(literal: &str) -> bool {
    let text = literal.trim_matches('"');
    let lower = text.to_ascii_lowercase();
    for function in ["rgb(", "rgba(", "hsl(", "hsla(", "hwb(", "lab(", "lch(", "oklab(", "oklch("] {
        if let Some(at) = lower.find(function)
            && (at == 0 || !is_ident(lower.as_bytes()[at - 1]))
        {
            return true;
        }
    }
    let bytes = text.as_bytes();
    for (at, _) in text.match_indices('#') {
        let digits = bytes[at + 1..].iter().take_while(|b| b.is_ascii_hexdigit()).count();
        let next = bytes.get(at + 1 + digits).copied();
        if (3..=8).contains(&digits) && digits != 5 && digits != 7 && !next.is_some_and(is_ident) {
            return true;
        }
    }
    false
}

/// Blanks `//` and `/* */` comments, keeping offsets, and leaves strings as they are.
fn strip_comments(source: &str) -> String {
    let bytes = source.as_bytes();
    let mut out = bytes.to_vec();
    let mut i = 0;
    let mut quoted = false;
    while i < bytes.len() {
        let c = bytes[i];
        if quoted {
            if c == b'\\' {
                i += 2;
                continue;
            }
            if c == b'"' || c == b'\n' {
                quoted = false;
            }
            i += 1;
            continue;
        }
        match (c, bytes.get(i + 1)) {
            (b'"', _) => quoted = true,
            (b'/', Some(b'/')) => {
                while i < bytes.len() && bytes[i] != b'\n' {
                    out[i] = b' ';
                    i += 1;
                }
                continue;
            }
            (b'/', Some(b'*')) => {
                while i < bytes.len() && !(bytes[i] == b'*' && bytes.get(i + 1) == Some(&b'/')) {
                    if bytes[i] != b'\n' {
                        out[i] = b' ';
                    }
                    i += 1;
                }
                for byte in out.iter_mut().take((i + 2).min(bytes.len())).skip(i) {
                    *byte = b' ';
                }
                i += 2;
                continue;
            }
            _ => {}
        }
        i += 1;
    }
    // Only ASCII bytes were replaced (by spaces), and only whole comments, so the text stays UTF-8 except where a
    // comment held other characters: those bytes are spaces now too.
    String::from_utf8(out).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())
}

/// Blanks the arguments of every call to `name(` (balanced parentheses, strings skipped), keeping offsets.
fn blank_calls(code: &mut String, name: &str) {
    let mut out = code.as_bytes().to_vec();
    let mut from = 0;
    while let Some(found) = code[from..].find(name) {
        let at = from + found;
        from = at + 1;
        let starts_word = name.starts_with('.') || at == 0 || !is_ident(code.as_bytes()[at - 1]);
        let rest = &code[at + name.len()..];
        let open = rest.len() - rest.trim_start().len();
        if !starts_word || !rest[open..].starts_with('(') {
            continue;
        }
        let bytes = code.as_bytes();
        let mut end = at + name.len() + open + 1;
        let mut depth = 1;
        let mut quoted = false;
        while end < bytes.len() && depth > 0 {
            let c = bytes[end];
            if quoted {
                if c == b'\\' {
                    end += 1;
                } else if c == b'"' {
                    quoted = false;
                }
            } else if c == b'"' {
                quoted = true;
            } else if c == b'(' {
                depth += 1;
            } else if c == b')' {
                depth -= 1;
            }
            end += 1;
        }
        for byte in &mut out[at..end.min(bytes.len())] {
            if *byte != b'\n' {
                *byte = b' ';
            }
        }
    }
    *code = String::from_utf8(out).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned());
}

#[cfg(test)]
mod tests {
    use super::offences;

    fn flagged(source: &str) -> bool {
        !offences(source).is_empty()
    }

    #[test]
    fn a_view_that_writes_a_colour_is_flagged() {
        assert!(flagged(r##"Text("x").foregroundStyle(Color(hex: "#0095F6"))"##));
        assert!(flagged(
            r##"Icon(.check).foregroundStyle(Color(light: Color(hex: "#9b6b00"), dark: Color(hex: "#e5b544")))"##
        ));
        assert!(flagged(
            r##"Icon(.check).foregroundStyle(Color(mix: .muted, with: Color(hex: "#09f"), by: 0.5))"##
        ));
        assert!(flagged("Text(\"x\").foregroundStyle(Color(red: 0.5, green: 0.4, blue: 0.9))"));
        assert!(flagged(r##"let brand = "#1877f2""##));
        assert!(flagged(r#"let line = "rgba(0, 0, 0, 0.1)""#));
    }

    #[test]
    fn a_colour_by_name_is_not() {
        assert!(!flagged("private let t = defineTokens({ color: { live: \"#FF4458\" } })"));
        assert!(!flagged(
            "private let t = defineTokens(\n  {\n    color: { live: \"#FF4458\" },\n    space: { dot: 6 },\n  },\n)\n"
        ));
        assert!(!flagged(
            r##"Shape(fill: .solid(IllustrationColor(hex: "#fab59d", role: .surface, strength: 55)))"##
        ));
        assert!(!flagged(r#"Text("x").foregroundStyle(.white).textShadow("0 1px 3px rgb(0 0 0 / 0.8)")"#));
        assert!(!flagged(
            "// #191919 over the page's black\n/// the original's rgba(0, 0, 0, 0.3)\nText(\"x\")"
        ));
        assert!(!flagged("Text(\"x\").background(Color(hex: draft.color))"));
        assert!(!flagged(r##"Text("#mention").foregroundStyle(.primary)"##));
        assert!(!flagged(r##"Text("#12345")"##));
        assert!(!flagged(r#"let shade = "Color(red: 1)""#));
        assert!(!flagged("Text(\"café · 3 €\") // ünïcode\nText(\"日本語\").foregroundStyle(.primary)"));
    }

    #[test]
    fn a_file_of_colour_data_says_so_and_why() {
        assert!(!flagged(
            "// bloom:colour-data the palette a person picks from\nlet colours = [\"#6d28d9\"]\n"
        ));
        assert!(
            flagged("// bloom:colour-data\nlet colours = [\"#6d28d9\"]\n"),
            "a pragma with no reason allows nothing"
        );
    }
}
