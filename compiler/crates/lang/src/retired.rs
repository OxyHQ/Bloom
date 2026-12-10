//! The names the toolbar rename retired (`.header(Header(…))` is `.topToolbar(TopToolbar(…))`, `.footer`
//! is `.bottomToolbar`, `PageFooter` is `BottomToolbar`): each is `@available(*, unavailable, renamed:)`
//! in effect, so a use is B0952 with the new name as its fix-it, which `bloom fmt --fix` and
//! `bloomc migrate --from 0.x` apply. One table, read where the checker would otherwise say B0501
//! ("has no modifier") or B0202 ("cannot find"): the rename is then what the error says.

use crate::ast::Span;
use crate::available::Availability;
use crate::diagnostic::Diagnostic;

/// A modifier retired by the rename, and the one that replaces it.
const MODIFIERS: &[(&str, &str)] = &[
    ("header", "topToolbar"),
    ("headerPlacement", "topToolbarPlacement"),
    ("initialHeaderHeight", "initialTopToolbarHeight"),
    ("footer", "bottomToolbar"),
    ("initialFooterHeight", "initialBottomToolbarHeight"),
];

/// A node constructor retired by the rename, and the one that replaces it.
const NODES: &[(&str, &str)] = &[
    ("Header", "TopToolbar"),
    ("ChatHeader", "ChatTopToolbar"),
    ("AiChatHeader", "AiChatTopToolbar"),
    ("AiChatMobileHeader", "AiChatMobileTopToolbar"),
    ("PageFooter", "BottomToolbar"),
];

fn lookup(table: &'static [(&'static str, &'static str)], name: &str) -> Option<&'static str> {
    table.iter().find(|(old, _)| *old == name).map(|(_, new)| *new)
}

/// What replaces the modifier `.name`, when the rename retired it.
pub fn modifier(name: &str) -> Option<&'static str> {
    lookup(MODIFIERS, name)
}

/// What replaces the node constructor `name`, when the rename retired it.
pub fn node(name: &str) -> Option<&'static str> {
    lookup(NODES, name)
}

/// The B0952 of a use of the retired `shown` (`.header`, `Header`) at `span`, its fix-it `renamed`.
pub fn diagnostic(shown: &str, renamed: &str, span: Span) -> Diagnostic {
    Availability {
        unavailable: true,
        message: Some(format!("the toolbars are `TopToolbar` and `BottomToolbar` now (`{renamed}`)")),
        renamed: Some(renamed.to_string()),
    }
    .diagnostic(shown, span)
    .label("retired by the toolbar rename")
    .help(format!(
        "write `{renamed}`: `bloomc fmt --fix` rewrites a file, `bloomc migrate --from 0.x` a whole project"
    ))
}
