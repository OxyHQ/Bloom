//! Swift's `@available(*, deprecated)` and `@available(*, unavailable)` on any declaration:
//!
//! ```swift
//! @available(*, deprecated, renamed: "Locale.HourCycle")
//! public typealias HourCycle = Locale.HourCycle
//! @available(*, deprecated, message: "use `fetch(page:)`")
//! public func fetchAll() -> [Post] { … }
//! @available(*, unavailable, renamed: "count")
//! public var length: Int { … }
//! ```
//!
//! A use of a deprecated declaration is a warning (B0951), of an unavailable one an error
//! (B0952); with `renamed:` each carries the rename as its fix-it, which `bloom fmt --fix` and
//! the editor's quick fix apply. The platform argument is `*` (every platform): Bloom has no
//! per-platform availability.

use crate::ast::{Attr, ExprKind, Span, StrPart};
use crate::diagnostic::Diagnostic;

#[derive(Debug, Clone, PartialEq)]
pub struct Availability {
    /// `unavailable` (an error to use), else `deprecated` (a warning).
    pub unavailable: bool,
    pub message: Option<String>,
    /// The name to write instead: the fix-it.
    pub renamed: Option<String>,
}

impl Availability {
    /// The diagnostic of a use of `shown` at `span` (the name as written there).
    pub fn diagnostic(&self, shown: &str, span: Span) -> Diagnostic {
        let what = if self.unavailable { "unavailable" } else { "deprecated" };
        let message = match (&self.message, &self.renamed) {
            (Some(message), _) => format!("`{shown}` is {what}: {message}"),
            (None, Some(renamed)) => format!("`{shown}` is {what}: renamed to `{renamed}`"),
            (None, None) => format!("`{shown}` is {what}"),
        };
        let mut diagnostic = if self.unavailable {
            Diagnostic::error("B0952", span, message)
        } else {
            Diagnostic::warning("B0951", span, message)
        }
        .label(format!("{what} by its declaration's `@available`"))
        .help(format!("stop using `{shown}`, or write what its declaration's `@available` points to instead"))
        .spec("13-diagnostics");
        // The name written at `span` becomes `renamed`: a type's path, or a member's own name.
        if let Some(renamed) = &self.renamed {
            diagnostic = diagnostic
                .help(format!("write `{renamed}` (`bloom fmt --fix` rewrites it)"))
                .fix(span, renamed.clone());
        }
        diagnostic
    }
}

fn string(arg: &crate::ast::Arg) -> Option<String> {
    match &arg.value.kind {
        ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
            Some(parts.iter().map(|p| if let StrPart::Text(t) = p { t.as_str() } else { "" }).collect())
        }
        _ => None,
    }
}

/// A declaration's `@available(…)`, read, or why it does not read.
pub fn of(attrs: &[Attr]) -> Option<Result<Availability, Diagnostic>> {
    let attr = attrs.iter().find(|a| a.name.name == "available")?;
    let bad = |span: Span, label: &str| {
        Diagnostic::error("B0106", span, "`@available` is `@available(*, deprecated)` or `@available(*, unavailable)`")
            .label(label.to_string())
            .help("write `@available(*, deprecated, renamed: \"NewName\")` or `@available(*, unavailable, message: \"…\")`")
            .spec("13-diagnostics")
    };
    let mut args = attr.args.iter();
    match args.next() {
        Some(a) if a.label.is_none() && matches!(&a.value.kind, ExprKind::Name(n) if n == "*") => {}
        Some(a) => return Some(Err(bad(a.span, "the platform is `*`: every platform"))),
        None => return Some(Err(bad(attr.span, "expected `(*, deprecated)`"))),
    }
    let unavailable = match args.next() {
        Some(a) if a.label.is_none() && matches!(&a.value.kind, ExprKind::Name(n) if n == "deprecated") => {
            false
        }
        Some(a) if a.label.is_none() && matches!(&a.value.kind, ExprKind::Name(n) if n == "unavailable") => {
            true
        }
        Some(a) => return Some(Err(bad(a.span, "expected `deprecated` or `unavailable`"))),
        None => return Some(Err(bad(attr.span, "expected `deprecated` or `unavailable` after `*`"))),
    };
    let mut out = Availability { unavailable, message: None, renamed: None };
    for arg in args {
        let label = arg.label.as_ref().map(|l| l.name.as_str());
        let Some(text) = string(arg) else {
            return Some(Err(bad(arg.span, "expected `message: \"…\"` or `renamed: \"…\"`")));
        };
        match label {
            Some("message") => out.message = Some(text),
            Some("renamed") => out.renamed = Some(text),
            _ => return Some(Err(bad(arg.span, "expected `message:` or `renamed:`"))),
        }
    }
    Some(Ok(out))
}
