//! `Icon(.whatsapp.brand)`: a brand's mark in its brand colour ([icons](../../../../docs/icons.mdx)).
//!
//! A glyph follows the theme's ink. A brand's mark (WhatsApp's, Telegram's on a connector's row) may instead be drawn as its own logo
//! is, in the colour Bloom's `runtime/icons/glyphs.txt` gives it (`brand=#25D366`), the same in light and dark: the app asks for it
//! with `.brand` on `Icon`'s glyph, and never writes the colour. The mark's filled form is drawn, with that colour as the icon's
//! foreground: `Icon(.whatsapp.brand)` reads as `Icon(.whatsappFill).foreground(Color(hex: "#25D366"))`, a ternary of marks
//! (`Icon(telegram ? .telegram.brand : .whatsapp.brand)`) as the ternary of both. It is lowered on the parser's tree, before
//! anything else reads it, so the checker, the DOM and the native backends (which emit from the parser's tree) all see the same
//! call, with the same ids in each of their trees. A glyph with no brand colour is B0502; `.brand` on a control's glyph
//! (`.icon(.whatsapp.brand)`), which takes the control's ink, is B0502 in the UI lowering (`bloomui`).

use crate::ast::*;
use crate::diagnostic::Diagnostic;

/// The first id the nodes this lowering adds take (the other lowerings' ranges are `extensions`'). Each node it adds takes an id
/// made from the written expression it stands for (`FIRST_ID + 4 × id + slot`), so the copies of one view the parser keeps (its body
/// and, for a `struct X: View`, its declaration as written) and every tree made from the same source get the same ids.
const FIRST_ID: u32 = u32::MAX / 32 * 29;

/// The help each brand diagnostic names.
pub(crate) const HELP: &str = "a brand's mark (`.whatsapp`, `.telegram`) takes its colour in Bloom's runtime/icons/glyphs.txt (`brand=#RRGGBB`), and `Icon(.whatsapp.brand)` draws it; every other glyph follows the theme's ink (docs/icons.mdx)";

/// A brand's mark (`whatsapp`, `whatsappFill`) in its brand colour, from the set's table (`runtime/icons/glyphs.txt`'s `brand=`): the
/// colour (`#25D366`) and the name of the filled form `Icon(.whatsapp.brand)` draws in it. None for every other glyph.
pub fn brand_glyph(name: &str) -> Option<(&'static str, &'static str)> {
    let brands = crate::icons::BRANDS;
    brands.binary_search_by(|(known, _, _)| (*known).cmp(name)).ok().map(|at| (brands[at].1, brands[at].2))
}

/// Lowers every `Icon(… .brand)` of `file` in place; the B0502 errors of a glyph with no brand colour.
pub fn lower(file: &mut File) -> Vec<Diagnostic> {
    let mut lowering = Lowering { diagnostics: Vec::new() };
    for item in &mut file.items {
        lowering.item(item);
    }
    lowering.diagnostics
}

struct Lowering {
    diagnostics: Vec<Diagnostic>,
}

/// A node standing for the written expression `of`, in its `slot` (0 to 3).
fn derived(of: ExprId, slot: u32, kind: ExprKind, span: Span) -> Expr {
    Expr { id: ExprId(FIRST_ID.saturating_add(of.0.saturating_mul(4)).saturating_add(slot)), kind, span }
}

impl Lowering {
    fn item(&mut self, item: &mut Item) {
        match &mut item.kind {
            ItemKind::Fn(f) => self.block(&mut f.body),
            ItemKind::Const(c) => self.visit(&mut c.value),
            ItemKind::Test(t) => self.block(&mut t.body),
            ItemKind::View(v) => {
                for member in &mut v.members {
                    match member {
                        Member::State(s) => self.visit(&mut s.value),
                        Member::Let(l) => self.visit(&mut l.value),
                        Member::Fn(f) => self.block(&mut f.body),
                        Member::Effect(e) => self.block(&mut e.body),
                        Member::Equal(e) => self.block(&mut e.body),
                    }
                }
                self.block(&mut v.body);
                // A `struct X: View`'s declaration as written, which the Swift backend emits from: the same expressions.
                if let Some(surface) = &mut v.surface {
                    self.members(&mut surface.members);
                }
            }
            ItemKind::Struct(s) => {
                for field in &mut s.fields {
                    if let Some(value) = &mut field.default {
                        self.visit(value);
                    }
                }
                if let Some(surface) = &mut s.surface {
                    self.members(&mut surface.members);
                }
            }
            ItemKind::Enum(e) => self.members(&mut e.members),
            ItemKind::Class(c) => self.members(&mut c.body.members),
            ItemKind::Extension(x) => self.members(&mut x.body.members),
            ItemKind::Alias(_) | ItemKind::Protocol(_) | ItemKind::Extern(_) => {}
        }
    }

