//! B0530–B0531: an app's icons are Bloom's, never drawn by hand ([icons](../../../../docs/icons.mdx)).
//!
//! Bloom's icon set (`runtime/icons`: Material Symbols and Oxy's own marks) is the one set every app draws with: `Icon(.name)`, sized
//! by the icon scale and tinted by the theme on every platform. `bloom check` reads every package's own files, and its `assets/`, for
//! an icon made by hand in its place:
//!
//! - B0530, an icon path in code: `SVGIcon("M…")` on an icon's grid, with no view box (its 24-unit default) or a square one of 16, 20,
//!   24, 48 or 960 units (Material's `0 -960 960 960`). A logo in its own box (Mention's mark) stays `SVGIcon`.
//! - B0531, an icon file: an `.svg` under the package's `assets/` whose view box is an icon's grid, or that sits in an `icons` folder.
//!   An illustration, in its own larger box, stays an asset.
//!
//! The fix is the set's: name its glyph (`Icon(.share)`), or add the mark Bloom lacks to `runtime/icons` in Bloom (a line of
//! `glyphs.txt`), where every app and every platform gets it.

use crate::analysis::{Node, walk_item};
use crate::ast::*;
use crate::chrome::Source;
use crate::diagnostic::Diagnostic;

/// The sides of a square view box that are an icon's grid.
const ICON_GRIDS: [f64; 5] = [16.0, 20.0, 24.0, 48.0, 960.0];

const HELP: &str = "draw it with Bloom's icon set, `Icon(.name)` (docs/icons.mdx); a mark the set lacks is added to Bloom's runtime/icons, where every app gets it";

/// Whether a view box (`"0 0 24 24"`, `"0 -960 960 960"`) is an icon's grid: square, of a side an icon set draws on.
pub fn icon_grid(view_box: &str) -> bool {
    let sides: Vec<f64> =
        view_box.split([' ', ',']).filter(|s| !s.is_empty()).filter_map(|s| s.parse().ok()).collect();
    matches!(sides.as_slice(), [_, _, w, h] if w == h && ICON_GRIDS.contains(w))
}

/// B0530 over the package's own files: for each file (by index into `files`) with any, its errors, rendered.
pub fn check(files: &[Source]) -> Vec<(usize, Vec<Diagnostic>)> {
    let mut out = Vec::new();
    for (index, file) in files.iter().enumerate() {
        let (ast, _, errors) = crate::parser::parse(file.source);
        // A file that does not parse is the checker's to report.
        if errors.iter().any(|e| e.severity == crate::diagnostic::Severity::Error) {
            continue;
        }
        let mut found = Vec::new();
        for item in &ast.items {
            walk_item(item, &mut |node| {
                if let Node::Expr(e) = node
                    && let Some(span) = hand_drawn_icon(e)
                {
                    found.push(
                        Diagnostic::error("B0530", span, "an icon drawn by hand")
                            .label("a path on an icon's grid")
                            .help(HELP),
                    );
                }
            });
        }
        if found.is_empty() {
            continue;
        }
        crate::render_all(&mut found, &mut [], file.source, file.shown);
        out.push((index, found));
    }
    out
}

/// `SVGIcon("M…")` or `SVGIcon("M…", "0 0 24 24")`: the span of the call's name, when what it draws is on an icon's grid.
fn hand_drawn_icon(e: &Expr) -> Option<Span> {
    let ExprKind::Call(call) = &e.kind else { return None };
    let ExprKind::Name(name) = &call.callee.kind else { return None };
    if name != "SVGIcon" {
        return None;
    }
    let mut positional = call.args.iter().filter(|a| a.label.is_none());
    positional.next()?;
    let on_grid = match positional.next() {
        None => true,
        Some(view_box) => match &view_box.value.kind {
            ExprKind::Str { parts, .. } => match parts.as_slice() {
                [StrPart::Text(text)] => icon_grid(text),
                _ => false,
            },
            _ => false,
        },
    };
    on_grid.then(|| Span::new(call.callee.span.start, call.callee.span.end))
}

/// B0531 for one `.svg` of the package's `assets/` (`path` relative to the package, `/`-separated): its error, rendered against the
/// file's text, when it is an icon.
pub fn check_asset(path: &str, shown: &str, text: &str) -> Option<Diagnostic> {
    let in_icons = path.split('/').any(|segment| segment.eq_ignore_ascii_case("icons"));
    let view_box = text.find("viewBox=\"").map(|at| {
        let start = at + "viewBox=\"".len();
        let end = text[start..].find('"').map_or(text.len(), |n| start + n);
        (start, end)
    });
    let on_grid = view_box.is_some_and(|(start, end)| icon_grid(&text[start..end]));
    if !in_icons && !on_grid {
        return None;
    }
    let span = match view_box {
        Some((start, end)) => Span::new(start as u32, end as u32),
        None => Span::new(0, text.find('>').map_or(0, |n| n as u32 + 1)),
    };
    let mut diagnostic = Diagnostic::error("B0531", span, "an icon file in the app")
        .label(if on_grid { "an icon's grid" } else { "in an icons folder" })
        .help(HELP);
    crate::render_all(std::slice::from_mut(&mut diagnostic), &mut [], text, shown);
    Some(diagnostic)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn errors(source: &str) -> Vec<String> {
        let files = [Source { path: "app/index.bloom", shown: "app/index.bloom", source }];
        check(&files).into_iter().flat_map(|(_, d)| d).map(|d| d.code.to_string()).collect()
    }

    #[test]
    fn a_path_on_an_icons_grid_is_an_icon_drawn_by_hand() {
        let view =
            |call: &str| format!("struct V: View {{\n  var body: some View {{\n    {call}\n  }}\n}}\n");
        assert_eq!(
            errors(&view(r#"SVGIcon("M12 2L22 22H2Z")"#)),
            ["B0530"],
            "no view box is the 24-unit grid"
        );
        assert_eq!(errors(&view(r#"SVGIcon("M12 2L22 22H2Z", "0 0 24 24")"#)), ["B0530"]);
        assert_eq!(errors(&view(r#"SVGIcon("m480-120 58-52Z", "0 -960 960 960")"#)), ["B0530"]);
        // A logo in its own box is a logo.
        assert!(errors(&view(r#"SVGIcon("M60.31,69.05Z", "0 0 67.65 74.16")"#)).is_empty());
        // Bloom's set is how an icon is drawn.
        assert!(errors(&view("Icon(.share)")).is_empty());
    }

    #[test]
    fn an_svg_on_an_icons_grid_or_in_an_icons_folder_is_an_icon_file() {
        let icon =
            r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2L22 22H2Z"/></svg>"#;
        let art = r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><path d="M0 0h640v480H0Z"/></svg>"#;
        assert_eq!(check_asset("assets/share.svg", "assets/share.svg", icon).map(|d| d.code), Some("B0531"));
        assert_eq!(
            check_asset("assets/icons/art.svg", "assets/icons/art.svg", art).map(|d| d.code),
            Some("B0531")
        );
        assert!(
            check_asset("assets/illustrations/empty.svg", "assets/illustrations/empty.svg", art).is_none()
        );
    }
}
