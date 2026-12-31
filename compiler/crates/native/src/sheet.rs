//! Presentation metadata shared by the Compose and SwiftUI emitters.
use bloom_lang::ast::{Call, Expr, ExprKind, RecordEntry, Stmt, StmtKind, StrPart};

use crate::view_chain::{constructor, unwind};

pub(crate) struct Presentation<'a> {
    pub open: &'a Expr,
    /// What the sheet draws: a `BottomSheet`'s children (its arguments, then its trailing block), or the content closure's
    /// views when it is any other view (`{ OxyAccountDialog(…) }`), as the DOM's `.sheet` takes any content.
    pub views: Vec<&'a Expr>,
    pub block: Option<&'a [Stmt]>,
    pub label: Option<&'a Expr>,
    pub on_dismiss: Option<&'a Expr>,
    /// Allow the presenter to share its height with the sheet when both fit.
    pub related: Option<&'a Expr>,
    /// Share its width instead, with a normal sheet when the two panels cannot fit.
    pub beside: Option<&'a Expr>,
    /// `BottomSheet { … }.onDismissed { … }`: what runs once the sheet has gone (its exit motion finished), however it was closed. The
    /// modifier's call, its action an argument or a trailing closure.
    pub on_dismissed: Option<&'a Call>,
    /// Absent uses the raw sheet's attached layout. An omitted argument to `.detached()` means true.
    pub detached: Option<Option<&'a Expr>>,
    /// `.dragIndicator(.hidden)`: whether the handle shows (`visible`, `hidden` or `handleOnly`, or a condition choosing).
    pub drag_indicator: Chosen<'a>,
    /// `.presentationCornerRadius(34)`: the panel's corner, in points.
    pub corner_radius: Option<&'a Expr>,
    /// `.bleed()`: the content runs to the window's edges (no body padding, no width limit) and under the safe area (a camera's
    /// panel). An omitted argument means true.
    pub bleed: Option<Option<&'a Expr>>,
    /// `.keyboardAvoiding(false)`: the keyboard rises over the sheet instead of lifting its foot (a story editor whose card stays put,
    /// its own tools padding the keyboard). An omitted argument means true, the default.
    pub keyboard_avoiding: Option<Option<&'a Expr>>,
    /// `BottomSheet { … }.id(v)`: the identity of what the sheet draws: a new `v` is a new content, its state made again (a sheet
    /// that shows another person's card), as `.id` on any view.
    pub id: Option<&'a Expr>,
    pub material: Option<Chosen<'a>>,
    pub glass_id: Option<(&'a Expr, &'a Expr)>,
    pub glass_transition: Option<Chosen<'a>>,
    /// `.presentationBackground(.card)`: the sheet's own fill.
    pub background: Option<&'a Expr>,
    /// The layer over the presenter. An explicit color replaces both its blur and its dimming.
    pub backdrop: Option<&'a Expr>,
    /// `.sizing(.fill)`: the card is as tall as its room (a conversation's screen), not as its content. `.sizing(.fullScreen)`: the
    /// sheet is the window, edge to edge, with no corner and no handle; its content pads the safe area itself (SwiftUI's full-screen
    /// cover), and a downward drag still closes it. `content` (the default) is as tall as its content.
    pub sizing: Chosen<'a>,
    /// `.scrollable(false)`: the body owns its scroll (a list with its composer at the foot). An omitted argument means true.
    pub scrollable: Option<Option<&'a Expr>>,
    /// `.maxHeightRatio(0.7)`: the card's ceiling, a share of the window's height.
    pub max_height_ratio: Option<&'a Expr>,
    /// `.presentationDetents([.medium, .large, .fraction(0.3), .height(240)])`: the heights the sheet rests at, as written (empty: the
    /// sheet is as tall as its content, or its room).
    pub detents: Vec<Detent<'a>>,
    /// `.presentationDetents(detents)` of a `[PresentationDetent]` value: the heights it holds when it is drawn.
    pub detents_value: Option<&'a Expr>,
    /// `.presentationDetents(…, selection: $detent)`: the binding of the detent it rests at, both ways.
    pub detent_selection: Option<&'a Expr>,
}