    fn members(&mut self, members: &mut [TypeMember]) {
        for member in members {
            match &mut member.kind {
                TypeMemberKind::Stored { value, .. } => {
                    if let Some(value) = value {
                        self.visit(value);
                    }
                }
                TypeMemberKind::Computed { body, setter, .. }
                | TypeMemberKind::Subscript { body, setter, .. } => {
                    self.block(body);
                    if let Some(setter) = setter {
                        self.block(&mut setter.body);
                    }
                }
                TypeMemberKind::Func(f) => self.block(&mut f.body),
                TypeMemberKind::Let(l) => self.visit(&mut l.value),
                TypeMemberKind::Type(item) => self.item(item),
            }
        }
    }

    fn block(&mut self, block: &mut Block) {
        crate::extensions::walk_block(block, &mut |e| self.rewrite(e), &mut |_| {});
    }

    fn visit(&mut self, e: &mut Expr) {
        crate::extensions::walk_expr(e, &mut |e| self.rewrite(e), &mut |_| {});
    }

    /// `Icon(.whatsapp.brand)` as `Icon(.whatsappFill).foreground(Color(hex: "#25D366"))`.
    fn rewrite(&mut self, e: &mut Expr) {
        let ExprKind::Call(call) = &mut e.kind else { return };
        if !matches!(&call.callee.kind, ExprKind::Name(name) if name == "Icon") {
            return;
        }
        let Some(first) = call.args.first_mut().filter(|a| a.label.is_none()) else { return };
        let Some(asked) = self.brand(&first.value) else { return };
        let Some((glyph, colour)) = asked else { return };
        first.value = glyph;
        let (id, span) = (e.id, e.span);
        let icon = std::mem::replace(e, Expr { id, kind: ExprKind::Unit, span });
        let callee =
            derived(id, 0, ExprKind::Field(Box::new(icon), Ident { name: "foreground".into(), span }), span);
        *e = derived(
            id,
            1,
            ExprKind::Call(Call {
                callee: Box::new(callee),
                args: vec![Arg { label: None, spread: false, span: colour.span, value: colour }],
                parens: true,
                trailing: None,
                optional: false,
            }),
            span,
        );
    }

    /// What `Icon`'s glyph asks for: none when it is no brand's mark in its colour; else the glyph it draws (the mark's filled form)
    /// and its colour (`Color(hex: "#25D366")`), or none after reporting a glyph with no brand colour.
    #[allow(clippy::option_option)]
    fn brand(&mut self, value: &Expr) -> Option<Option<(Expr, Expr)>> {
        match &value.kind {
            ExprKind::Field(base, member) if member.name == "brand" => {
                let ExprKind::ImplicitMember(name) = &base.kind else { return None };
                let Some((colour, drawn)) = brand_glyph(&name.name) else {
                    self.diagnostics.push(
                        Diagnostic::error(
                            "B0502",
                            member.span,
                            format!("`.{}` has no brand colour: only a brand's mark draws in one", name.name),
                        )
                        .label("no brand colour")
                        .help(HELP),
                    );
                    return Some(None);
                };
                let (id, span) = (value.id, value.span);
                let glyph = derived(
                    id,
                    0,
                    ExprKind::ImplicitMember(Ident { name: drawn.into(), span: name.span }),
                    span,
                );
                let hex = derived(
                    id,
                    1,
                    ExprKind::Str { parts: vec![StrPart::Text(colour.into())], raw: false },
                    span,
                );
                let callee = derived(id, 2, ExprKind::Name("Color".into()), span);
                let colour = derived(
                    id,
                    3,
                    ExprKind::Call(Call {
                        callee: Box::new(callee),
                        args: vec![Arg {
                            label: Some(Ident { name: "hex".into(), span }),
                            spread: false,
                            value: hex,
                            span,
                        }],
                        parens: true,
                        trailing: None,
                        optional: false,
                    }),
                    span,
                );
                Some(Some((glyph, colour)))
            }
            ExprKind::Paren(inner) => self.brand(inner),
            ExprKind::Ternary(cond, a, b) => match (self.brand(a), self.brand(b)) {
                (None, None) => None,
                (Some(Some((ga, ca))), Some(Some((gb, cb)))) => {
                    let (id, span) = (value.id, value.span);
                    let glyph =
                        derived(id, 0, ExprKind::Ternary(cond.clone(), Box::new(ga), Box::new(gb)), span);
                    let colour =
                        derived(id, 1, ExprKind::Ternary(cond.clone(), Box::new(ca), Box::new(cb)), span);
                    Some(Some((glyph, colour)))
                }
                (Some(None), _) | (_, Some(None)) => Some(None),
                _ => {
                    self.diagnostics.push(
                        Diagnostic::error(
                            "B0502",
                            value.span,
                            "both branches draw a brand's mark in its colour, or neither does",
                        )
                        .label("one branch asks for `.brand`, the other does not")
                        .help(HELP),
                    );
                    Some(None)
                }
            },
            _ => None,
        }
    }
}
