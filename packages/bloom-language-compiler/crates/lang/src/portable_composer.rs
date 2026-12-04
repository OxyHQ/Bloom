//! Adapt the public composer contract to the single BloomUI view compiled into the
//! standalone runtimes. Unsupported host integrations are diagnosed at their source.
use crate::ast::*;

pub const OPTIONS: &[&str] =
    &["layout", "autoGrow", "maxLines", "placeholder", "disabled", "busy", "onSubmit", "onStop"];

pub fn option_fields(call: &Call) -> Result<&[Arg], String> {
    let Some(first) = call.args.first() else {
        return Err("a draft binding is required".into());
    };
    if first.label.is_some() || call.args.len() > 2 {
        return Err("expected a draft binding and an optional options record".into());
    }
    let Some(options) = call.args.get(1) else {
        return Ok(&[]);
    };
    let ExprKind::Call(record) = &options.value.kind else {
        return Err("use the field modifiers or an inline options record in a standalone composer".into());
    };
    for field in &record.args {
        let name = field.label.as_ref().map(|x| x.name.as_str()).unwrap_or("");
        if !OPTIONS.contains(&name) {
            return Err(format!("the standalone Composer option `{name}`"));
        }
    }
    Ok(&record.args)
}

fn argument(name: &str, value: Expr) -> Arg {
    let span = value.span;
    Arg { label: Some(Ident { name: name.into(), span }), value, spread: false, span }
}
fn string(text: &str) -> ExprKind {
    ExprKind::Str { parts: vec![StrPart::Text(text.to_owned())], raw: false }
}
/// Build the same ordinary view call on both native emitters. Layout and accessibility
/// modifiers on the public control are retained in their original order.
pub fn native_call(original: &Expr) -> Result<Expr, String> {
    let mut at = original;
    let mut modifiers = Vec::new();
    while let ExprKind::Call(c) = &at.kind
        && let ExprKind::Field(next, name) = &c.callee.kind
    {
        modifiers.push((at, c, name));
        at = next;
    }
    let ExprKind::Call(base) = &at.kind else {
        return Err("expected Composer($draft)".into());
    };
    let span = at.span;
    let defaults = [
        ("layout", string("chat")),
        ("autoGrow", ExprKind::Bool(true)),
        ("maxLines", ExprKind::Int(8)),
        ("placeholder", string("Message")),
        ("sendLabel", string("Send message")),
        ("stopLabel", string("Stop generating")),
        ("disabled", ExprKind::Bool(false)),
        ("busy", ExprKind::Bool(false)),
        ("onSubmit", ExprKind::None),
        ("onStop", ExprKind::None),
    ];
    let fields = option_fields(base)?;
    let mut args = vec![argument("draft", base.args[0].value.clone())];
    args.extend(defaults.into_iter().map(|(name, kind)| {
        argument(
            name,
            fields
                .iter()
                .find(|a| a.label.as_ref().is_some_and(|l| l.name == name))
                .map(|a| a.value.clone())
                .unwrap_or(Expr { id: ExprId(u32::MAX), kind, span }),
        )
    }));
    let mut outside = Vec::new();
    for (expr, call, name) in modifiers.into_iter().rev() {
        let n = name.name.as_str();
        if let Some(param) = args.iter_mut().find(|a| a.label.as_ref().is_some_and(|l| l.name == n)) {
            param.value = if let Some(action) = call.trailing.as_ref() {
                Expr { id: expr.id, kind: ExprKind::Closure(*action.clone()), span: action.span }
            } else if let Some(arg) = call.args.first() {
                arg.value.clone()
            } else if n == "disabled" {
                Expr { id: ExprId(u32::MAX), kind: ExprKind::Bool(true), span }
            } else {
                return Err(format!("Composer.{n} requires a value"));
            };
        } else if crate::ui::node_by_constructor("Composer").is_some_and(|s| s.modifiers.contains(&n))
            && ["surface", "frosted", "model", "effort", "voiceState", "permission"].contains(&n)
        {
            return Err(format!("the standalone Composer modifier `.{n}`"));
        } else {
            outside.push((expr, call, name));
        }
    }
    // The public layout modifier types its literal as a token. The generated view takes
    // its raw spelling as a String, just like an inline options record.
    if let Some(layout) = args.iter_mut().find(|a| a.label.as_ref().is_some_and(|l| l.name == "layout")) {
        if let ExprKind::ImplicitMember(name) = &layout.value.kind {
            layout.value.kind = string(&name.name);
        }
        if matches!(layout.value.kind, ExprKind::Str { .. }) {
            layout.value.id = ExprId(u32::MAX);
        }
    }
    let mut view = at.clone();
    view.kind = ExprKind::Call(Call {
        callee: Box::new(Expr {
            id: base.callee.id,
            span: base.callee.span,
            kind: ExprKind::Name("PortableComposer".into()),
        }),
        args,
        parens: true,
        trailing: None,
        optional: false,
    });
    for (expr, call, name) in outside {
        let mut wrapper = call.clone();
        wrapper.callee.kind = ExprKind::Field(Box::new(view), name.clone());
        view = Expr { id: expr.id, span: expr.span, kind: ExprKind::Call(wrapper) };
    }
    Ok(view)
}
