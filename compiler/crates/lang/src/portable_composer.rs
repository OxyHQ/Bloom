//! Adapt the public composer contract to the single BloomUI view compiled into the
//! standalone runtimes. Unsupported host integrations are diagnosed at their source.
use crate::ast::*;

pub const OPTIONS: &[&str] = &[
    "layout",
    "expandOnFocus",
    "autoGrow",
    "maxLines",
    "placeholder",
    "disabled",
    "busy",
    "onSubmit",
    "onStop",
    "accessoryLabel",
    "onAccessory",
    "microphoneLabel",
    "onMicrophone",
    "leading",
    "modeControl",
    "compactModeControl",
    "trailing",
    "emptyAction",
    "above",
    "hasAttachments",
    "sendLabel",
    "autoFocus",
    "onEditorFocus",
];

/// The options of a pill `Composer` that are data around the field, not the field: the files waiting to be sent, the suggestions
/// over the card and the recording that takes the field's place. A backend that draws them takes them (Kotlin: `above`,
/// `outside` and `recording`); the others report them.
pub const PILL_EXTRAS: &[&str] = &[
    "attachments",
    "onRemoveAttachment",
    "suggestions",
    "onSelectSuggestion",
    "recording",
    "levels",
    "onCancelRecording",
    "onStopRecording",
    "onSendRecording",
];

/// The options of a `ChatComposer` that are views and data around the bar, not the bar: a backend that
/// stacks them over it (`ChatComposerStack` on Kotlin) takes them; the others report them.
pub const CHAT_EXTRAS: &[&str] = &[
    "banner",
    "attachments",
    "onRemoveAttachment",
    "suggestions",
    "suggestionKind",
    "onSelectSuggestion",
    "activeIndex",
];

/// What `ChatComposer`'s options are called here: its send and microphone handlers (`onSend`,
/// `onMicPress`) are the standalone view's `onSubmit` and `onMicrophone`.
fn canonical(key: &str, chat: bool) -> &str {
    match (chat, key) {
        (true, "onSend") => "onSubmit",
        (true, "onMicPress") => "onMicrophone",
        _ => key,
    }
}

pub fn option_fields(call: &Call, chat: bool, extras: bool) -> Result<Vec<(&str, &Expr)>, String> {
    let Some(first) = call.args.first() else { return Err("a draft binding is required".into()) };
    if first.label.is_some() || call.args.len() > 2 {
        return Err("expected a draft binding and an optional options record".into());
    }
    let Some(options) = call.args.get(1) else { return Ok(Vec::new()) };
    let fields = match &options.value.kind {
        ExprKind::Record(record) => record
            .iter()
            .map(|entry| match entry {
                RecordEntry::Field { key, value } => Ok((canonical(key.name.as_str(), chat), value)),
                _ => Err("spread options in a standalone composer".to_string()),
            })
            .collect::<Result<Vec<_>, _>>()?,
        ExprKind::Call(record) => record
            .args
            .iter()
            .map(|field| {
                field
                    .label
                    .as_ref()
                    .map(|key| (canonical(key.name.as_str(), chat), &field.value))
                    .ok_or_else(|| "expected named composer options".to_string())
            })
            .collect::<Result<Vec<_>, _>>()?,
        _ => {
            return Err("use the field modifiers or an inline options record in a standalone composer".into());
        }
    };
    for (name, _) in &fields {
        if !OPTIONS.contains(name)
            && !(extras && chat && CHAT_EXTRAS.contains(name))
            && !(extras && !chat && PILL_EXTRAS.contains(name))
        {
            return Err(format!("the standalone Composer option `{name}`"));
        }
    }
    Ok(fields)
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
    native_call_with(original, false)
}

/// [`native_call`] for a backend that draws a `ChatComposer`'s [`CHAT_EXTRAS`] itself.
pub fn native_call_with(original: &Expr, extras: bool) -> Result<Expr, String> {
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
        ("expandOnFocus", ExprKind::Bool(false)),
        ("maxLines", ExprKind::Int(8)),
        ("placeholder", string("Message")),
        ("sendLabel", string("Send message")),
        ("stopLabel", string("Stop generating")),
        ("disabled", ExprKind::Bool(false)),
        ("busy", ExprKind::Bool(false)),
        ("onSubmit", ExprKind::None),
        ("onStop", ExprKind::None),
        ("accessoryLabel", string("")),
        ("onAccessory", ExprKind::None),
        ("microphoneLabel", string("Voice message")),
        ("onMicrophone", ExprKind::None),
        ("leading", ExprKind::None),
        ("modeControl", ExprKind::None),
        ("compactModeControl", ExprKind::None),
        ("trailing", ExprKind::None),
        ("emptyAction", ExprKind::None),
        ("above", ExprKind::None),
        ("outside", ExprKind::None),
        ("recordingRow", ExprKind::None),
        ("hasAttachments", ExprKind::Bool(false)),
        ("onEditorFocus", ExprKind::None),
    ];
    let chat = matches!(&base.callee.kind, ExprKind::Name(name) if name == "ChatComposer");
    let fields = option_fields(base, chat, extras)?;
    let mut args = vec![argument("draft", base.args[0].value.clone())];
    args.extend(defaults.into_iter().map(|(name, kind)| {
        argument(
            name,
            fields.iter().find_map(|(key, value)| (*key == name).then(|| (*value).clone())).unwrap_or(Expr {
                id: ExprId(u32::MAX),
                kind,
                span,
            }),
        )
    }));
    // `autoFocus: true` or `.autoFocus()`: the field takes the focus when the composer appears (in a sheet, once it has finished opening).
    let mut auto_focus =
        fields.iter().find_map(|(key, value)| (*key == "autoFocus").then(|| (*value).clone()));
    let mut outside = Vec::new();
    for (expr, call, name) in modifiers.into_iter().rev() {
        let n = name.name.as_str();
        if n == "autoFocus" {
            auto_focus = Some(call.args.first().map(|a| a.value.clone()).unwrap_or(Expr {
                id: ExprId(u32::MAX),
                kind: ExprKind::Bool(true),
                span,
            }));
            continue;
        }
        // `.aliaLight(corner, paused)`: the composer lights its own card (`lit`, `litPaused`), with the card's corner, not
        // the view round it; a corner written as `none` (or a branch of one) is no light.
        if n == "aliaLight" {
            let lit = match call.args.first().map(|a| &a.value) {
                None => Expr { id: ExprId(u32::MAX), kind: ExprKind::Bool(true), span },
                Some(Expr { kind: ExprKind::None, .. }) => {
                    Expr { id: ExprId(u32::MAX), kind: ExprKind::Bool(false), span }
                }
                Some(Expr { kind: ExprKind::Ternary(cond, _, no), .. })
                    if matches!(no.kind, ExprKind::None) =>
                {
                    (**cond).clone()
                }
                Some(Expr { kind: ExprKind::Ternary(cond, yes, _), .. })
                    if matches!(yes.kind, ExprKind::None) =>
                {
                    Expr { id: ExprId(u32::MAX), kind: ExprKind::Unary(UnaryOp::Not, cond.clone()), span }
                }
                Some(_) => Expr { id: ExprId(u32::MAX), kind: ExprKind::Bool(true), span },
            };
            args.push(argument("lit", lit));
            if let Some(paused) = call.args.get(1) {
                args.push(argument("litPaused", paused.value.clone()));
            }
            continue;
        }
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
    if let Some(focus) = auto_focus {
        args.push(argument("autoFocus", focus));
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