/// A token a native sheet's modifier takes (`.sizing(.fill)`, `.material(.flat)`), as written or chosen as the sheet is drawn by a
/// condition between tokens (`.sizing(creating ? .fill : .content)`, nested, in parentheses). A modifier that took only a literal
/// refused the condition, and the app's Android build with it.
pub(crate) enum Chosen<'a> {
    Token(&'static str),
    When(&'a Expr, Box<Chosen<'a>>, Box<Chosen<'a>>),
    /// Any other expression of the token's type (`let sizing: SheetSizing`, `.sizing(sizing)`): the backend's value of it
    /// (Kotlin's `SheetSizing`, SwiftUI's `Tokens.SheetSizing`), which the language has typed.
    Value(&'a Expr),
}

/// A screen toolbar takes the same tokens whether written literally or selected by a condition.
/// On a native screen, inline has the same layout as inset. Normalize each leaf before emitting it.
pub(crate) fn toolbar_choice<'a>(field: &str, expression: &'a Expr) -> Result<Chosen<'a>, String> {
    let choices: &[(&str, &'static str)] = match field {
        "placement" => &[("inset", "inset"), ("inline", "inset"), ("overlay", "overlay")],
        "scrollEdge" => &[
            ("auto", "auto"),
            ("always", "always"),
            ("none", "none"),
            ("soft", "soft"),
            ("softToolbar", "softToolbar"),
        ],
        "keyboard" => &[("hide", "hide"), ("visible", "visible"), ("follow", "follow")],
        "foot" => &[("inset", "inset"), ("bleed", "bleed")],
        _ => return Err(format!("unknown screen bottom toolbar option `{field}`")),
    };
    Chosen::parse(expression, choices, &format!("screen bottom toolbar `{field}`"))
}

impl<'a> Chosen<'a> {
    /// `e` as one of `tokens` (each written name and the name it is: `("full-screen", "fullScreen")`), or a condition between them.
    pub fn parse(e: &'a Expr, tokens: &[(&str, &'static str)], what: &str) -> Result<Self, String> {
        match &e.kind {
            ExprKind::Paren(inner) => Self::parse(inner, tokens, what),
            ExprKind::Ternary(cond, then, otherwise) => Ok(Chosen::When(
                cond,
                Box::new(Self::parse(then, tokens, what)?),
                Box::new(Self::parse(otherwise, tokens, what)?),
            )),
            _ => match token(e) {
                None => Ok(Chosen::Value(e)),
                Some(t) => tokens
                    .iter()
                    .find(|(written, _)| *written == t)
                    .map(|(_, name)| Chosen::Token(name))
                    .ok_or_else(|| {
                        let mut names: Vec<&str> = tokens.iter().map(|(_, n)| *n).collect();
                        names.dedup();
                        format!("{what} other than {}", names.join(", "))
                    }),
            },
        }
    }

    /// Whether the choice is `token` whichever way it goes (`Some(true)`), never is (`Some(false)`), or depends on a condition.
    pub fn always(&self, token: &str) -> Option<bool> {
        match self {
            Chosen::Token(t) => Some(*t == token),
            Chosen::When(_, a, b) => match (a.always(token), b.always(token)) {
                (Some(x), Some(y)) if x == y => Some(x),
                _ => None,
            },
            Chosen::Value(_) => None,
        }
    }

    /// The choice as the backend's expression: each token as `leaf` writes it, a condition as `if (c) a else b` (Kotlin) or
    /// `(c ? a : b)` (Swift), its condition as `cond` writes it.
    /// A value is written by `value` from its expression's text (Kotlin's `.token` where the runtime takes the string).
    pub fn render(
        &self,
        cond: &mut dyn FnMut(&Expr) -> String,
        leaf: &dyn Fn(&str) -> String,
        value: &dyn Fn(String) -> String,
        kotlin: bool,
    ) -> String {
        match self {
            Chosen::Token(t) => leaf(t),
            Chosen::When(c, a, b) => {
                let c = cond(c);
                let (a, b) = (a.render(cond, leaf, value, kotlin), b.render(cond, leaf, value, kotlin));
                if kotlin { format!("(if ({c}) {a} else {b})") } else { format!("({c} ? {a} : {b})") }
            }
            Chosen::Value(e) => value(cond(e)),
        }
    }

    /// Negate a choice for options that are enabled by default on both renderers.
    pub fn is_not(
        &self,
        token: &str,
        cond: &mut dyn FnMut(&Expr) -> String,
        leaf: &dyn Fn(&str) -> String,
        kotlin: bool,
    ) -> String {
        self.compare(token, false, cond, leaf, kotlin)
    }

    /// Whether it is `token`, as the backend's Boolean: `true`/`false` when it always or never is, the condition itself where
    /// the branches are and are not `token` (`(c)`, or `!(c)` the other way round), a value compared with it (`(v) ==
    /// SheetSizing.fill`, `leaf` writing the token), else the condition's choice of those.
    pub fn is(
        &self,
        token: &str,
        cond: &mut dyn FnMut(&Expr) -> String,
        leaf: &dyn Fn(&str) -> String,
        kotlin: bool,
    ) -> String {
        self.compare(token, true, cond, leaf, kotlin)
    }

    fn compare(
        &self,
        token: &str,
        equal: bool,
        cond: &mut dyn FnMut(&Expr) -> String,
        leaf: &dyn Fn(&str) -> String,
        kotlin: bool,
    ) -> String {
        if let Some(b) = self.always(token) {
            return (b == equal).to_string();
        }
        match self {
            Chosen::Value(e) => {
                format!("(({}) {} {})", cond(e), if equal { "==" } else { "!=" }, leaf(token))
            }
            Chosen::When(c, a, b) if a.always(token).is_some() && b.always(token).is_some() => {
                if a.always(token) == Some(equal) {
                    format!("({})", cond(c))
                } else {
                    format!("!({})", cond(c))
                }
            }
            Chosen::When(c, a, b) => {
                let c = cond(c);
                let (a, b) = (
                    a.compare(token, equal, cond, leaf, kotlin),
                    b.compare(token, equal, cond, leaf, kotlin),
                );
                if kotlin { format!("(if ({c}) {a} else {b})") } else { format!("({c} ? {a} : {b})") }
            }
            Chosen::Token(_) => unreachable!("a token always is or is not"),
        }
    }
}

