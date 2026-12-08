use bloom_lang::ast::*;

/// A view expression unwound: the call at its base, and the modifiers on it in source
/// order (innermost first).
pub(crate) struct Chain<'e> {
    pub base: &'e Expr,
    pub mods: Vec<(&'e Ident, &'e Call, Span)>,
}

pub(crate) fn unwind(expr: &Expr) -> Chain<'_> {
    let mut mods = Vec::new();
    let mut at = expr;
    while let ExprKind::Call(call) = &at.kind
        && let ExprKind::Field(inner, name) = &call.callee.kind
        && !matches!(inner.kind, ExprKind::Name(ref n) if n.chars().next().is_some_and(char::is_uppercase) && !matches!(inner.kind, ExprKind::Call(_)))
    {
        mods.push((name, call, at.span));
        at = inner;
    }
    mods.reverse();
    Chain { base: at, mods }
}

/// The constructor a chain's base calls (`VStack` of `VStack(spacing: .lg) { … }`).
pub(crate) fn constructor(base: &Expr) -> Option<&str> {
    match &base.kind {
        ExprKind::Call(c) => match &c.callee.kind {
            ExprKind::Name(n) => Some(n.as_str()),
            _ => None,
        },
        ExprKind::Name(n) => Some(n.as_str()),
        _ => None,
    }
}