/// The tokens of `set`, each by the name Bloom writes it (`.top`) and the spec's string, for [`Chosen::parse`].
pub(crate) fn set_tokens(set: &str) -> Vec<(&'static str, &'static str)> {
    bloom_lang::backend::swift_names(set)
        .filter_map(|name| bloom_lang::backend::swift_token(set, name).map(|token| (name, token)))
        .collect()
}

/// One of `.presentationDetents`'s detents (the standard library's `PresentationDetent`).
pub(crate) enum Detent<'a> {
    Medium,
    Large,
    /// A share of the window's height.
    Fraction(&'a Expr),
    /// A `PresentationDetent` value in the list (`[.medium, custom]`): its kind and value read when it is drawn.
    Value(&'a Expr),
    /// A height in points.
    Height(&'a Expr),
}

impl<'a> Detent<'a> {
    /// `.medium`, `.large`, `.fraction(x)` or `.height(x)`, as written in the list.
    fn parse(expr: &'a Expr) -> Result<Self, String> {
        match &expr.kind {
            ExprKind::ImplicitMember(name) if name.name == "medium" => Ok(Self::Medium),
            ExprKind::ImplicitMember(name) if name.name == "large" => Ok(Self::Large),
            ExprKind::Call(call) => match (&call.callee.kind, call.args.as_slice()) {
                (ExprKind::ImplicitMember(name), [arg]) if arg.label.is_none() && name.name == "fraction" => {
                    Ok(Self::Fraction(&arg.value))
                }
                (ExprKind::ImplicitMember(name), [arg]) if arg.label.is_none() && name.name == "height" => {
                    Ok(Self::Height(&arg.value))
                }
                (ExprKind::ImplicitMember(_), _) => {
                    Err("a native sheet detent other than .medium, .large, .fraction(…) or .height(…)".into())
                }
                _ => Ok(Self::Value(expr)),
            },
            ExprKind::ImplicitMember(_) => {
                Err("a native sheet detent other than .medium, .large, .fraction(…) or .height(…)".into())
            }
            _ => Ok(Self::Value(expr)),
        }
    }
}

impl<'a> Presentation<'a> {
    pub fn parse(call: &'a Call) -> Result<Self, String> {
        let Some((open, rest)) = call.args.split_first() else {
            return Err("a sheet needs its open state and content".into());
        };
        let (closure, options) = match (rest, call.trailing.as_deref()) {
            ([], Some(body)) => (body, rest),
            ([content, options @ ..], None) => {
                let ExprKind::Closure(closure) = &content.value.kind else {
                    return Err("a sheet's content that is not a closure".into());
                };
                (closure, options)
            }
            _ => return Err("a sheet needs one content closure".into()),
        };
        // `{ BottomSheet { … }.detached() }`: the sheet's own options on its content; any other content is drawn as it is.
        let bottom_sheet = match closure.body.as_slice() {
            [statement] => match &statement.kind {
                StmtKind::Expr(expr) | StmtKind::Return(Some(expr)) => {
                    let chain = unwind(expr);
                    match &chain.base.kind {
                        ExprKind::Call(body) if constructor(chain.base) == Some("BottomSheet") => {
                            Some((body, chain.mods))
                        }
                        _ => None,
                    }
                }
                _ => None,
            },
            _ => None,
        };
        let (views, block, mods) = match bottom_sheet {
            Some((body, mods)) => (
                body.args.iter().map(|a| &a.value).collect(),
                body.trailing.as_deref().map(|c| c.body.as_slice()),
                mods,
            ),
            None => (Vec::new(), Some(closure.body.as_slice()), Vec::new()),
        };
        let mut sheet = Self {
            open: &open.value,
            views,
            block,
            label: None,
            on_dismiss: None,
            related: None,
            beside: None,
            on_dismissed: None,
            detached: None,
            drag_indicator: Chosen::Token("visible"),
            corner_radius: None,
            bleed: None,
            keyboard_avoiding: None,
            id: None,
            material: None,
            glass_id: None,
            glass_transition: None,
            background: None,
            backdrop: None,
            sizing: Chosen::Token("content"),
            scrollable: None,
            max_height_ratio: None,
            detents: Vec::new(),
            detents_value: None,
            detent_selection: None,
        };
        match options {
            [] => {}
            [options] => {
                let ExprKind::Record(fields) = &options.value.kind else {
                    return Err(
                        "native sheet options must name their title, related, beside and onDismiss".into()
                    );
                };
                for field in fields {
                    let RecordEntry::Field { key, value } = field else {
                        return Err("spread options in a native sheet".into());
                    };
                    match key.name.as_str() {
                        "title" => sheet.label = Some(value),
                        "related" => sheet.related = Some(value),
                        "beside" => sheet.beside = Some(value),
                        "onDismiss" => sheet.on_dismiss = Some(value),
                        name => return Err(format!("native sheet option `{name}`")),
                    }
                }
            }
            _ => return Err("extra arguments to a native sheet".into()),
        }
        for (name, modifier, _) in mods {
            let first = modifier.args.first().map(|a| &a.value);
            match name.name.as_str() {
                "glassID" => {
                    let [id, namespace] = modifier.args.as_slice() else {
                        return Err("glassID requires an ID and a namespace".into());
                    };
                    sheet.glass_id = Some((&id.value, &namespace.value));
                }
                "glassTransition" => {
                    let tokens = [("matchedGeometry", "matchedGeometry"), ("materialize", "materialize")];
                    let first = first.ok_or("a glass sheet transition with no value")?;
                    sheet.glass_transition = Some(Chosen::parse(first, &tokens, "a glass sheet transition")?);
                }
                "label" => sheet.label = first,
                "onDismissed" => sheet.on_dismissed = Some(modifier),
                "detached" => sheet.detached = Some(first),
                "material" => {
                    let tokens = [("surface", "surface"), ("flat", "flat")];
                    let first = first.ok_or("a native sheet material with no value")?;
                    sheet.material = Some(Chosen::parse(first, &tokens, "a native sheet material")?);
                }
                "dragIndicator" => {
                    let tokens = [
                        ("visible", "visible"),
                        ("hidden", "hidden"),
                        ("handleOnly", "handleOnly"),
                        ("handle-only", "handleOnly"),
                    ];
                    let first = first.ok_or("a native sheet drag indicator with no value")?;
                    sheet.drag_indicator = Chosen::parse(first, &tokens, "a native sheet drag indicator")?;
                }
                "presentationCornerRadius" => sheet.corner_radius = first,
                "presentationBackground" => sheet.background = first,
                "backdrop" => sheet.backdrop = first,
                "bleed" => sheet.bleed = Some(first),
                "keyboardAvoiding" => sheet.keyboard_avoiding = Some(first),
                "id" => sheet.id = first,
                "sizing" => {
                    let tokens = [
                        ("content", "content"),
                        ("fill", "fill"),
                        ("fullScreen", "fullScreen"),
                        ("full-screen", "fullScreen"),
                    ];
                    let first = first.ok_or("a native sheet sizing with no value")?;
                    sheet.sizing = Chosen::parse(first, &tokens, "a native sheet sizing")?;
                }
                "scrollable" => sheet.scrollable = Some(first),
                "maxHeightRatio" => sheet.max_height_ratio = first,
                "presentationDetents" => {
                    let mut positional = modifier.args.iter().filter(|a| a.label.is_none());
                    match positional.next().map(|a| &a.value) {
                        Some(Expr { kind: ExprKind::List(items), .. }) => {
                            sheet.detents = items.iter().map(Detent::parse).collect::<Result<_, _>>()?;
                        }
                        Some(list) => sheet.detents_value = Some(list),
                        None => return Err("`.presentationDetents` with no detents".into()),
                    }
                    for arg in modifier.args.iter().filter(|a| a.label.is_some()) {
                        match arg.label.as_ref().map(|l| l.name.as_str()) {
                            Some("selection") => sheet.detent_selection = Some(&arg.value),
                            Some(other) => {
                                return Err(format!(
                                    "`.presentationDetents(…, {other}:)` on a native target"
                                ));
                            }
                            None => {}
                        }
                    }
                }
                other => return Err(format!("BottomSheet.{other} on a native target")),
            }
        }
        Ok(sheet)
    }
}

fn token(expr: &Expr) -> Option<&str> {
    match &expr.kind {
        ExprKind::ImplicitMember(name) => Some(&name.name),
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(s)] => Some(s),
            _ => None,
        },
        _ => None,
    }
}

/// `.popover($open, Popover { … }.side(.top, .start).sideOffset(.xs))`: what a view presents against itself (the web's `popover.ts`,
/// Compose's `BloomPopover`).
pub(crate) struct PopoverPresentation<'a> {
    /// The binding that presents it, and that a press outside writes false.
    pub presented: &'a Expr,
    /// The popover's children: its arguments, then its trailing block.
    pub views: Vec<&'a Expr>,
    pub block: Option<&'a [Stmt]>,
    /// `top` or `bottom` (the default), written, chosen by a condition or a `FloatingSide` value.
    pub side: Option<Chosen<'a>>,
    /// `start` (the default), `center` or `end`, the same way.
    pub align: Option<Chosen<'a>>,
    pub side_offset: Option<&'a Expr>,
    pub align_offset: Option<&'a Expr>,
    pub label: Option<&'a Expr>,
    /// `.frame(width: 320)` or `.frame(320)`: a width of its own, not the view's.
    pub width: Option<&'a Expr>,
}

impl<'a> PopoverPresentation<'a> {
    pub fn parse(call: &'a Call) -> Result<Self, String> {
        let [presented, popover] = call.args.as_slice() else {
            return Err("a popover needs the binding that presents it and its `Popover`".into());
        };
        let chain = unwind(&popover.value);
        let ExprKind::Call(body) = &chain.base.kind else {
            return Err("a popover's content that is not a `Popover`".into());
        };
        if constructor(chain.base) != Some("Popover") {
            return Err("a popover's content that is not a `Popover`".into());
        }
        let mut out = Self {
            presented: &presented.value,
            views: body.args.iter().map(|a| &a.value).collect(),
            block: body.trailing.as_deref().map(|c| c.body.as_slice()),
            side: None,
            align: None,
            side_offset: None,
            align_offset: None,
            label: None,
            width: None,
        };
        for (name, modifier, _) in chain.mods {
            let first = modifier.args.first().map(|a| &a.value);
            match name.name.as_str() {
                // Never dropped: a token outside its set is refused, and any other expression is the value it holds.
                "side" => {
                    let side = first.ok_or("a popover's `.side` with no side")?;
                    out.side = Some(Chosen::parse(side, &set_tokens("floatingSide"), "a popover's side")?);
                    out.align = match modifier.args.get(1) {
                        Some(a) => Some(Chosen::parse(
                            &a.value,
                            &set_tokens("floatingAlign"),
                            "a popover's alignment",
                        )?),
                        None => None,
                    };
                }
                "sideOffset" => out.side_offset = first,
                "alignOffset" => out.align_offset = first,
                "label" => out.label = first,
                // A test's handle: Compose's popup has no test tag of its own to give it.
                "testID" | "id" => {}
                "frame" => {
                    out.width = match modifier.args.as_slice() {
                        [a] if a.label.is_none() => Some(&a.value),
                        args => args
                            .iter()
                            .find(|a| a.label.as_ref().is_some_and(|l| l.name == "width"))
                            .map(|a| &a.value),
                    };
                }
                other => return Err(format!("Popover.{other} on a native target")),
            }
        }
        Ok(out)
    }
}
