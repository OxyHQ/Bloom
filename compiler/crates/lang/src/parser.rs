//! Recursive descent for items and statements, Pratt for expressions
//! (spec section 3). Errors recover at item, statement and closing-brace
//! boundaries: after one error the parser stays quiet until it resynchronises,
//! so one typo reports one error.

use crate::ast::*;
use crate::diagnostic::Diagnostic;
use crate::lexer::{Kw, P, RawPart, Tok, Token, lex};

/// A `where` clause's requirements of one kind: each type parameter and its type.
type Requirements = Vec<(Ident, TypeExpr)>;

pub fn parse(source: &str) -> (File, Comments, Vec<Diagnostic>) {
    let lexed = crate::lexer::lex_file(source, crate::conditions::mode());
    let mut next_id = 0;
    let mut parser = Parser::new(source, lexed.tokens, &mut next_id);
    parser.diagnostics = lexed.diagnostics;
    let file = parser.file();
    let mut diagnostics = parser.diagnostics;
    diagnostics.extend(deprecations(&parser.deprecated));
    let mut comments = lexed.comments;
    comments.extend(parser.sub_comments);
    comments.sort_by_key(|c| c.span.start);
    (file, Comments { comments }, diagnostics)
}

struct Parser<'s, 'i> {
    source: &'s str,
    tokens: Vec<Token>,
    pos: usize,
    next_id: &'i mut u32,
    diagnostics: Vec<Diagnostic>,
    /// After an error, quiet until the next synchronisation point.
    panicking: bool,
    /// Comments found inside interpolations.
    sub_comments: Vec<Comment>,
    /// Per closure being read, how many `$0`, `$1`… shorthand parameters it uses.
    shorthand: Vec<u32>,
    /// The operand being read starts an expression (no operator to its left): there `await`
    /// covers the operators to its right too, Swift's `await a() + b()`.
    leading: bool,
    /// The 0.x forms 2.0 retires, each with where it first appears and how often.
    deprecated: Vec<(Deprecated, Span, u32)>,
    /// Reading an attribute's arguments: `*` is one (`@available(*, deprecated)`).
    in_attribute: bool,
    /// Inside `extern module "…" { … }`: functions have no body, constants no value.
    in_extern: bool,
}

/// A 0.x form that 2.0 retires; it parses, with one warning per form per file, until
/// `bloomc migrate --from 0.x` no longer needs it.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Deprecated {
    Fn,
    Pub,
    Interpolation,
    Match,
    View,
    Effect,
    Ref,
    Equal,
    SpreadProps,
}

impl Deprecated {
    fn texts(self) -> (&'static str, &'static str) {
        match self {
            Deprecated::Fn => ("`fn`", "write `func` (its parameters are labelled; `_` for none)"),
            Deprecated::Pub => ("`pub`", "write `public`"),
            Deprecated::Interpolation => ("`${…}` interpolation", "write `\\(…)`"),
            Deprecated::Match => ("`match`", "write `switch x { case .a: … }`"),
            Deprecated::View => (
                "`view`/`screen`/`layout` declarations",
                "write `struct X: View { … var body: some View { … } }`",
            ),
            Deprecated::Effect => {
                ("the `effect` member", "use `.task(id:)`, `.onChange(of:)` or `.onAppear` on the body")
            }
            Deprecated::Ref => ("`@ref`", "hold a `class` in `@State`"),
            Deprecated::Equal => ("`equal(old, new)`", "conform to `Equatable` with `static func ==`"),
            Deprecated::SpreadProps => ("`..Props` spread props", "declare the props as stored properties"),
        }
    }
}

/// One warning per retired form the file uses (B0950), at its first use.
fn deprecations(found: &[(Deprecated, Span, u32)]) -> Vec<Diagnostic> {
    found
        .iter()
        .map(|&(form, span, count)| {
            let (what, help) = form.texts();
            let times = if count == 1 { "once".to_string() } else { format!("{count} times") };
            Diagnostic::warning("B0950", span, format!("{what} is Bloom 0.x ({times} in this file)"))
                .label("retired in 2.0")
                .help(format!("{help}, or run `bloomc migrate --from 0.x` on the file"))
                .spec("141-bloomc-migrate---from-0x-20")
        })
        .collect()
}

/// Where an expression is read: a head (`if x {`) never takes a trailing closure.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Ctx {
    Normal,
    Head,
}

fn describe(tok: &Tok) -> String {
    match tok {
        Tok::Ident(name) => format!("`{name}`"),
        Tok::Kw(kw) => format!("`{}`", kw.word()),
        Tok::Int(v) => format!("`{v}`"),
        Tok::Float(v) => format!("`{v}`"),
        Tok::Str { .. } => "a string".into(),
        Tok::P(p) => format!("`{}`", p.text()),
        Tok::Newline => "a line break".into(),
        Tok::Eof => "the end of the file".into(),
    }
}

/// `public`, `internal`, `private`, `fileprivate`.
fn visibility_word(word: &str) -> Option<Visibility> {
    Some(match word {
        "public" | "open" => Visibility::Public,
        "internal" => Visibility::Internal,
        "private" | "fileprivate" => Visibility::Private,
        _ => return None,
    })
}

/// A word that starts a declaration or is one of its modifiers (2.0's contextual keywords).
fn is_decl_word(word: &str) -> bool {
    matches!(
        word,
        "func"
            | "class"
            | "actor"
            | "protocol"
            | "typealias"
            | "extension"
            | "static"
            | "final"
            | "public"
            | "internal"
            | "private"
            | "fileprivate"
            | "open"
            | "mutating"
            | "init"
            | "subscript"
    )
}

/// A contextual word that starts a type's declaration (`struct`, `enum` and `type` are keywords).
fn is_type_decl_word(word: &str) -> bool {
    matches!(word, "class" | "actor" | "protocol" | "typealias")
}

fn is_upper(name: &str) -> bool {
    name.chars().next().is_some_and(|c| c.is_ascii_uppercase())
}

impl<'s, 'i> Parser<'s, 'i> {
    fn new(source: &'s str, tokens: Vec<Token>, next_id: &'i mut u32) -> Self {
        Self {
            source,
            tokens,
            pos: 0,
            next_id,
            diagnostics: Vec::new(),
            panicking: false,
            sub_comments: Vec::new(),
            shorthand: Vec::new(),
            leading: false,
            deprecated: Vec::new(),
            in_attribute: false,
            in_extern: false,
        }
    }

    // ---- tokens -------------------------------------------------------

    fn tok(&self) -> &Tok {
        &self.tokens[self.pos].tok
    }

    fn token(&self) -> &Token {
        &self.tokens[self.pos]
    }

    fn nth(&self, n: usize) -> &Tok {
        &self.tokens[(self.pos + n).min(self.tokens.len() - 1)].tok
    }

    fn span(&self) -> Span {
        self.tokens[self.pos].span
    }

    /// At `[`: whether its `]` is followed by `(` (`[Int]()`, an empty collection of a type).
    fn empty_init_ahead(&self) -> bool {
        let mut depth = 0usize;
        let mut at = self.pos;
        let mut comma = false;
        while at < self.tokens.len() {
            match &self.tokens[at].tok {
                Tok::P(P::Comma) if depth == 1 => comma = true,
                Tok::P(P::LBracket | P::LParen) => depth += 1,
                Tok::P(P::RBracket | P::RParen) => {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                }
                Tok::Eof | Tok::Newline => return false,
                _ => {}
            }
            at += 1;
        }
        // A list is never called: `[…](` is a type's (`[Int](3)` is B0207, the checker's).
        at > self.pos + 1
            && !comma
            && matches!(self.tokens.get(at).map(|t| &t.tok), Some(Tok::P(P::RBracket)))
            && matches!(self.tokens.get(at + 1), Some(t) if matches!(t.tok, Tok::P(P::LParen)) && !t.space_before)
    }

    fn prev_end(&self) -> u32 {
        if self.pos == 0 { 0 } else { self.tokens[self.pos - 1].span.end }
    }

    /// Moves past the current token; its span.
    /// Whether a loop over a block's lines is at the token its last turn started at (it made
    /// no progress); records where this turn starts.
    fn stalled(&mut self, last: &mut usize) -> bool {
        let stuck = self.pos == *last;
        *last = self.pos;
        stuck
    }

    fn bump(&mut self) -> Span {
        let token = self.tokens[self.pos].span;
        if self.pos < self.tokens.len() - 1 {
            self.pos += 1;
        }
        token
    }

    fn at(&self, p: P) -> bool {
        matches!(self.tok(), Tok::P(q) if *q == p)
    }

    fn at_kw(&self, kw: Kw) -> bool {
        matches!(self.tok(), Tok::Kw(k) if *k == kw)
    }

    fn eat(&mut self, p: P) -> bool {
        if self.at(p) {
            self.bump();
            true
        } else {
            false
        }
    }

    fn eat_kw(&mut self, kw: Kw) -> bool {
        if self.at_kw(kw) {
            self.bump();
            true
        } else {
            false
        }
    }

    fn skip_newlines(&mut self) {
        while matches!(self.tok(), Tok::Newline) || self.at(P::Semi) {
            self.bump();
        }
    }

    /// Whether the next token after any line breaks is `kw` (an `else` on
    /// the line after `}`).
    fn next_line_is(&self, kw: Kw) -> bool {
        let mut at = self.pos;
        while matches!(self.tokens[at].tok, Tok::Newline) {
            at += 1;
        }
        matches!(self.tokens[at].tok, Tok::Kw(k) if k == kw)
    }

    fn id(&mut self) -> ExprId {
        let id = ExprId(*self.next_id);
        *self.next_id += 1;
        id
    }

    fn expr_node(&mut self, kind: ExprKind, span: Span) -> Expr {
        Expr { id: self.id(), kind, span }
    }

    // ---- errors -------------------------------------------------------

    fn error(&mut self, diagnostic: Diagnostic) {
        if !self.panicking {
            self.diagnostics.push(diagnostic);
        }
        self.panicking = true;
    }

    /// A tuple's labels: every element's, or none (B0101 for some).
    fn tuple_labels(&mut self, labels: Vec<Ident>, items: usize, span: Span) -> Vec<Ident> {
        if labels.is_empty() || labels.len() == items {
            return labels;
        }
        self.error(
            Diagnostic::error("B0101", span, "label every element of this tuple, or none")
                .label(format!("{} of {items} elements are labelled", labels.len()))
                .help("label every element (`(min: a, max: b)`) or none (`(a, b)`)")
                .spec("41-the-types"),
        );
        Vec::new()
    }

    fn unexpected(&mut self, expected: &str) {
        let found = describe(self.tok());
        let span = self.span();
        let mut diagnostic = Diagnostic::error("B0101", span, format!("expected {expected}, found {found}"))
            .label(format!("expected {expected} here"))
            .spec("3-grammar-ebnf");
        if let Tok::Ident(name) = self.tok()
            && let Some(kw) = keyword_typo(name)
        {
            diagnostic = diagnostic.help(format!("write `{kw}`")).fix(span, kw);
        }
        self.error(diagnostic);
    }

    fn expect(&mut self, p: P, expected: &str) -> Option<Span> {
        if self.at(p) {
            Some(self.bump())
        } else {
            self.unexpected(expected);
            None
        }
    }

    /// The closing delimiter of `open` at `open_span`.
    fn expect_close(&mut self, close: P, open_span: Span) -> bool {
        self.skip_newlines_if(close == P::RBrace);
        if self.eat(close) {
            return true;
        }
        let found = describe(self.tok());
        let span = self.span();
        let open = match close {
            P::RParen => "(",
            P::RBracket => "[",
            _ => "{",
        };
        self.error(
            Diagnostic::error("B0104", span, format!("expected `{}`, found {found}", close.text()))
                .label(format!("expected `{}` here", close.text()))
                .with_label(open_span, format!("to close this `{open}`"))
                .help("close it where it ends")
                .spec("3-grammar-ebnf"),
        );
        false
    }

    fn skip_newlines_if(&mut self, yes: bool) {
        if yes {
            self.skip_newlines();
        }
    }

    /// A statement, field or item ends: a line break, `;`, or the `}` that closes its block.
    fn end_line(&mut self) {
        match self.tok() {
            Tok::Newline | Tok::P(P::Semi) => {
                self.skip_newlines();
                self.panicking = false;
            }
            Tok::P(P::RBrace) | Tok::Eof => {}
            _ => {
                let found = describe(self.tok());
                let span = self.span();
                self.error(
                    Diagnostic::error("B0101", span, format!("expected a line break, found {found}"))
                        .label("a new statement starts here")
                        .help("put each statement on its own line, or separate them with `;`")
                        .spec("2-lexical-structure"),
                );
                self.recover_line();
            }
        }
    }

    /// Skips to the end of the line (or the `}` closing the current block),
    /// over balanced brackets.
    /// Whether the current token is the first of its line.
    fn at_line_start(&self) -> bool {
        let start = self.span().start as usize;
        let before = self.prev_end() as usize;
        before == 0 || self.source.get(before.min(start)..start).is_some_and(|between| between.contains('\n'))
    }

    fn recover_line(&mut self) {
        let mut depth = 0usize;
        loop {
            match self.tok() {
                Tok::Eof => break,
                Tok::Newline | Tok::P(P::Semi) if depth == 0 => break,
                // A line that ended in `=` lost its break: a member or statement keyword
                // at the start of a line is where the next one starts.
                Tok::Kw(
                    Kw::Body
                    | Kw::Let
                    | Kw::Var
                    | Kw::Fn
                    | Kw::Async
                    | Kw::Return
                    | Kw::For
                    | Kw::While
                    | Kw::Defer,
                )
                | Tok::P(P::At)
                    if depth == 0 && self.at_line_start() =>
                {
                    break;
                }
                Tok::P(P::LParen | P::LBracket | P::LBrace) => depth += 1,
                Tok::P(P::RParen | P::RBracket) => depth = depth.saturating_sub(1),
                Tok::P(P::RBrace) => {
                    if depth == 0 {
                        break;
                    }
                    depth -= 1;
                }
                _ => {}
            }
            self.bump();
        }
        self.skip_newlines();
        self.panicking = false;
    }

    /// Skips to the `}` closing the braces the parser is in (not past it).
    fn recover_to_close(&mut self) {
        let mut depth = 0usize;
        loop {
            match self.tok() {
                Tok::Eof => break,
                Tok::P(P::LParen | P::LBracket | P::LBrace) => depth += 1,
                Tok::P(P::RParen | P::RBracket) => depth = depth.saturating_sub(1),
                Tok::P(P::RBrace) if depth == 0 => break,
                Tok::P(P::RBrace) => depth -= 1,
                _ => {}
            }
            self.bump();
        }
    }

    /// Skips to the next item keyword at the start of a line.
    fn recover_item(&mut self) {
        let mut depth = 0usize;
        loop {
            match self.tok() {
                Tok::Eof => break,
                Tok::P(P::LParen | P::LBracket | P::LBrace) => depth += 1,
                Tok::P(P::RParen | P::RBracket | P::RBrace) => depth = depth.saturating_sub(1),
                Tok::Newline if depth == 0 => {
                    self.bump();
                    if matches!(
                        self.tok(),
                        Tok::Kw(
                            Kw::Pub
                                | Kw::Struct
                                | Kw::Enum
                                | Kw::Fn
                                | Kw::Async
                                | Kw::View
                                | Kw::Screen
                                | Kw::Layout
                                | Kw::Type
                                | Kw::Let
                                | Kw::Import
                        )
                    ) {
                        break;
                    }
                    continue;
                }
                _ => {}
            }
            self.bump();
        }
        self.panicking = false;
    }

    fn ident(&mut self, what: &str) -> Ident {
        if let Tok::Ident(name) = self.tok() {
            let ident = Ident { name: name.clone(), span: self.span() };
            self.bump();
            return ident;
        }
        if let Tok::Kw(kw) = self.tok() {
            let word = kw.word();
            let span = self.span();
            self.error(
                Diagnostic::error("B0101", span, format!("`{word}` is a keyword, not a name"))
                    .label(format!("expected {what}"))
                    .help(format!("rename it (`{word}Value`)"))
                    .spec("2-lexical-structure"),
            );
            self.bump();
            return Ident { name: word.to_string(), span };
        }
        self.unexpected(what);
        Ident { name: String::new(), span: Span::new(self.prev_end(), self.prev_end()) }
    }

    /// A type's name, qualified when nested (`Locale.HourCycle`): its parts joined by `.`, its
    /// span all of them.
    fn type_name(&mut self, what: &str) -> Ident {
        let mut name = self.ident(what);
        while self.at(P::Dot)
            && !self.token().space_before
            && matches!(self.nth(1), Tok::Ident(n) if is_upper(n))
            && !self.tokens[(self.pos + 1).min(self.tokens.len() - 1)].space_before
        {
            self.bump();
            let part = self.ident(what);
            name.name = format!("{}.{}", name.name, part.name);
            name.span = name.span.to(part.span);
        }
        name
    }

    /// A name where keywords are names too: argument labels, members after `.`.
    /// A name that may be a keyword which never starts an expression (`type`, `body`,
    /// `view`, `screen`, `layout`, `from`): a TS API's prop or field keeps its name.
    fn soft_name(&mut self, what: &str) -> Ident {
        if let Tok::Kw(kw) = self.tok()
            && is_soft(*kw)
        {
            return self.name_or_keyword(what);
        }
        self.ident(what)
    }

    /// The keyword at the current token as a name, spelled as written (`nil` is `none`'s other
    /// spelling, never renamed to it in a name: `{ nil: Int }` has a field `nil`).
    fn keyword_text(&self, kw: Kw) -> String {
        let span = self.span();
        match self.source.get(span.start as usize..span.end as usize) {
            Some("nil") => "nil".to_string(),
            _ => kw.word().to_string(),
        }
    }

    fn name_or_keyword(&mut self, what: &str) -> Ident {
        if let Tok::Kw(kw) = self.tok() {
            let ident = Ident { name: self.keyword_text(*kw), span: self.span() };
            self.bump();
            return ident;
        }
        self.ident(what)
    }

    // ---- file and items -----------------------------------------------

    fn file(&mut self) -> File {
        let mut imports = Vec::new();
        let mut items = Vec::new();
        self.skip_newlines();
        while !matches!(self.tok(), Tok::Eof) {
            let before = self.pos;
            if self.at_kw(Kw::Import) {
                if let Some(import) = self.import() {
                    imports.push(import);
                }
            } else if matches!(self.tok(), Tok::Ident(word) if word == "public")
                && matches!(self.nth(1), Tok::Kw(Kw::Import))
            {
                // `public import { X } from "./M"`: a re-export.
                let start = self.bump();
                if let Some(mut import) = self.import() {
                    import.public = true;
                    import.span = start.to(import.span);
                    if matches!(import.kind, ImportKind::Named(_)) {
                        imports.push(import);
                    } else {
                        self.error(
                            Diagnostic::error(
                                "B0106",
                                import.span,
                                "a `public import` names what it re-exports",
                            )
                            .label("not `{ names }`")
                            .help("write `public import { X, Y as Z } from \"./M\"`")
                            .spec("10-modules-and-interop"),
                        );
                    }
                }
            } else if let Some(item) = self.item() {
                items.push(item);
            }
            if self.panicking {
                self.recover_item();
            } else {
                self.end_line();
                if self.panicking {
                    self.recover_item();
                }
            }
            if self.pos == before {
                self.bump();
            }
            self.skip_newlines();
        }
        File { imports, items, span: Span::new(0, self.source.len() as u32) }
    }

    fn import(&mut self) -> Option<Import> {
        let start = self.bump();
        // `import lazy { X } from "./X"`: views loaded when first drawn.
        let lazy = matches!(self.tok(), Tok::Ident(word) if word == "lazy")
            && matches!(self.nth(1), Tok::P(P::LBrace));
        if lazy {
            self.bump();
        }
        // `import Bloom`, `import Mention.Posts`: a module by name (2.0).
        if matches!(self.tok(), Tok::Ident(_)) && !matches!(self.nth(1), Tok::Kw(Kw::From) | Tok::P(P::Comma))
        {
            let mut path = vec![self.ident("a module name")];
            while self.at(P::Dot) && matches!(self.nth(1), Tok::Ident(_)) {
                self.bump();
                path.push(self.ident("a module name"));
            }
            let source_span = path[0].span.to(path[path.len() - 1].span);
            let source = path.iter().map(|segment| segment.name.as_str()).collect::<Vec<_>>().join(".");
            return Some(Import {
                kind: ImportKind::Module(path),
                lazy: false,
                source,
                source_span,
                span: start.to(source_span),
                public: false,
            });
        }
        let kind = if self.eat(P::Star) {
            if !self.eat_kw(Kw::As) {
                self.unexpected("`as` (`import * as name from \"…\"`)");
                return None;
            }
            ImportKind::Namespace(self.ident("a module name"))
        } else {
            let open = self.expect(P::LBrace, "`{` and the names to import")?;
            let mut specs = Vec::new();
            loop {
                self.skip_newlines();
                if self.at(P::RBrace) {
                    break;
                }
                let spec_start = self.span();
                let type_only = matches!(self.tok(), Tok::Kw(Kw::Type))
                    && !matches!(self.nth(1), Tok::P(P::Comma | P::RBrace) | Tok::Kw(Kw::As));
                if type_only {
                    self.bump();
                }
                let name = self.name_or_keyword("a name to import");
                let alias = if self.eat_kw(Kw::As) { Some(self.ident("the local name")) } else { None };
                specs.push(ImportSpec {
                    type_only,
                    name,
                    alias,
                    span: spec_start.to(Span::new(self.prev_end(), self.prev_end())),
                });
                self.skip_newlines();
                if !self.eat(P::Comma) {
                    break;
                }
            }
            if !self.expect_close(P::RBrace, open) {
                return None;
            }
            ImportKind::Named(specs)
        };
        if !self.eat_kw(Kw::From) {
            self.unexpected("`from` and the module path");
            return None;
        }
        let (source, source_span) = match self.tok().clone() {
            Tok::Str { parts, .. } => {
                let span = self.bump();
                let text = parts
                    .iter()
                    .map(|part| match part {
                        RawPart::Text(text) => text.as_str(),
                        RawPart::Interp(_) => "",
                    })
                    .collect::<String>();
                (text, span)
            }
            _ => {
                self.unexpected("the module path, as a string");
                return None;
            }
        };
        Some(Import { kind, lazy, source, source_span, span: start.to(source_span), public: false })
    }

    /// The attributes and modifiers before a declaration: `@Observable public final`,
    /// `public private(set)`, `static`, 0.x `pub` and `pub default`.
    fn modifiers(&mut self) -> (Visibility, Modifiers) {
        let mut visibility = Visibility::Internal;
        let mut modifiers = Modifiers::default();
        loop {
            match self.tok().clone() {
                Tok::P(P::At) if matches!(self.nth(1), Tok::Ident(n) if is_upper(n) || matches!(n.as_str(), "extern" | "worker" | "jsOptions" | "jsNull" | "jsTag" | "jsClass" | "available" | "propertyWrapper" | "unknownCase" | "discriminator" | "rest" | "reuse" | "query")) =>
                {
                    let start = self.bump();
                    let name = self.ident("an attribute");
                    let args = if self.at(P::LParen) && !self.token().space_before {
                        self.in_attribute = true;
                        let args = self.args().0;
                        self.in_attribute = false;
                        args
                    } else {
                        Vec::new()
                    };
                    let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                    modifiers.attrs.push(Attr { name, args, span });
                    self.skip_newlines();
                }
                Tok::Kw(Kw::Pub) => {
                    let span = self.bump();
                    self.deprecate(Deprecated::Pub, span);
                    visibility = Visibility::Public;
                    modifiers.visibility_span = Some(span);
                    if self.at_kw(Kw::Default) {
                        let end = self.bump();
                        visibility = Visibility::PubDefault;
                        modifiers.visibility_span = Some(span.to(end));
                    }
                }
                Tok::Ident(word) if visibility_word(&word).is_some() && self.modifier_follows() => {
                    let level = visibility_word(&word).expect("a visibility");
                    let span = self.bump();
                    // `private(set)`: who may assign, after who may read.
                    if self.at(P::LParen)
                        && matches!(self.nth(1), Tok::Ident(n) if n == "set")
                        && matches!(self.nth(2), Tok::P(P::RParen))
                    {
                        self.bump();
                        self.bump();
                        let end = self.bump();
                        modifiers.setter = Some((level, span.to(end)));
                    } else {
                        visibility = level;
                        modifiers.visibility_span = Some(span);
                    }
                }
                Tok::Ident(word) if word == "static" && self.modifier_follows() => {
                    self.bump();
                    modifiers.is_static = true;
                }
                Tok::Ident(word) if word == "final" && self.modifier_follows() => {
                    self.bump();
                    modifiers.is_final = true;
                }
                Tok::Ident(word) if word == "mutating" && self.modifier_follows() => {
                    self.bump();
                    modifiers.is_mutating = true;
                }
                // `lazy var total: Int = …` (Swift's).
                Tok::Ident(word) if word == "lazy" && matches!(self.nth(1), Tok::Kw(Kw::Var)) => {
                    self.bump();
                    modifiers.is_lazy = true;
                }
                // `static prefix func - (a: Self) -> Self` (Swift's prefix operator).
                Tok::Ident(word)
                    if word == "prefix" && matches!(self.nth(1), Tok::Ident(f) if f == "func") =>
                {
                    self.bump();
                    modifiers.is_prefix = true;
                }
                _ => break,
            }
        }
        (visibility, modifiers)
    }

    /// After a modifier word: a declaration (or another modifier), not a value named so.
    fn modifier_follows(&self) -> bool {
        match self.nth(1) {
            Tok::Kw(_) => true,
            Tok::P(P::LParen) => matches!(self.nth(2), Tok::Ident(n) if n == "set"),
            Tok::Ident(n) => {
                is_decl_word(n)
                    || (n == "prefix" && matches!(self.nth(2), Tok::Ident(f) if f == "func"))
                    || (n == "lazy" && matches!(self.nth(2), Tok::Kw(Kw::Var)))
            }
            _ => false,
        }
    }

    fn item(&mut self) -> Option<Item> {
        let start = self.span();
        let (visibility, modifiers) = self.modifiers();
        let kind = match self.tok() {
            Tok::Kw(Kw::Struct | Kw::Enum | Kw::Type) => self.type_decl()?,
            Tok::Ident(word) if is_type_decl_word(word) && matches!(self.nth(1), Tok::Ident(_)) => {
                let observable = modifiers.attrs.iter().any(|a| a.name.name == "Observable");
                self.type_decl_observable(observable)?
            }
            Tok::Kw(Kw::Fn | Kw::Async) => ItemKind::Fn(self.fn_decl()),
            Tok::Ident(word) if word == "func" => ItemKind::Fn(self.fn_decl()),
            Tok::Ident(word) if word == "extern" && !self.in_extern => ItemKind::Extern(self.extern_decl()),
            Tok::Ident(word) if word == "extension" && matches!(self.nth(1), Tok::Ident(_)) => {
                ItemKind::Extension(self.extension_decl())
            }
            Tok::Ident(word) if word == "test" && *self.nth(1) == Tok::P(P::LParen) => {
                ItemKind::Test(self.test_decl())
            }
            Tok::Kw(Kw::View | Kw::Screen | Kw::Layout) => ItemKind::View(self.view_decl()),
            Tok::Kw(Kw::Let) => ItemKind::Const(self.const_decl()),
            // `private var x: T = v` (2.0): the file's own mutable value (a registry callback).
            Tok::Kw(Kw::Var) if visibility == Visibility::Private => {
                let mut decl = self.const_decl();
                decl.mutable = true;
                ItemKind::Const(decl)
            }
            Tok::Kw(Kw::Var) => {
                let span = self.span();
                self.error(
                    Diagnostic::error("B0106", span, "a module has no `var`")
                        .label("module-level values are constants")
                        .help("write `let`, or `private var` for the file's own mutable value; shared state lives in bloom-data stores")
                        .fix(span, "let")
                        .spec("10-modules-and-interop"),
                );
                return None;
            }
            _ => {
                let found = describe(self.tok());
                let span = self.span();
                // `export { default } from "./Feed.web"` (TS's re-export): Bloom's `public import`.
                let reexport = matches!(self.tok(), Tok::Ident(name) if name == "export")
                    && matches!(self.nth(1), Tok::P(P::LBrace));
                let typo = match self.tok() {
                    Tok::Ident(name) if !reexport => keyword_typo(name),
                    _ => None,
                };
                let mut diagnostic =
                    Diagnostic::error("B0106", span, format!("expected an item, found {found}"))
                        .label(
                            "a module holds imports, structs, enums, types, fns, views and `let` constants",
                        )
                        .spec("3-grammar-ebnf");
                if let Some(kw) = typo {
                    diagnostic = diagnostic.help(format!("write `{kw}`")).fix(span, kw);
                } else if reexport {
                    diagnostic = diagnostic
                        .help("a re-export is a `public import`: `public import { default } from \"./Feed.web\"`")
                        .fix(span, "public import")
                        .spec("10-modules-and-interop");
                }
                self.error(diagnostic);
                return None;
            }
        };
        Some(Item {
            visibility,
            modifiers,
            kind,
            span: start.to(Span::new(self.prev_end(), self.prev_end())),
        })
    }

    /// A type's declaration: `struct`, `enum`, `class`, `actor`, `protocol`, `typealias` (and
    /// 0.x's `type`), at the top level or nested in another type (`TypeMemberKind::Type`).
    fn type_decl(&mut self) -> Option<ItemKind> {
        self.type_decl_observable(false)
    }

    fn type_decl_observable(&mut self, observable: bool) -> Option<ItemKind> {
        Some(match self.tok().clone() {
            Tok::Kw(Kw::Struct) => self.struct_item(),
            Tok::Kw(Kw::Enum) => ItemKind::Enum(self.enum_decl()),
            // `type X = T` (0.x): Swift spells it `typealias`.
            Tok::Kw(Kw::Type) => {
                let span = self.span();
                self.diagnostics.push(
                    Diagnostic::warning("B0951", span, "`type` is deprecated: write `typealias`")
                        .label("Swift's spelling of an alias is `typealias`")
                        .help("write `typealias X = T` (`bloom fmt --fix` rewrites it)")
                        .fix(span, "typealias")
                        .spec("41-the-types"),
                );
                ItemKind::Alias(self.alias_decl())
            }
            Tok::Ident(word) => match word.as_str() {
                "typealias" => ItemKind::Alias(self.alias_decl()),
                "class" => ItemKind::Class(self.class_decl(observable)),
                // `actor Name { … }`: a class whose methods are serialised (see `extensions`).
                "actor" => {
                    let mut actor = self.class_decl(false);
                    actor.actor = true;
                    ItemKind::Class(actor)
                }
                "protocol" => ItemKind::Protocol(self.protocol_decl()),
                _ => return None,
            },
            _ => return None,
        })
    }

    fn generics(&mut self) -> Vec<Ident> {
        let mut generics = Vec::new();
        if self.eat(P::Lt) {
            loop {
                generics.push(self.ident("a type parameter"));
                if !self.eat(P::Comma) {
                    break;
                }
            }
            self.expect(P::Gt, "`>` to close the type parameters");
        }
        generics
    }

    /// `struct X { a: Int = 0 }` (0.x fields), or 2.0's `struct X: P { let a: Int; func f() … }`.
    /// A struct that conforms to `View` (or `Screen`, `Layout`) is a view.
    fn struct_item(&mut self) -> ItemKind {
        let keyword = self.bump();
        let name = self.ident("the struct's name");
        // `<T: ProfileGridEntry>` and `where T: P`: a generic view's constraints.
        let (generics, mut constraints) = self.constrained_generics();
        let conformances = self.conformances();
        constraints.extend(self.where_clause());
        let mut fields = Vec::new();
        let mut members = Vec::new();
        let body_start = self.span();
        if let Some(open) = self.expect(P::LBrace, "`{` and the struct's members") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                let start = self.span();
                // 0.x: `name: Type = default`.
                if matches!(self.tok(), Tok::Ident(_) | Tok::Kw(_))
                    && matches!(self.nth(1), Tok::P(P::Colon))
                    && !matches!(self.tok(), Tok::Kw(Kw::Let | Kw::Var))
                {
                    let field_name = self.name_or_keyword("a field name");
                    self.bump();
                    let ty = self.type_expr();
                    let default = if self.eat(P::Eq) { Some(self.expr(Ctx::Normal)) } else { None };
                    fields.push(Field {
                        name: field_name,
                        ty,
                        default,
                        span: start.to(Span::new(self.prev_end(), self.prev_end())),
                    });
                } else if let Some(member) = self.type_member() {
                    members.push(member);
                }
                self.eat(P::Comma);
                self.member_end();
                self.skip_newlines();
            }
            self.expect_close(P::RBrace, open);
        }
        if members.is_empty() && conformances.is_empty() {
            return ItemKind::Struct(StructDecl { name, generics, constraints, fields, surface: None });
        }
        let surface = TypeBody {
            conformances,
            members,
            span: body_start.to(Span::new(self.prev_end(), self.prev_end())),
        };
        let view_kind = surface.conformances.iter().find_map(|c| match &c.kind {
            TypeKind::Named { name, .. } => match name.name.as_str() {
                "View" => Some(ViewKind::View),
                "Screen" => Some(ViewKind::Screen),
                "Layout" => Some(ViewKind::Layout),
                "MenuActions" => Some(ViewKind::MenuActions),
                "MenuContent" => Some(ViewKind::MenuContent),
                "ViewModifier" => Some(ViewKind::Modifier),
                _ => None,
            },
            _ => None,
        });
        if let Some(kind) = view_kind {
            let mut view = self.lower_view(kind, keyword, name, surface);
            view.generics = generics;
            view.constraints = constraints;
            return ItemKind::View(view);
        }
        // A data struct: its stored properties are its fields. A `static let` is the type's,
        // not a field (`crate::extensions` lowers it to `T$$name`), so never a constructor
        // argument nor a Codable key.
        for member in &surface.members {
            match &member.kind {
                TypeMemberKind::Stored { .. } if member.modifiers.is_static => {}
                // `@Clamped var level = 5`: its storage `_level` is the field
                // (`extensions::wrapped_members`).
                TypeMemberKind::Stored { .. } if crate::extensions::is_wrapped(&member.modifiers) => {}
                TypeMemberKind::Stored { name, ty: Some(ty), value, .. } => fields.push(Field {
                    name: name.clone(),
                    ty: ty.clone(),
                    default: value.clone(),
                    span: member.span,
                }),
                // `var count = 0` (Swift's): a literal's type is the field's.
                TypeMemberKind::Stored { name, ty: None, value: Some(value), .. }
                    if let Some(ty) = crate::extensions::literal_type(value) =>
                {
                    fields.push(Field {
                        name: name.clone(),
                        ty,
                        default: Some(value.clone()),
                        span: member.span,
                    })
                }
                // `var title = "Untitled".uppercased()`: the type its default has, the checker's to
                // infer (`INFERRED_TYPE`).
                TypeMemberKind::Stored { name, ty: None, value: Some(value), .. } => fields.push(Field {
                    name: name.clone(),
                    ty: TypeExpr {
                        kind: TypeKind::Named {
                            name: Ident { name: INFERRED_TYPE.into(), span: name.span },
                            args: Vec::new(),
                            split: Vec::new(),
                        },
                        span: name.span,
                    },
                    default: Some(value.clone()),
                    span: member.span,
                }),
                TypeMemberKind::Stored { name, ty: None, value, .. } => {
                    let why = if value.is_some() {
                        "its value is not a literal or an initializer (`[T]()`, `T(…)`)"
                    } else {
                        "expected `:` and a type"
                    };
                    self.error(
                        Diagnostic::error(
                            "B0101",
                            name.span,
                            format!("stored property `{}` needs a type", name.name),
                        )
                        .help(format!("write `var {}: T = …`", name.name))
                        .label(why)
                        .spec("44-structs"),
                    )
                }
                // Methods and computed properties are lowered to functions with the
                // struct's own, nested types to items of their own (`crate::extensions`).
                TypeMemberKind::Func(_)
                | TypeMemberKind::Computed { .. }
                | TypeMemberKind::Subscript { .. }
                | TypeMemberKind::Type(_) => {}
                TypeMemberKind::Let(l) => self.error(
                    Diagnostic::error("B0106", l.span, "a struct's stored properties are named")
                        .label("a destructuring `let` is a view's, computed each render")
                        .help("name the stored property: `let x: T`")
                        .spec("44-structs"),
                ),
            }
        }
        ItemKind::Struct(StructDecl { name, generics, constraints, fields, surface: Some(Box::new(surface)) })
    }

    /// A 2.0 member: `[@Attr] [modifiers] let|var name[: T][ = v]`, `var name: T { … }`, or a
    /// `func` / `init`.
    fn type_member(&mut self) -> Option<TypeMember> {
        let start = self.span();
        let (visibility, modifiers) = self.modifiers();
        let kind = match self.tok() {
            // A nested type (`struct Locale { enum HourCycle { … } }`), Swift's: `Locale.HourCycle`.
            Tok::Kw(Kw::Struct | Kw::Enum | Kw::Type) => self.nested_type(start, visibility, &modifiers)?,
            Tok::Ident(word) if is_type_decl_word(word) && matches!(self.nth(1), Tok::Ident(_)) => {
                self.nested_type(start, visibility, &modifiers)?
            }
            Tok::Kw(Kw::Let) if matches!(self.nth(1), Tok::P(P::LBrace | P::LParen)) => {
                TypeMemberKind::Let(self.let_stmt())
            }
            Tok::Kw(Kw::Let | Kw::Var) => {
                let mutable = self.at_kw(Kw::Var);
                self.bump();
                let name = self.name_or_keyword("the property's name");
                let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
                if let Some(ty) = ty.clone().filter(|_| mutable && self.at(P::LBrace) && !self.at_observers())
                {
                    let (body, setter) = self.accessors();
                    TypeMemberKind::Computed { name, ty, body, setter }
                } else {
                    let value = if self.eat(P::Eq) { Some(self.expr(Ctx::Normal)) } else { None };
                    let observers = self.at_observers().then(|| Box::new(self.observers(mutable)));
                    TypeMemberKind::Stored { mutable, name, ty, value, observers }
                }
            }
            Tok::Ident(word) if word == "subscript" && matches!(self.nth(1), Tok::P(P::LParen)) => {
                let at = self.bump();
                let params = self.params();
                self.expect(P::Arrow, "`->` and the subscript's type");
                let ret = self.type_expr();
                let (body, setter) = self.accessors();
                let span = at.to(Span::new(self.prev_end(), self.prev_end()));
                TypeMemberKind::Subscript { params, ret, body, setter, span }
            }
            Tok::Kw(Kw::Fn | Kw::Async) => TypeMemberKind::Func(self.fn_decl()),
            Tok::Ident(word) if word == "func" => TypeMemberKind::Func(self.fn_decl()),
            // `init?(…)` (Swift's failable init): it gives `Self?`, `return none` failing.
            Tok::Ident(word) if word == "init" && matches!(self.nth(1), Tok::P(P::LParen | P::Question)) => {
                let init_start = self.span();
                let name = self.ident("`init`");
                let failable = self.at(P::Question).then(|| self.bump());
                let params = self.params();
                let throws = self.throws_clause();
                let body = self.block();
                TypeMemberKind::Func(FnDecl {
                    is_async: false,
                    func: true,
                    name,
                    generics: Vec::new(),
                    constraints: Vec::new(),
                    same_types: Vec::new(),
                    params,
                    throws,
                    ret: failable.map(|at| TypeExpr {
                        kind: TypeKind::Optional(Box::new(TypeExpr {
                            kind: TypeKind::Named {
                                name: Ident { name: "Self".into(), span: at },
                                args: Vec::new(),
                                split: Vec::new(),
                            },
                            span: at,
                        })),
                        span: at,
                    }),
                    span: init_start.to(body.span),
                    body,
                })
            }
            _ => {
                let found = describe(self.tok());
                let span = self.span();
                self.error(
                    Diagnostic::error("B0106", span, format!("expected a member, found {found}"))
                        .label("a type holds `let`/`var` properties, `var body`, `func`s and `init`")
                        .help("declare a `let`/`var` property, a `func`, an `init` or `var body`")
                        .spec("44-structs"),
                );
                return None;
            }
        };
        Some(TypeMember {
            visibility,
            modifiers,
            kind,
            span: start.to(Span::new(self.prev_end(), self.prev_end())),
        })
    }

    /// Whether a `{` ahead opens a stored property's observers (`{ willSet … }`, `{ didSet … }`).
    fn at_observers(&self) -> bool {
        if !self.at(P::LBrace) {
            return false;
        }
        let mut at = 1;
        while matches!(self.nth(at), Tok::Newline) {
            at += 1;
        }
        matches!(self.nth(at), Tok::Ident(w) if w == "willSet" || w == "didSet")
            && matches!(self.nth(at + 1), Tok::P(P::LBrace | P::LParen))
    }

    /// A stored property's `{ willSet(name) { … } didSet(name) { … } }` (each optional, once).
    fn observers(&mut self, mutable: bool) -> Observers {
        let open = self.bump();
        let mut will_set: Option<Setter> = None;
        let mut did_set: Option<Setter> = None;
        loop {
            self.skip_newlines();
            let which = match self.tok() {
                Tok::Ident(w) if w == "willSet" && will_set.is_none() => &mut will_set,
                Tok::Ident(w) if w == "didSet" && did_set.is_none() => &mut did_set,
                _ => break,
            };
            let start = self.bump();
            let param = if self.at(P::LParen) {
                let paren = self.bump();
                let name = self.ident("the value's name");
                self.expect_close(P::RParen, paren);
                Some(name)
            } else {
                None
            };
            let body = self.block();
            let span = start.to(body.span);
            *which = Some(Setter { param, body, span });
        }
        self.expect_close(P::RBrace, open);
        let span = open.to(Span::new(self.prev_end(), self.prev_end()));
        if !mutable {
            self.error(
                Diagnostic::error("B0106", span, "a `let` has no observers")
                    .label("it never changes")
                    .help("make it a `var`")
                    .spec("44-structs"),
            );
        }
        Observers { will_set, did_set, span }
    }

    /// A computed property's body: one getter block, or Swift's `{ get { … } set(v) { … } }`.
    fn accessors(&mut self) -> (Block, Option<Setter>) {
        let mut at = 1;
        while matches!(self.nth(at), Tok::Newline) {
            at += 1;
        }
        let accessor = matches!(self.nth(at), Tok::Ident(w) if w == "get" || w == "set")
            && matches!(self.nth(at + 1), Tok::P(P::LBrace | P::LParen));
        if !accessor {
            return (self.block(), None);
        }
        let open = self.bump();
        let mut getter: Option<Block> = None;
        let mut setter: Option<Setter> = None;
        loop {
            self.skip_newlines();
            match self.tok().clone() {
                Tok::Ident(w) if w == "get" && getter.is_none() => {
                    self.bump();
                    getter = Some(self.block());
                }
                Tok::Ident(w) if w == "set" && setter.is_none() => {
                    let start = self.bump();
                    let param = if self.at(P::LParen) {
                        let open = self.bump();
                        let name = self.ident("the new value's name");
                        self.expect_close(P::RParen, open);
                        Some(name)
                    } else {
                        None
                    };
                    let body = self.block();
                    let span = start.to(body.span);
                    setter = Some(Setter { param, body, span });
                }
                _ => break,
            }
        }
        self.expect_close(P::RBrace, open);
        let getter = getter.unwrap_or_else(|| {
            let span = Span::new(open.start, self.prev_end());
            self.error(
                Diagnostic::error("B0101", span, "a computed property with a `set` has a `get`")
                    .label("expected `get { … }`")
                    .help("write its `get { … }` beside the `set { … }`")
                    .spec("44-structs"),
            );
            Block { stmts: Vec::new(), span }
        });
        (getter, setter)
    }

    fn nested_type(
        &mut self,
        start: Span,
        visibility: Visibility,
        modifiers: &Modifiers,
    ) -> Option<TypeMemberKind> {
        let observable = modifiers.attrs.iter().any(|a| a.name.name == "Observable");
        let kind = self.type_decl_observable(observable)?;
        let span = start.to(Span::new(self.prev_end(), self.prev_end()));
        Some(TypeMemberKind::Type(Box::new(Item { visibility, modifiers: modifiers.clone(), kind, span })))
    }

    /// `@Query(…) var x`: a view member reading the data layer (`stdlib/Bloom/Data.bloom`).
    /// `@Query(Post.self, sort: \.createdAt, order: .reverse, filter: { … })` is
    /// `useQuery(Post.store, …)` (a `@Model` type's records), `@Query(Post.self, id: x)` is
    /// `useRecordQuery(Post.store, id: x)` (one of them), and `@Query(source)` is
    /// `useSource(source)` (a `Source`'s records, in its order).
    fn query(&mut self, attr: &Attr, prop: &Ident) -> Option<Expr> {
        let Some(first) = attr.args.first().filter(|a| a.label.is_none()) else {
            self.error(
                Diagnostic::error(
                    "B0101",
                    attr.span,
                    format!("`@Query var {}` names what it reads", prop.name),
                )
                .label("expected `(Model.self)` or `(source)`")
                .help(format!("write `@Query(Post.self, sort: \\.createdAt) var {}: [Post]`", prop.name))
                .spec("73-reactivity-compile-time"),
            );
            return None;
        };
        let span = attr.span;
        let mut args = attr.args.clone();
        let model = match &first.value.kind {
            ExprKind::Field(base, member) if member.name == "self" => Some(base.clone()),
            _ => None,
        };
        let callee = match model {
            Some(base) => {
                let store = Ident { name: "store".into(), span: first.value.span };
                args[0].value = self.expr_node(ExprKind::Field(base, store), first.value.span);
                let one = args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "id"));
                if one { "useRecordQuery" } else { "useQuery" }
            }
            None => "useSource",
        };
        let callee = self.expr_node(ExprKind::Name(callee.into()), attr.name.span);
        Some(self.expr_node(
            ExprKind::Call(Call {
                callee: Box::new(callee),
                args,
                parens: true,
                trailing: None,
                optional: false,
            }),
            span,
        ))
    }

    /// A keyed query's hook call (`stdlib/Bloom/Data.bloom`): `@Query(key: k, …) var x: T = fetch`
    /// is `useKeyedQuery(fetch, key: k, …)` (`useSelectedQuery` with `select:`), `@Query var x: T =
    /// spec` is `useQuerySpec(spec)`, and `@PagedQuery(…) var x: T = fetch` is `usePagedQuery(fetch,
    /// …)`. A fetch closure that leaves out its trailing parameters (the cancellation signal, a
    /// page's) takes them unnamed, as `{ _ in … }` would.
    fn keyed_query(
        &mut self,
        attr: &Attr,
        prop: &Ident,
        value: Option<Expr>,
        paged: bool,
        typed: bool,
    ) -> Option<Expr> {
        let wrapper = if paged { "PagedQuery" } else { "Query" };
        let Some(mut value) = value else {
            self.error(
                Diagnostic::error(
                    "B0101",
                    prop.span,
                    format!("`@{wrapper} var {}` needs its fetch", prop.name),
                )
                .label("expected `= { signal in … }`")
                .help(format!(
                    "write `@{wrapper}(key: [\"{}\"]) private var {}: T = {{ signal in try await … }}`",
                    prop.name, prop.name
                ))
                .spec("12-standard-library-surface-draft"),
            );
            return None;
        };
        let keyed = attr.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "key"));
        if !keyed && (paged || !attr.args.is_empty()) {
            self.error(
                Diagnostic::error(
                    "B0101",
                    attr.span,
                    format!("`@{wrapper}(…)` with a fetch names its `key:`"),
                )
                .label("expected `key: […]`")
                .help(format!(
                    "write `@{wrapper}(key: [\"{}\"], …)`, or `@Query var x: T = spec` for a `QuerySpec`",
                    prop.name
                ))
                .spec("12-standard-library-surface-draft"),
            );
            return None;
        }
        let span = attr.span;
        let (callee, args) = if !keyed {
            ("useQuerySpec", vec![Arg { label: None, spread: false, span: value.span, value }])
        } else {
            // The fetch's parameters past those it names: `{ signal in … }` of a page's fetch is
            // `{ page, signal in … }` only when it names both.
            let wanted = if paged { 2 } else { 1 };
            if let ExprKind::Closure(closure) = &mut value.kind
                && closure.params.len() < wanted
                && !closure.tuple
            {
                while closure.params.len() < wanted {
                    let name = Ident { name: "_".into(), span: closure.span };
                    closure.params.push(ClosureParam { name, ty: None });
                }
            }
            let selected = attr.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "select"));
            let callee = match (paged, selected) {
                (true, _) => "usePagedQuery",
                (false, true) => "useSelectedQuery",
                (false, false) => "useKeyedQuery",
            };
            // A closure is the call's trailing closure (the last function parameter, `_ fetch`),
            // checked after the options, so `initialPage: none` and the declared type give its
            // parameters theirs. A page's fetch with no declared type is the first argument,
            // checked first: its result is the page `nextPage:`'s `lastPage` is
            // (`lastPage.nextCursor`), and the page parameter it passes on (`list(id, pageParam)`)
            // is what `initialPage:` and `nextPage:` give. Another value is the first argument.
            if (typed || !paged)
                && let ExprKind::Closure(closure) = value.kind
            {
                let callee = self.expr_node(ExprKind::Name(callee.into()), attr.name.span);
                let call = Call {
                    callee: Box::new(callee),
                    args: attr.args.clone(),
                    parens: true,
                    trailing: Some(Box::new(closure)),
                    optional: false,
                };
                return Some(self.expr_node(ExprKind::Call(call), span));
            }
            let mut args = vec![Arg { label: None, spread: false, span: value.span, value }];
            args.extend(attr.args.iter().cloned());
            (callee, args)
        };
        let callee = self.expr_node(ExprKind::Name(callee.into()), attr.name.span);
        Some(self.expr_node(
            ExprKind::Call(Call {
                callee: Box::new(callee),
                args,
                parens: true,
                trailing: None,
                optional: false,
            }),
            span,
        ))
    }

    /// `struct X: View { … }` as the view it compiles to: stored `let`s (and `var`s with a
    /// default) are props, `@State` states, `@Environment(\.k)` environment reads, `@Binding`
    /// a prop holding a `Binding<T>`, `func`s members, `static func ==` the memo comparator,
    /// and the effect modifiers on `var body` its effects.
    fn lower_view(&mut self, kind: ViewKind, keyword: Span, name: Ident, surface: TypeBody) -> ViewDecl {
        let mut params = Vec::new();
        let mut members = Vec::new();
        let mut body: Option<(Span, Block)> = None;
        let mut content: Option<Ident> = None;
        for member in &surface.members {
            let attr = member.modifiers.attrs.first();
            let attr_name = attr.map(|a| a.name.name.as_str());
            match &member.kind {
                TypeMemberKind::Stored { mutable, name: prop, ty, value, .. } => match (attr_name, value) {
                    (Some("State"), _) => {
                        let attr = attr.expect("an attribute");
                        let Some(value) = value.clone() else {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    prop.span,
                                    format!("`@State var {}` needs its initial value", prop.name),
                                )
                                .label("expected `= value`")
                                .help(format!("write `@State private var {} = …`", prop.name))
                                .spec("73-reactivity-compile-time"),
                            );
                            continue;
                        };
                        // `@State private var field = ViewRef<TextInputInstance>()`: a host
                        // view's instance, filled by `.ref(field)` (React's `useRef`, one hook
                        // and never a render). It reads as `TextInputInstance?`.
                        if let ExprKind::Call(call) = &value.kind
                            && call.args.is_empty()
                            && call.trailing.is_none()
                            && let ExprKind::TypeApply { name: callee, args } = &call.callee.kind
                            && callee.name == "ViewRef"
                            && let [instance] = args.as_slice()
                        {
                            let span = instance.span;
                            members.push(Member::State(StateDecl {
                                attr: StateAttr::Ref,
                                attr_span: attr.span,
                                name: prop.clone(),
                                ty: Some(TypeExpr {
                                    kind: TypeKind::Optional(Box::new(instance.clone())),
                                    span,
                                }),
                                span: member.span,
                                value: self.expr_node(ExprKind::None, value.span),
                            }));
                            continue;
                        }
                        members.push(Member::State(StateDecl {
                            attr: StateAttr::State,
                            attr_span: attr.span,
                            name: prop.clone(),
                            ty: ty.clone(),
                            span: member.span,
                            value,
                        }));
                    }
                    (Some("Namespace"), _) => {
                        let attr = attr.expect("an attribute");
                        if !*mutable || value.is_some() || ty.is_some() || !attr.args.is_empty() {
                            self.error(Diagnostic::error(
                                "B0101",
                                member.span,
                                "a namespace is declared as `@Namespace var name`",
                            ));
                            continue;
                        }
                        members.push(Member::State(StateDecl {
                            attr: StateAttr::Namespace,
                            attr_span: attr.span,
                            name: prop.clone(),
                            ty: None,
                            span: member.span,
                            value: self.expr_node(ExprKind::Unit, member.span),
                        }));
                    }
                    (Some("Environment"), _) => {
                        let attr = attr.expect("an attribute");
                        let Some(key) = attr.args.first().map(|a| a.value.clone()) else {
                            self.error(
                                Diagnostic::error("B0101", attr.span, "`@Environment` names its key")
                                    .label("expected `(\\.key)`")
                                    .help("write `@Environment(\\.locale) private var locale`")
                                    .spec("74-environment"),
                            );
                            continue;
                        };
                        members.push(Member::State(StateDecl {
                            attr: StateAttr::Env,
                            attr_span: attr.span,
                            name: prop.clone(),
                            ty: ty.clone(),
                            span: member.span,
                            value: key,
                        }));
                    }
                    // `@Spread let avatar: AvatarProps` (2.0): the fields of a struct or TS
                    // interface, each a prop of this view (JSX's `{...props}`, so a caller writes
                    // `AccountAvatar(size: .lg, account: a)`), and their whole value named, to hand
                    // on as is (`Avatar(..avatar)`). 0.x wrote it `..avatar: AvatarProps`.
                    (Some("Spread"), None) => {
                        let Some(ty) = ty.clone() else {
                            self.missing_prop_type(prop);
                            continue;
                        };
                        let TypeKind::Named { name: type_name, .. } = &ty.kind else {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    ty.span,
                                    "`@Spread` takes a struct or an interface",
                                )
                                .label("not a named type")
                                .help(format!("write `@Spread let {}: AvatarProps`", prop.name))
                                .spec("71-a-view"),
                            );
                            continue;
                        };
                        params.push(Param {
                            label: None,
                            name: type_name.clone(),
                            rest: false,
                            spread: true,
                            whole: Some(prop.clone()),
                            inout: false,
                            ty: ty.clone(),
                            default: None,
                            span: member.span,
                        });
                    }
                    // `@Forwarded let ref: ViewRef<VideoViewHandle>?`: the ref a caller's
                    // `.ref(r)` passes, passed on with `.ref(ref)`; never a prop.
                    (Some("Forwarded"), _) => {
                        let attr = attr.expect("an attribute");
                        let target = ty.as_ref().and_then(|t| {
                            let named = match &t.kind {
                                TypeKind::Optional(inner) => inner.as_ref(),
                                _ => t,
                            };
                            match &named.kind {
                                TypeKind::Named { name, args, .. }
                                    if name.name == "ViewRef" && args.len() == 1 =>
                                {
                                    Some(args[0].clone())
                                }
                                _ => None,
                            }
                        });
                        let Some(target) = target else {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    prop.span,
                                    format!("`@Forwarded let {}` is a `ViewRef<…>?`", prop.name),
                                )
                                .label("expected `: ViewRef<Handle>?`")
                                .help(format!(
                                    "write `@Forwarded let {}: ViewRef<TextInputInstance>?`, naming the view it passes the ref on to",
                                    prop.name
                                ))
                                .spec("73-reactivity-compile-time"),
                            );
                            continue;
                        };
                        if let Some(value) = value {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    value.span,
                                    format!("`@Forwarded let {}` takes no value", prop.name),
                                )
                                .label("the caller's `.ref(r)` fills it")
                                .help("remove `= …`")
                                .spec("73-reactivity-compile-time"),
                            );
                        }
                        let span = target.span;
                        members.push(Member::State(StateDecl {
                            attr: StateAttr::Forwarded,
                            attr_span: attr.span,
                            name: prop.clone(),
                            ty: Some(TypeExpr { kind: TypeKind::Optional(Box::new(target)), span }),
                            span: member.span,
                            value: self.expr_node(ExprKind::None, prop.span),
                        }));
                    }
                    (Some("Binding"), _) => {
                        let Some(ty) = ty.clone() else {
                            self.missing_prop_type(prop);
                            continue;
                        };
                        let span = ty.span;
                        let binding = Ident { name: "Binding".into(), span };
                        params.push(Param {
                            label: None,
                            name: prop.clone(),
                            rest: false,
                            spread: false,
                            whole: None,
                            inout: false,
                            ty: TypeExpr {
                                kind: TypeKind::Named { name: binding, args: vec![ty], split: Vec::new() },
                                span,
                            },
                            default: None,
                            span: member.span,
                        });
                    }
                    // `@Query(key: …) var x: T = { signal in … }`, `@Query var x: T = spec` and
                    // `@PagedQuery(key:, initialPage:, nextPage:) var x: Page = { page, signal in … }`:
                    // keyed queries, a hook call in the view.
                    (Some(name @ ("Query" | "PagedQuery")), value)
                        if name == "PagedQuery"
                            || value.is_some()
                            || attr.is_some_and(|a| {
                                a.args.iter().any(|x| x.label.as_ref().is_some_and(|l| l.name == "key"))
                            }) =>
                    {
                        let attr = attr.expect("an attribute").clone();
                        let paged = name == "PagedQuery";
                        let Some(value) = self.keyed_query(&attr, prop, value.clone(), paged, ty.is_some())
                        else {
                            continue;
                        };
                        let ty = ty.clone().map(|inner| {
                            let span = inner.span;
                            let state = if paged { "PagedQueryState" } else { "QueryState" };
                            TypeExpr {
                                kind: TypeKind::Named {
                                    name: Ident { name: state.into(), span },
                                    args: vec![inner],
                                    split: Vec::new(),
                                },
                                span,
                            }
                        });
                        members.push(Member::Let(LetStmt {
                            pattern: Pattern { kind: PatternKind::Bind(prop.clone()), span: prop.span },
                            ty,
                            value,
                            span: member.span,
                            is_async: false,
                        }));
                    }
                    (Some("Query"), None) => {
                        let attr = attr.expect("an attribute").clone();
                        let Some(value) = self.query(&attr, prop) else { continue };
                        members.push(Member::Let(LetStmt {
                            pattern: Pattern { kind: PatternKind::Bind(prop.clone()), span: prop.span },
                            ty: ty.clone(),
                            value,
                            span: member.span,
                            is_async: false,
                        }));
                    }
                    // `@query("screen") let startsAt: String?`: a route screen's value whose name in the address's query is not its own
                    // (a keyword of the language, or no identifier: `file_routes.rs`); a prop like any other.
                    (Some("query"), default) => {
                        let attr = attr.expect("an attribute");
                        let named = match attr.args.as_slice() {
                            [arg] if arg.label.is_none() => match &arg.value.kind {
                                ExprKind::Str { parts, .. } => parts
                                    .iter()
                                    .map(|p| if let StrPart::Text(t) = p { Some(t.as_str()) } else { None })
                                    .collect::<Option<String>>(),
                                _ => None,
                            },
                            _ => None,
                        };
                        if !named.as_deref().is_some_and(crate::file_routes::is_query_name) {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    attr.span,
                                    format!("`@query` names the address's query value `{}` holds", prop.name),
                                )
                                .label("expected `(\"name\")`: its name in the address, a string with no `=`, `&`, `#`, `%`, `?`, `/` or space")
                                .help(format!("write `@query(\"screen\") let {}: String?`", prop.name))
                                .spec("71-a-view"),
                            );
                        }
                        let Some(ty) = ty.clone() else {
                            self.missing_prop_type(prop);
                            continue;
                        };
                        params.push(Param {
                            label: None,
                            name: prop.clone(),
                            rest: false,
                            spread: false,
                            whole: None,
                            inout: false,
                            ty,
                            default: default.clone(),
                            span: member.span,
                        });
                    }
                    (Some(other), _) => {
                        let attr = attr.expect("an attribute");
                        // A user's `@propertyWrapper` on a view's property is not yet (Swift's
                        // `DynamicProperty`): the view's state is its built-in wrappers'.
                        self.error(
                            Diagnostic::error(
                                "B0106",
                                attr.span,
                                format!("`@{other}` wraps no view's property yet"),
                            )
                            .label(
                                "a view's properties take `@State`, `@Binding`, `@Environment`, `@Query` or `@PagedQuery`",
                            )
                            .help("keep the value in a `@State var`, or in a model the view reads")
                            .spec("73-reactivity-compile-time"),
                        );
                    }
                    // `let x = v`: a constant, computed per render.
                    (None, Some(value)) if !mutable => members.push(Member::Let(LetStmt {
                        pattern: Pattern {
                            kind: if prop.name == "_" {
                                PatternKind::Wildcard
                            } else {
                                PatternKind::Bind(prop.clone())
                            },
                            span: prop.span,
                        },
                        ty: ty.clone(),
                        value: value.clone(),
                        span: member.span,
                        is_async: false,
                    })),
                    // `let x: T` and `var x: T = default`: a prop.
                    (None, default) => {
                        let Some(ty) = ty.clone() else {
                            self.missing_prop_type(prop);
                            continue;
                        };
                        params.push(Param {
                            label: None,
                            name: prop.clone(),
                            rest: false,
                            spread: false,
                            whole: None,
                            inout: false,
                            ty,
                            default: default.clone(),
                            span: member.span,
                        });
                    }
                },
                TypeMemberKind::Computed { name: prop, body: block, .. } if prop.name == "body" => {
                    body = Some((prop.span, block.clone()));
                }
                TypeMemberKind::Computed { name: prop, .. } => self.error(
                    Diagnostic::error(
                        "B0106",
                        prop.span,
                        "a view's computed properties are not supported yet",
                    )
                    .label("only `var body` is computed in phase A")
                    .help("write a `func` member, or a `let` computed each render")
                    .spec("71-a-view"),
                ),
                TypeMemberKind::Func(f) if member.modifiers.is_static && f.name.name == "==" => {
                    match f.params.as_slice() {
                        [old, new] => members.push(Member::Equal(EqualDecl {
                            keyword: f.name.span,
                            old: old.name.clone(),
                            new: new.name.clone(),
                            body: f.body.clone(),
                            span: f.span,
                        })),
                        _ => self.error(
                            Diagnostic::error(
                                "B0101",
                                f.name.span,
                                "`==` takes two views: `(a: Self, b: Self)`",
                            )
                            .label("wrong number of parameters")
                            .help("write `static func == (a: Self, b: Self) -> Bool`")
                            .spec("73-reactivity-compile-time"),
                        ),
                    }
                }
                // A `ViewModifier`'s `func body(content: Content) -> some View`: its body, with
                // the view it wraps in scope.
                TypeMemberKind::Func(f) if kind == ViewKind::Modifier && f.name.name == "body" => {
                    match f.params.as_slice() {
                        [param] => {
                            content = Some(param.name.clone());
                            body = Some((f.name.span, f.body.clone()));
                        }
                        _ => self.error(
                            Diagnostic::error(
                                "B0101",
                                f.name.span,
                                "a modifier's `body` takes the view it wraps: `body(content: Content)`",
                            )
                            .label("expected one parameter")
                            .help("write `func body(content: Content) -> some View { … }`")
                            .spec("72b-view-modifiers"),
                        ),
                    }
                }
                TypeMemberKind::Func(f) => members.push(Member::Fn(f.clone())),
                TypeMemberKind::Let(l) => members.push(Member::Let(l.clone())),
                TypeMemberKind::Subscript { span, .. } => self.error(
                    Diagnostic::error("B0106", *span, "a view has no subscript")
                        .label("a view's members are its props, state and functions")
                        .help("put it on a struct the view holds")
                        .spec("71-a-view"),
                ),
                // Hoisted before checking (`crate::extensions`), read from `surface`.
                TypeMemberKind::Type(_) => {}
            }
        }
        let (body_keyword, mut body) = body.unwrap_or_else(|| {
            let (what, help) = if kind == ViewKind::Modifier {
                ("modifier", "add `func body(content: Content) -> some View { … }`")
            } else {
                ("view", "add `var body: some View { … }`")
            };
            self.error(
                Diagnostic::error("B0106", name.span, format!("{what} `{}` has no body", name.name))
                    .label("this view draws nothing")
                    .help(help)
                    .spec("71-a-view"),
            );
            (name.span, Block { stmts: Vec::new(), span: name.span })
        });
        members.extend(self.peel_effects(&mut body).into_iter().map(Member::Effect));
        let span = keyword.to(surface.span);
        ViewDecl {
            kind,
            name,
            generics: Vec::new(),
            constraints: Vec::new(),
            params: Some(params),
            members,
            body_keyword,
            body,
            span,
            surface: Some(Box::new(surface)),
            content,
        }
    }

    fn missing_prop_type(&mut self, prop: &Ident) {
        self.error(
            Diagnostic::error("B0101", prop.span, format!("prop `{}` needs a type", prop.name))
                .label("expected `:` and a type")
                .help(format!("write `let {}: String`", prop.name))
                .spec("71-a-view"),
        );
    }

    /// `.onAppear { }` and `.onDisappear { }` at the end of a view's body: its effects, in
    /// order. `.onAppear` runs once after the first render (its id is `()`) and `.onDisappear`
    /// is that effect's cleanup. `.onScreenFocus { }` and `.onScreenBlur { }` are the same on
    /// the screen's focus: each time it comes into focus, and each time it loses it;
    /// `.onScreenFocus(initial: false) { }` only each time it comes into focus again, never the
    /// first time. (`.task`, `.task(id:)` and `.onChange(of:)` are modifiers of any node already.)
    fn peel_effects(&mut self, body: &mut Block) -> Vec<EffectDecl> {
        let mut effects = Vec::new();
        let Some(Stmt { kind: StmtKind::Expr(last), .. }) = body.stmts.last_mut() else { return effects };
        while let ExprKind::Call(call) = &last.kind {
            let ExprKind::Field(_, modifier) = &call.callee.kind else { break };
            if !matches!(
                modifier.name.as_str(),
                "onAppear" | "onDisappear" | "onScreenFocus" | "onScreenBlur"
            ) {
                break;
            }
            // `.onScreenFocus(initial: false)`: a literal, since it decides what the effect is.
            let initial = match call.args.as_slice() {
                [] => true,
                [arg]
                    if modifier.name == "onScreenFocus"
                        && !arg.spread
                        && arg.label.as_ref().is_some_and(|l| l.name == "initial") =>
                {
                    match arg.value.kind {
                        ExprKind::Bool(value) => value,
                        _ => {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    arg.value.span,
                                    "`.onScreenFocus(initial:)` takes `true` or `false`",
                                )
                                .label("not a `Bool` literal")
                                .help("write `.onScreenFocus(initial: false) { … }` to skip the screen's first focus")
                                .spec("8-effects-tasks-and-concurrency"),
                            );
                            true
                        }
                    }
                }
                _ => break,
            };
            let Some(closure) = call.trailing.as_deref() else { break };
            let keyword = modifier.span;
            // Once, after the first render: an effect whose id never changes.
            let id = self.expr_node(ExprKind::Unit, keyword);
            if !closure.params.is_empty() {
                self.error(
                    Diagnostic::error(
                        "B0101",
                        closure.span,
                        format!("`.{}`'s closure takes no parameters yet", modifier.name),
                    )
                    .label("phase A passes neither the old nor the new value")
                    .help("read the value itself in the closure")
                    .spec("8-effects-tasks-and-concurrency"),
                );
            }
            let block = Block { stmts: closure.body.clone(), span: closure.span };
            let focus = matches!(modifier.name.as_str(), "onScreenFocus" | "onScreenBlur");
            let body = if matches!(modifier.name.as_str(), "onDisappear" | "onScreenBlur") {
                Block {
                    stmts: vec![Stmt { kind: StmtKind::Defer(block), span: closure.span }],
                    span: closure.span,
                }
            } else {
                block
            };
            effects.push(EffectDecl {
                keyword,
                id: Some(id),
                span: keyword.to(closure.span),
                body,
                focus,
                initial,
            });
            let ExprKind::Call(call) = std::mem::replace(&mut last.kind, ExprKind::Error) else {
                unreachable!()
            };
            let ExprKind::Field(inner, _) = call.callee.kind else { unreachable!() };
            *last = *inner;
        }
        effects.reverse();
        effects
    }

    /// The end of a field, variant or member: a line break, or recovery to one.
    fn member_end(&mut self) {
        if self.panicking {
            self.recover_line();
        } else {
            self.end_line();
        }
    }

    fn enum_decl(&mut self) -> EnumDecl {
        self.bump();
        let name = self.ident("the enum's name");
        let (generics, mut constraints) = self.constrained_generics();
        let conformances = self.conformances();
        constraints.extend(self.where_clause());
        let mut variants = Vec::new();
        let mut members = Vec::new();
        let mut swift = false;
        if let Some(open) = self.expect(P::LBrace, "`{` and the enum's cases") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                let start = self.span();
                // `@route("/@:handle")`: the path of the case that follows (a `Routable` enum's); `@redirect("/")`: where it sends;
                // `@tab("/@:handle")`: the screen whose tab it is; `@reuse`: its screen stays for every address of the case.
                let mut route = None;
                let mut redirect = None;
                let mut tab = None;
                let mut reuse = None;
                loop {
                    if matches!(self.tok(), Tok::P(P::At))
                        && matches!(self.nth(1), Tok::Ident(n) if n == "reuse")
                    {
                        let at = self.bump();
                        let word = self.bump();
                        reuse = Some(at.to(word));
                        self.skip_newlines();
                        continue;
                    }
                    if !(matches!(self.tok(), Tok::P(P::At))
                        && matches!(self.nth(1), Tok::Ident(n) if n == "route" || n == "redirect" || n == "tab")
                        && matches!(self.nth(2), Tok::P(P::LParen)))
                    {
                        break;
                    }
                    self.bump();
                    let attribute = self.ident("an attribute");
                    self.in_attribute = true;
                    let args = self.args().0;
                    self.in_attribute = false;
                    let value = args.into_iter().next().map(|a| a.value);
                    if attribute.name == "redirect" {
                        redirect = value;
                    } else if attribute.name == "tab" {
                        tab = value;
                    } else {
                        route = value;
                    }
                    self.skip_newlines();
                }
                // A member (2.0): `var title: String { … }`, `func`, `static let`.
                if self.member_ahead() {
                    if let Some(member) = self.type_member() {
                        members.push(member);
                    }
                    self.member_end();
                    self.skip_newlines();
                    continue;
                }
                // `case loading, failed(Error)` (2.0): Swift's cases.
                if self.eat_kw(Kw::Case) {
                    swift = true;
                }
                let variant_name = self.ident("a case name");
                let mut payload = Vec::new();
                if let Some(open) = self.at(P::LParen).then(|| self.bump()) {
                    loop {
                        if self.at(P::RParen) {
                            break;
                        }
                        let payload_start = self.span();
                        let label = if matches!(self.tok(), Tok::Ident(_))
                            && matches!(self.nth(1), Tok::P(P::Colon))
                        {
                            let label = self.ident("a payload name");
                            self.bump();
                            Some(label)
                        } else {
                            None
                        };
                        let ty = self.type_expr();
                        payload.push(Payload {
                            name: label,
                            ty,
                            span: payload_start.to(Span::new(self.prev_end(), self.prev_end())),
                        });
                        if !self.eat(P::Comma) {
                            break;
                        }
                    }
                    self.expect_close(P::RParen, open);
                }
                // `case search = "srch"` (Swift's raw value).
                let raw = self.eat(P::Eq).then(|| self.expr(Ctx::Normal));
                variants.push(Variant {
                    name: variant_name,
                    payload,
                    raw,
                    route,
                    redirect,
                    tab,
                    reuse,
                    span: start.to(Span::new(self.prev_end(), self.prev_end())),
                });
                if !self.eat(P::Comma) {
                    self.member_end();
                }
                self.skip_newlines();
            }
            self.expect_close(P::RBrace, open);
        }
        EnumDecl { name, generics, constraints, conformances, variants, swift, members }
    }

    /// `: View, Equatable`: the protocols a type conforms to (2.0).
    fn conformances(&mut self) -> Vec<TypeExpr> {
        let mut out = Vec::new();
        if self.eat(P::Colon) {
            loop {
                out.push(self.base_type());
                if !self.eat(P::Comma) {
                    break;
                }
            }
        }
        out
    }

    fn alias_decl(&mut self) -> AliasDecl {
        let typealias = matches!(self.tok(), Tok::Ident(w) if w == "typealias");
        self.bump();
        let name = self.ident("the type's name");
        let generics = self.generics();
        self.expect(P::Eq, "`=` and the type");
        let ty = self.type_expr();
        // `type PQ = P & Q`: a protocol composition, for constraints.
        if self.at(P::Amp) {
            let mut parts = vec![ty];
            while self.eat(P::Amp) {
                parts.push(self.base_type());
            }
            let span = parts[0].span.to(parts.last().expect("two parts").span);
            return AliasDecl {
                typealias,
                name,
                generics,
                ty: TypeExpr { kind: TypeKind::Composition(parts), span },
            };
        }
        AliasDecl { typealias, name, generics, ty }
    }

    fn const_decl(&mut self) -> ConstDecl {
        let start = self.bump();
        let name = self.ident("the constant's name");
        let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
        if self.in_extern && !self.at(P::Eq) {
            // `let version: String` in an extern module: the package's value of that name.
            let value = Expr { id: self.id(), kind: ExprKind::Name(name.name.clone()), span: name.span };
            return ConstDecl {
                mutable: false,
                span: start.to(Span::new(self.prev_end(), self.prev_end())),
                name,
                ty,
                value,
            };
        }
        self.expect(P::Eq, "`=` and the value");
        let value = self.expr(Ctx::Normal);
        ConstDecl { name, ty, span: start.to(value.span), value, mutable: false }
    }

    /// `extension Name[<T>][: P] { members }`.
    fn extension_decl(&mut self) -> ExtensionDecl {
        self.bump();
        let name = self.type_name("the extended type's name");
        let generics = self.generics();
        let conformances = self.conformances();
        let (constraints, same_types) = self.where_clauses();
        let mut members = Vec::new();
        let body_start = self.span();
        if let Some(open) = self.expect(P::LBrace, "`{` and the extension's members") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                if let Some(member) = self.type_member() {
                    match &member.kind {
                        TypeMemberKind::Stored { name, .. } if !member.modifiers.is_static => self.error(
                            Diagnostic::error("B0106", name.span, "an extension adds no stored properties")
                                .label("a value's stored properties are its type's")
                                .help("make it a computed property (`var x: T { … }`), or `static let`")
                                .spec("44-structs"),
                        ),
                        TypeMemberKind::Let(l) => self.error(
                            Diagnostic::error("B0106", l.span, "an extension's properties are named")
                                .label("a destructuring `let` is a view's")
                                .help("name the property: `var x: T { … }`")
                                .spec("44-structs"),
                        ),
                        _ => {}
                    }
                    members.push(member);
                }
                self.eat(P::Comma);
                self.member_end();
                self.skip_newlines();
            }
            self.expect_close(P::RBrace, open);
        }
        let body = TypeBody {
            conformances,
            members,
            span: body_start.to(Span::new(self.prev_end(), self.prev_end())),
        };
        ExtensionDecl { name, generics, constraints, same_types, body }
    }

    /// Whether a type member (not an enum case) starts here: a modifier, `@`, `func`,
    /// `var`, `let`, `init`.
    fn member_ahead(&self) -> bool {
        match self.tok() {
            Tok::P(P::At) => true,
            Tok::Kw(Kw::Let | Kw::Var | Kw::Fn | Kw::Async | Kw::Struct | Kw::Enum | Kw::Type) => true,
            Tok::Ident(w) => {
                matches!(w.as_str(), "func" | "init")
                    || is_type_decl_word(w) && matches!(self.nth(1), Tok::Ident(_))
                    || (visibility_word(w).is_some() || w == "static") && self.modifier_follows()
            }
            _ => false,
        }
    }

    /// `[@Observable] [final] class Name[<T>][: P] { members }`.
    fn class_decl(&mut self, observable: bool) -> ClassDecl {
        self.bump();
        let name = self.ident("the class's name");
        let (generics, mut constraints) = self.constrained_generics();
        let conformances = self.conformances();
        constraints.extend(self.where_clause());
        let mut members = Vec::new();
        let body_start = self.span();
        if let Some(open) = self.expect(P::LBrace, "`{` and the class's members") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                if let Some(member) = self.type_member() {
                    if let TypeMemberKind::Stored { name, ty: None, value: None, .. } = &member.kind {
                        self.error(
                            Diagnostic::error(
                                "B0101",
                                name.span,
                                format!("stored property `{}` needs a type", name.name),
                            )
                            .label("expected `:` and a type, or `= value`")
                            .help("write its type: `let x: String`")
                            .spec("44-structs"),
                        );
                    }
                    members.push(member);
                }
                self.eat(P::Comma);
                self.member_end();
                self.skip_newlines();
            }
            self.expect_close(P::RBrace, open);
        }
        let body = TypeBody {
            conformances,
            members,
            span: body_start.to(Span::new(self.prev_end(), self.prev_end())),
        };
        ClassDecl { name, generics, constraints, observable, actor: false, body }
    }

    /// `protocol Name[: Q] { var x: T { get [set] }; func f(…) -> R }`.
    fn protocol_decl(&mut self) -> ProtocolDecl {
        let start = self.bump();
        let name = self.ident("the protocol's name");
        let inherits = self.conformances();
        let mut requirements = Vec::new();
        if let Some(open) = self.expect(P::LBrace, "`{` and the protocol's requirements") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                let member_start = self.span();
                let (_, modifiers) = self.modifiers();
                let is_static = modifiers.is_static;
                match self.tok() {
                    Tok::Kw(Kw::Var | Kw::Let) => {
                        self.bump();
                        let prop = self.name_or_keyword("the property's name");
                        self.expect(P::Colon, "`:` and the property's type");
                        let ty = self.type_expr();
                        let mut settable = false;
                        if let Some(open) = self.at(P::LBrace).then(|| self.bump()) {
                            while matches!(self.tok(), Tok::Ident(_) | Tok::Newline) {
                                if matches!(self.tok(), Tok::Ident(w) if w == "set") {
                                    settable = true;
                                }
                                self.bump();
                            }
                            self.expect_close(P::RBrace, open);
                        }
                        let span = member_start.to(Span::new(self.prev_end(), self.prev_end()));
                        requirements.push(Requirement::Property {
                            name: prop,
                            ty,
                            settable,
                            is_static,
                            span,
                        });
                    }
                    Tok::Ident(w) if w == "func" => {
                        let decl = self.fn_signature_decl();
                        requirements.push(Requirement::Func { decl: Box::new(decl), is_static });
                    }
                    // `associatedtype Item[: P][ = T]` (Swift's).
                    Tok::Ident(w) if w == "associatedtype" => {
                        self.bump();
                        let name = self.type_name("the associated type's name");
                        let bound = self.eat(P::Colon).then(|| self.type_expr());
                        let default = self.eat(P::Eq).then(|| self.type_expr());
                        let span = member_start.to(Span::new(self.prev_end(), self.prev_end()));
                        requirements.push(Requirement::AssociatedType { name, bound, default, span });
                    }
                    _ => {
                        let found = describe(self.tok());
                        let span = self.span();
                        self.error(
                            Diagnostic::error(
                                "B0106",
                                span,
                                format!("expected a requirement, found {found}"),
                            )
                            .label("a protocol holds `var x: T { get }` and `func` signatures")
                            .help("declare `var x: T { get }`, a `func` signature or an `associatedtype`")
                            .spec("48-protocols"),
                        );
                        self.recover_line();
                    }
                }
                self.member_end();
                self.skip_newlines();
            }
            self.expect_close(P::RBrace, open);
        }
        ProtocolDecl {
            name,
            inherits,
            requirements,
            span: start.to(Span::new(self.prev_end(), self.prev_end())),
        }
    }

    /// A `func`'s signature without a body (a protocol's requirement).
    fn fn_signature_decl(&mut self) -> FnDecl {
        let start = self.bump();
        let name = self.ident("the function's name");
        let (generics, mut constraints) = self.constrained_generics();
        let params = if self.at(P::LParen) {
            self.params()
        } else {
            self.unexpected("`(` and the parameters");
            Vec::new()
        };
        let is_async = self.eat_kw(Kw::Async);
        let throws = self.throws_clause();
        let ret = if self.eat(P::Arrow) { Some(self.type_expr()) } else { None };
        let (more, same_types) = self.where_clauses();
        constraints.extend(more);
        let end = Span::new(self.prev_end(), self.prev_end());
        FnDecl {
            is_async,
            func: true,
            name,
            generics,
            constraints,
            same_types,
            params,
            throws,
            ret,
            body: Block { stmts: Vec::new(), span: end },
            span: start.to(end),
        }
    }

    /// `test("name") { … }`.
    fn test_decl(&mut self) -> TestDecl {
        self.bump();
        self.expect(P::LParen, "`(` and the test's name");
        let name = match self.tok().clone() {
            Tok::Str { parts, .. } => {
                let span = self.bump();
                let name = parts
                    .iter()
                    .map(|p| match p {
                        RawPart::Text(t) => t.as_str(),
                        RawPart::Interp(_) => "",
                    })
                    .collect::<String>();
                Ident { name, span }
            }
            _ => {
                self.unexpected("the test's name, as a string");
                Ident { name: String::new(), span: self.span() }
            }
        };
        self.expect(P::RParen, "`)` after the test's name");
        let body = self.block();
        TestDecl { name, body }
    }

    /// `extern module "pkg" { declarations }`, or `extern native "Name" { declarations }`.
    fn extern_decl(&mut self) -> ExternModule {
        self.bump();
        let mut native = false;
        if matches!(self.tok(), Tok::Ident(w) if w == "module") {
            self.bump();
        } else if matches!(self.tok(), Tok::Ident(w) if w == "native") {
            self.bump();
            native = true;
        } else {
            self.unexpected(
                "`module` or `native` (`extern module \"package\" { … }`, `extern native \"Name\" { … }`)",
            );
        }
        let package = match self.tok().clone() {
            Tok::Str { parts, .. } => {
                let span = self.bump();
                let name = parts
                    .iter()
                    .map(|p| match p {
                        RawPart::Text(t) => t.as_str(),
                        RawPart::Interp(_) => "",
                    })
                    .collect::<String>();
                Ident { name, span }
            }
            _ => {
                self.unexpected("the npm package's name, as a string");
                Ident { name: String::new(), span: self.span() }
            }
        };
        let mut items = Vec::new();
        if let Some(open) = self.expect(P::LBrace, "`{` and the package's declarations") {
            let outer = std::mem::replace(&mut self.in_extern, true);
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                if let Some(item) = self.item() {
                    items.push(item);
                }
                self.member_end();
                self.skip_newlines();
            }
            self.in_extern = outer;
            self.expect_close(P::RBrace, open);
        }
        ExternModule { package, items, native }
    }

    fn fn_decl(&mut self) -> FnDecl {
        let start = self.span();
        let mut is_async = self.eat_kw(Kw::Async);
        let func = matches!(self.tok(), Tok::Ident(w) if w == "func");
        if func {
            self.bump();
        } else if self.at_kw(Kw::Fn) {
            let span = self.bump();
            self.deprecate(Deprecated::Fn, span);
        } else {
            self.unexpected("`func`");
        }
        // `static func == (a: Self, b: Self)`: an operator's name.
        let name = match self.tok() {
            Tok::P(P::EqEq) => {
                let span = self.bump();
                Ident { name: "==".into(), span }
            }
            // `static func < (a: Self, b: Self) -> Bool` (Swift's `Comparable`), and the arithmetic
            // operators' functions, `static func + (a: Self, b: Self) -> Self`, `+=`, prefix `-`.
            Tok::P(
                op @ (P::Lt
                | P::Plus
                | P::Minus
                | P::Star
                | P::Slash
                | P::Percent
                | P::PlusEq
                | P::MinusEq
                | P::StarEq
                | P::SlashEq
                | P::PercentEq
                | P::Bang),
            ) => {
                let name = op.text().to_string();
                let span = self.bump();
                Ident { name, span }
            }
            // `func body(content: Content) -> some View`: a `ViewModifier`'s requirement.
            Tok::Kw(Kw::Body) => {
                let span = self.bump();
                Ident { name: "body".into(), span }
            }
            _ => self.ident("the function's name"),
        };
        let (generics, mut constraints) = self.constrained_generics();
        let params = if self.at(P::LParen) {
            self.params()
        } else {
            self.unexpected("`(` and the parameters");
            Vec::new()
        };
        // `async throws(E)` after the parameters, as Swift writes them.
        if self.eat_kw(Kw::Async) {
            is_async = true;
        }
        let throws = self.throws_clause();
        let ret = if self.eat(P::Arrow) { Some(self.type_expr()) } else { None };
        let (more, same_types) = self.where_clauses();
        constraints.extend(more);
        let body = if self.in_extern && !self.at(P::LBrace) {
            // An extern function: the package's, called by the binding module's lowering.
            let end = Span::new(self.prev_end(), self.prev_end());
            Block { stmts: Vec::new(), span: end }
        } else {
            self.block()
        };
        FnDecl {
            is_async,
            func,
            name,
            generics,
            constraints,
            same_types,
            params,
            throws,
            ret,
            span: start.to(body.span),
            body,
        }
    }

    /// `throws` or `throws(E)`.
    fn throws_clause(&mut self) -> Option<Throws> {
        if !matches!(self.tok(), Tok::Ident(w) if w == "throws" || w == "rethrows") {
            return None;
        }
        let span = self.bump();
        let ty = if self.at(P::LParen) && !self.token().space_before {
            let open = self.bump();
            let ty = self.type_expr();
            self.expect_close(P::RParen, open);
            Some(ty)
        } else {
            None
        };
        Some(Throws { span: span.to(Span::new(self.prev_end(), self.prev_end())), ty })
    }

    /// `<T, U: Equatable>`: the type parameters and the protocols each conforms to.
    fn constrained_generics(&mut self) -> (Vec<Ident>, Vec<(Ident, TypeExpr)>) {
        let mut generics = Vec::new();
        let mut constraints = Vec::new();
        if self.eat(P::Lt) {
            loop {
                let name = self.ident("a type parameter");
                if self.eat(P::Colon) {
                    loop {
                        constraints.push((name.clone(), self.base_type()));
                        if !self.eat(P::Amp) {
                            break;
                        }
                    }
                }
                generics.push(name);
                if !self.eat(P::Comma) {
                    break;
                }
            }
            self.expect(P::Gt, "`>` to close the type parameters");
        }
        (generics, constraints)
    }

    /// `where T: Equatable, U: P`, where a same-type requirement (`T == U`) is not allowed
    /// (a type's or a protocol's): reported.
    fn where_clause(&mut self) -> Vec<(Ident, TypeExpr)> {
        let (constraints, same_types) = self.where_clauses();
        if let Some((name, ty)) = same_types.first() {
            self.error(
                Diagnostic::error(
                    "B0106",
                    name.span.to(ty.span),
                    "a same-type requirement is a function's or an extension's",
                )
                .label("`==` here would fix the type's own parameter")
                .help("write the type with that argument, or put the requirement on an `extension` of it")
                .spec("46-generics"),
            );
        }
        constraints
    }

    /// `where T: Equatable, U: P & Q, V == T` (Swift's): the conformances, and the same-type
    /// requirements.
    fn where_clauses(&mut self) -> (Requirements, Requirements) {
        let mut constraints = Vec::new();
        let mut same_types = Vec::new();
        if matches!(self.tok(), Tok::Ident(w) if w == "where") {
            self.bump();
            loop {
                let name = self.ident("a type parameter");
                if self.eat(P::EqEq) {
                    same_types.push((name, self.type_expr()));
                } else {
                    self.expect(P::Colon, "`:` and a protocol, or `==` and a type");
                    // `where T: P & Q`: one constraint each, as `<T: P & Q>`.
                    loop {
                        constraints.push((name.clone(), self.base_type()));
                        if !self.eat(P::Amp) {
                            break;
                        }
                    }
                }
                if !self.eat(P::Comma) {
                    break;
                }
            }
        }
        (constraints, same_types)
    }

    fn params(&mut self) -> Vec<Param> {
        let open = self.bump();
        let mut params = Vec::new();
        loop {
            self.skip_newlines();
            if self.at(P::RParen) {
                break;
            }
            let start = self.span();
            let rest = self.eat(P::DotDot);
            if rest
                && matches!(self.tok(), Tok::Ident(n) if n.starts_with(|c: char| c.is_ascii_uppercase()))
                && !matches!(self.nth(1), Tok::P(P::Colon))
            {
                // `..Props`: a type's fields as props.
                self.deprecate(Deprecated::SpreadProps, start);
                let ty = self.type_expr();
                let name = match &ty.kind {
                    TypeKind::Named { name, .. } => name.clone(),
                    _ => Ident { name: String::new(), span: ty.span },
                };
                params.push(Param {
                    label: None,
                    name,
                    rest: false,
                    spread: true,
                    whole: None,
                    inout: false,
                    ty,
                    default: None,
                    span: start.to(Span::new(self.prev_end(), self.prev_end())),
                });
                if !self.eat(P::Comma) {
                    break;
                }
                continue;
            }
            // `to x: Int`: the label a call writes, then the name the body uses (`_`: none).
            let label = if matches!(self.tok(), Tok::Ident(_) | Tok::Kw(_))
                && (matches!(self.nth(1), Tok::Ident(_))
                    || matches!(self.nth(1), Tok::Kw(kw) if is_soft(*kw)))
                && matches!(self.nth(2), Tok::P(P::Colon))
            {
                Some(self.name_or_keyword("an argument label"))
            } else {
                None
            };
            let name = self.soft_name("a parameter name");
            if !self.at(P::Colon) {
                let span = name.span;
                self.error(
                    Diagnostic::error(
                        "B0101",
                        Span::new(span.end, span.end),
                        format!("parameter `{}` needs a type", name.name),
                    )
                    .label("expected `:` and a type")
                    .help(format!("write `{}: String` (signatures are required at module level)", name.name))
                    .spec("42-inference"),
                );
            } else {
                self.bump();
            }
            // `_ xs: inout [Int]` (Swift's): the caller's place, written back.
            let inout = matches!(self.tok(), Tok::Ident(word) if word == "inout")
                && !matches!(
                    self.nth(1),
                    Tok::P(P::Comma | P::RParen | P::Eq | P::Lt | P::Dot | P::Question)
                );
            if inout {
                self.bump();
            }
            let ty = self.type_expr();
            // `_ xs: Int...` (Swift's variadic): the rest parameter, a list of them.
            let (ty, rest) = if !rest && self.at(P::DotDotDot) {
                let end = self.bump();
                let span = ty.span.to(end);
                (TypeExpr { kind: TypeKind::List(Box::new(ty)), span }, true)
            } else {
                (ty, rest)
            };
            let default = if self.eat(P::Eq) { Some(self.expr(Ctx::Normal)) } else { None };
            // `..props: Props`, a named type and not a list: the props spread, their whole named.
            if rest && let TypeKind::Named { name: type_name, .. } = &ty.kind {
                self.deprecate(Deprecated::SpreadProps, start);
                params.push(Param {
                    label: None,
                    name: type_name.clone(),
                    rest: false,
                    spread: true,
                    whole: Some(name),
                    inout: false,
                    ty,
                    default,
                    span: start.to(Span::new(self.prev_end(), self.prev_end())),
                });
                if !self.eat(P::Comma) {
                    break;
                }
                continue;
            }
            params.push(Param {
                label,
                name,
                rest,
                spread: false,
                whole: None,
                inout,
                ty,
                default,
                span: start.to(Span::new(self.prev_end(), self.prev_end())),
            });
            if !self.eat(P::Comma) {
                break;
            }
        }
        self.expect_close(P::RParen, open);
        params
    }

    fn view_decl(&mut self) -> ViewDecl {
        let start = self.span();
        self.deprecate(Deprecated::View, start);
        let kind = match self.tok() {
            Tok::Kw(Kw::Screen) => ViewKind::Screen,
            Tok::Kw(Kw::Layout) => ViewKind::Layout,
            _ => ViewKind::View,
        };
        self.bump();
        let name = self.ident("the view's name");
        let params = if self.at(P::LParen) { Some(self.params()) } else { None };
        let mut members = Vec::new();
        let mut body: Option<(Span, Block)> = None;
        if let Some(open) = self.expect(P::LBrace, "`{`, the members and `body { … }`") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                let at = self.span();
                match self.tok() {
                    Tok::Kw(Kw::Body) => {
                        let keyword = self.bump();
                        let block = self.block();
                        if body.is_some() {
                            self.error(
                                Diagnostic::error("B0106", keyword, "a view has one `body`")
                                    .label("a second body")
                                    .help("keep one `body`, and move the rest into it or into a view of its own")
                                    .spec("71-a-view"),
                            );
                        }
                        body = Some((keyword, block));
                    }
                    _ => {
                        if let Some((keyword, _)) = &body {
                            let keyword = *keyword;
                            if !self.panicking {
                                self.diagnostics.push(
                                    Diagnostic::error("B0106", at, "members come before `body`")
                                        .label("this member is after the body")
                                        .with_label(keyword, "the body")
                                        .help("move it above `body { … }`")
                                        .spec("71-a-view"),
                                );
                            }
                        }
                        if let Some(member) = self.member() {
                            members.push(member);
                        }
                    }
                }
                self.member_end();
            }
            self.expect_close(P::RBrace, open);
        }
        let end = Span::new(self.prev_end(), self.prev_end());
        let (body_keyword, body) = body.unwrap_or_else(|| {
            let span = name.span;
            self.error(
                Diagnostic::error("B0106", span, format!("view `{}` has no body", name.name))
                    .label("this view draws nothing")
                    .help("add `body { … }` with the view it draws, after its members")
                    .spec("71-a-view"),
            );
            (span, Block { stmts: Vec::new(), span: end })
        });
        ViewDecl {
            kind,
            name,
            generics: Vec::new(),
            constraints: Vec::new(),
            params,
            members,
            body_keyword,
            body,
            span: start.to(end),
            surface: None,
            content: None,
        }
    }

    fn member(&mut self) -> Option<Member> {
        match self.tok() {
            Tok::P(P::At) => {
                let start = self.bump();
                let word = self.ident("`state`, `list`, `record` or `env`");
                let attr = match word.name.as_str() {
                    "state" => StateAttr::State,
                    "list" => StateAttr::List,
                    "record" => StateAttr::Record,
                    "env" => StateAttr::Env,
                    "ref" => {
                        self.deprecate(Deprecated::Ref, start.to(word.span));
                        StateAttr::Ref
                    }
                    other => {
                        let help =
                            crate::diagnostic::closest(other, ["state", "list", "record", "env", "ref"])
                                .map_or(
                                    "the attributes are @state, @list, @record, @env and @ref".to_string(),
                                    |near| format!("did you mean `@{near}`?"),
                                );
                        self.error(
                            Diagnostic::error(
                                "B0101",
                                start.to(word.span),
                                format!("unknown attribute `@{other}`"),
                            )
                            .label("not a member attribute")
                            .help(help)
                            .spec("73-reactivity-compile-time"),
                        );
                        return None;
                    }
                };
                let name = self.soft_name("the state's name");
                let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
                self.expect(P::Eq, "`=` and the initial value");
                let value = self.expr(Ctx::Normal);
                Some(Member::State(StateDecl {
                    attr,
                    attr_span: start.to(word.span),
                    name,
                    ty,
                    span: start.to(value.span),
                    value,
                }))
            }
            Tok::Kw(Kw::Let) => Some(Member::Let(self.let_stmt())),
            Tok::Kw(Kw::Fn | Kw::Async) => Some(Member::Fn(self.fn_decl())),
            Tok::Ident(word) if word == "func" => Some(Member::Fn(self.fn_decl())),
            Tok::Ident(word) if word == "equal" && matches!(self.nth(1), Tok::P(P::LParen)) => {
                let keyword = self.bump();
                self.deprecate(Deprecated::Equal, keyword);
                let open = self.bump();
                let old = self.ident("the old props' name");
                self.expect(P::Comma, "`,` and the new props' name");
                let new = self.ident("the new props' name");
                self.expect_close(P::RParen, open);
                let body = self.block();
                Some(Member::Equal(EqualDecl { keyword, old, new, span: keyword.to(body.span), body }))
            }
            Tok::Ident(word) if word == "effect" && matches!(self.nth(1), Tok::P(P::LBrace | P::LParen)) => {
                let keyword = self.bump();
                self.deprecate(Deprecated::Effect, keyword);
                let id = if self.at(P::LParen) {
                    let open = self.bump();
                    let label = self.name_or_keyword("`id`");
                    if label.name != "id" {
                        self.error(
                            Diagnostic::error("B0101", label.span, "an effect takes `id:` only")
                                .label("not `id:`")
                                .help("write `effect(id: value) { … }`, or `effect { … }` to re-run on its reads")
                                .spec("8-effects-tasks-and-concurrency"),
                        );
                    }
                    self.expect(P::Colon, "`:` and the value it re-runs for");
                    let value = self.expr(Ctx::Normal);
                    self.expect_close(P::RParen, open);
                    Some(value)
                } else {
                    None
                };
                let body = self.block();
                Some(Member::Effect(EffectDecl {
                    keyword,
                    id,
                    span: keyword.to(body.span),
                    body,
                    focus: false,
                    initial: true,
                }))
            }
            Tok::Kw(Kw::Var) => {
                let span = self.span();
                self.error(
                    Diagnostic::error("B0106", span, "a view has no `var` members")
                        .label("a view's own value that changes is a state")
                        .help("write `@state` instead of `var`")
                        .fix(span, "@state")
                        .spec("73-reactivity-compile-time"),
                );
                None
            }
            _ => {
                let found = describe(self.tok());
                let span = self.span();
                self.error(
                    Diagnostic::error("B0106", span, format!("expected a member or `body`, found {found}"))
                        .label("a view holds `@state`, `let` and `fn` members, then `body { … }`")
                        .help("declare a member, or the view's `body`")
                        .spec("71-a-view"),
                );
                None
            }
        }
    }

    // ---- types --------------------------------------------------------

    fn type_expr(&mut self) -> TypeExpr {
        let mut ty = self.base_type();
        loop {
            if self.at(P::Question) && !self.token().space_before {
                let end = self.bump();
                ty = TypeExpr { span: ty.span.to(end), kind: TypeKind::Optional(Box::new(ty)) };
            } else if self.at(P::QuestionQuestion) && !self.token().space_before {
                let end = self.bump();
                let inner = TypeExpr {
                    span: ty.span.to(Span::new(end.start, end.start + 1)),
                    kind: TypeKind::Optional(Box::new(ty)),
                };
                ty = TypeExpr { span: inner.span.to(end), kind: TypeKind::Optional(Box::new(inner)) };
            } else {
                break;
            }
        }
        ty
    }

    fn base_type(&mut self) -> TypeExpr {
        let start = self.span();
        match self.tok().clone() {
            // `some View`, `any Identifiable` (2.0): the protocol's type, statically (an
            // existential's witness is explicit, phase A follow-up).
            // `any P`: an existential, its witness passed with it (`Named { any, [P] }`).
            Tok::Ident(word) if word == "any" && matches!(self.nth(1), Tok::Ident(_)) => {
                let keyword = self.bump();
                let inner = self.base_type();
                let span = start.to(inner.span);
                TypeExpr {
                    kind: TypeKind::Named {
                        name: Ident { name: "any".into(), span: keyword },
                        args: vec![inner],
                        split: Vec::new(),
                    },
                    span,
                }
            }
            Tok::Ident(word) if word == "some" && matches!(self.nth(1), Tok::Ident(_)) => {
                self.bump();
                let mut inner = self.base_type();
                inner.span = start.to(inner.span);
                inner
            }
            Tok::Ident(_) => {
                let mut name = self.type_name("a type");
                let mut args = Vec::new();
                // Each name of the path and the arguments written after it (Swift's
                // `Paged<Int>.Page`, a type nested in a generic type).
                let mut split: Vec<u32> = Vec::new();
                loop {
                    let before = args.len();
                    if self.at(P::Lt) && !self.token().space_before {
                        self.bump();
                        loop {
                            args.push(self.type_expr());
                            if !self.eat(P::Comma) {
                                break;
                            }
                        }
                        self.expect(P::Gt, "`>` to close the type arguments");
                    }
                    let segments = name.name.matches('.').count() + 1;
                    split.resize(segments - 1, 0);
                    split.push((args.len() - before) as u32);
                    if args.len() > before
                        && self.at(P::Dot)
                        && !self.token().space_before
                        && matches!(self.nth(1), Tok::Ident(n) if is_upper(n))
                        && !self.tokens[(self.pos + 1).min(self.tokens.len() - 1)].space_before
                    {
                        self.bump();
                        let part = self.type_name("a type");
                        name.name = format!("{}.{}", name.name, part.name);
                        name.span = name.span.to(part.span);
                        continue;
                    }
                    break;
                }
                // All of them after the last name: the plain form, no split to keep.
                if split[..split.len() - 1].iter().all(|&n| n == 0) {
                    split.clear();
                }
                TypeExpr {
                    span: start.to(Span::new(self.prev_end(), self.prev_end())),
                    kind: TypeKind::Named { name, args, split },
                }
            }
            Tok::P(P::LBracket) => {
                let open = self.bump();
                let first = self.type_expr();
                let kind = if self.eat(P::Colon) {
                    let value = self.type_expr();
                    TypeKind::Map(Box::new(first), Box::new(value))
                } else {
                    TypeKind::List(Box::new(first))
                };
                self.expect_close(P::RBracket, open);
                TypeExpr { span: start.to(Span::new(self.prev_end(), self.prev_end())), kind }
            }
            Tok::Kw(Kw::Async) | Tok::P(P::LParen) => {
                let is_async = self.eat_kw(Kw::Async);
                let open = self.span();
                if self.expect(P::LParen, "`(` and the parameter types").is_none() {
                    return TypeExpr { kind: TypeKind::Error, span: start };
                }
                let mut items = Vec::new();
                // `(key: String, value: Int)` (Swift's labelled tuple): each element's label.
                let mut labels = Vec::new();
                // `(@jsNull String?) -> Void`: a parameter whose `none` is TS's `null`.
                let mut nulls = Vec::new();
                let mut null_at = None;
                while !self.at(P::RParen) && !matches!(self.tok(), Tok::Eof) {
                    if matches!(self.tok(), Tok::P(P::At))
                        && matches!(self.nth(1), Tok::Ident(n) if n == "jsNull")
                    {
                        let at = self.span();
                        self.bump();
                        self.bump();
                        nulls.push(items.len());
                        null_at.get_or_insert(at);
                    }
                    if matches!(self.tok(), Tok::Ident(_)) && matches!(self.nth(1), Tok::P(P::Colon)) {
                        labels.push(self.ident("a label"));
                        self.bump();
                    }
                    items.push(self.type_expr());
                    if !self.eat(P::Comma) {
                        break;
                    }
                }
                self.expect_close(P::RParen, open);
                // `() async throws -> T` (2.0).
                let is_async = is_async || self.eat_kw(Kw::Async);
                let throws = matches!(self.tok(), Tok::Ident(w) if w == "throws")
                    && matches!(self.nth(1), Tok::P(P::Arrow));
                if throws {
                    self.bump();
                }
                if self.eat(P::Arrow) {
                    let ret = self.type_expr();
                    return TypeExpr {
                        span: start.to(ret.span),
                        kind: TypeKind::Fn { is_async, throws, params: items, ret: Box::new(ret), nulls },
                    };
                }
                if is_async {
                    self.unexpected("`->` and the result type of the async function");
                }
                if let Some(at) = null_at {
                    self.error(
                        Diagnostic::error("B0106", at, "`@jsNull` is for a function type's parameter")
                            .label("not in a function type")
                            .help("write it in a callback's parameters: `(@jsNull String?) -> Void`")
                            .spec("47-the-foreign-boundary"),
                    );
                }
                let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                if items.len() == 1 {
                    let mut only = items.pop().expect("one");
                    only.span = span;
                    return only;
                }
                let labels = self.tuple_labels(labels, items.len(), span);
                TypeExpr { span, kind: TypeKind::Tuple(items, labels) }
            }
            Tok::Str { .. } => {
                let mut values = Vec::new();
                loop {
                    match self.tok().clone() {
                        Tok::Str { parts, .. } if parts.iter().all(|p| matches!(p, RawPart::Text(_))) => {
                            values.push(
                                parts
                                    .iter()
                                    .map(|p| if let RawPart::Text(t) = p { t.as_str() } else { "" })
                                    .collect(),
                            );
                            self.bump();
                        }
                        _ => {
                            self.unexpected("a string literal (`\"a\" | \"b\"`)");
                            break;
                        }
                    }
                    if !self.eat(P::Pipe) {
                        break;
                    }
                }
                TypeExpr {
                    span: start.to(Span::new(self.prev_end(), self.prev_end())),
                    kind: TypeKind::Strings(values),
                }
            }
            Tok::P(P::LBrace) => {
                let open = self.bump();
                let mut fields = Vec::new();
                loop {
                    self.skip_newlines();
                    if self.at(P::RBrace) || matches!(self.tok(), Tok::Eof) {
                        break;
                    }
                    let span = self.span();
                    let name = match self.tok() {
                        Tok::Ident(name) => name.clone(),
                        Tok::Kw(kw) => self.keyword_text(*kw),
                        Tok::Str { parts, .. } if parts.iter().all(|p| matches!(p, RawPart::Text(_))) => {
                            parts
                                .iter()
                                .map(|p| if let RawPart::Text(t) = p { t.as_str() } else { "" })
                                .collect()
                        }
                        _ => {
                            self.unexpected("a field (`name: Type`)");
                            self.recover_to_close();
                            break;
                        }
                    };
                    self.bump();
                    self.expect(P::Colon, "`:` and the field's type");
                    fields.push((Ident { name, span }, self.type_expr()));
                    self.skip_newlines();
                    if !self.eat(P::Comma) {
                        self.skip_newlines();
                        if !self.at(P::RBrace) {
                            self.unexpected("`,` or `}`");
                            self.recover_to_close();
                        }
                        break;
                    }
                }
                self.expect_close(P::RBrace, open);
                TypeExpr {
                    span: start.to(Span::new(self.prev_end(), self.prev_end())),
                    kind: TypeKind::Record(fields),
                }
            }
            _ => {
                self.unexpected("a type");
                TypeExpr { kind: TypeKind::Error, span: start }
            }
        }
    }

    // ---- statements ---------------------------------------------------

    fn block(&mut self) -> Block {
        let start = self.span();
        let Some(open) = self.expect(P::LBrace, "`{`") else {
            return Block { stmts: Vec::new(), span: start };
        };
        let stmts = self.stmts_until_close();
        self.expect_close(P::RBrace, open);
        Block { stmts, span: open.to(Span::new(self.prev_end(), self.prev_end())) }
    }

    fn stmts_until_close(&mut self) -> Vec<Stmt> {
        let mut stmts = Vec::new();
        self.skip_newlines();
        while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
            let before = self.pos;
            if let Some(stmt) = self.stmt() {
                stmts.push(stmt);
            }
            self.member_end();
            if self.pos == before {
                self.bump();
            }
            self.skip_newlines();
        }
        stmts
    }

    /// `let name: T` or `var name: T` ending its line (no `=`): a deferred initialization. Read by
    /// looking past the type for the `=` before the line ends.
    fn deferred_ahead(&self) -> bool {
        if !matches!(self.nth(1), Tok::Ident(_)) || !matches!(self.nth(2), Tok::P(P::Colon)) {
            return false;
        }
        let mut depth = 0usize;
        let mut i = 3;
        loop {
            match self.nth(i) {
                Tok::P(P::LParen | P::LBracket | P::Lt) => depth += 1,
                Tok::P(P::RParen | P::RBracket | P::Gt) => depth = depth.saturating_sub(1),
                Tok::P(P::Eq) if depth == 0 => return false,
                Tok::P(P::LBrace) if depth == 0 => return false,
                Tok::Newline | Tok::Eof | Tok::P(P::RBrace | P::Semi) if depth == 0 => return i > 3,
                Tok::Eof => return false,
                _ => {}
            }
            i += 1;
        }
    }

    fn let_stmt(&mut self) -> LetStmt {
        let start = self.bump();
        let pattern = self.pattern();
        let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
        self.expect(P::Eq, "`=` and the value");
        let value = self.expr(Ctx::Normal);
        LetStmt { pattern, ty, span: start.to(value.span), value, is_async: false }
    }

    fn stmt(&mut self) -> Option<Stmt> {
        let start = self.span();
        let kind = match self.tok() {
            // `let label: String` with no value: assigned later (Swift's deferred initialization).
            Tok::Kw(Kw::Let | Kw::Var) if self.deferred_ahead() => {
                let mutable = self.at_kw(Kw::Var);
                self.bump();
                let name = self.ident("the name");
                self.bump();
                let ty = self.type_expr();
                StmtKind::Deferred(DeferredStmt { span: start.to(ty.span), name, ty, mutable })
            }
            Tok::Kw(Kw::Let) => StmtKind::Let(self.let_stmt()),
            // `async let x = f()`: the call starts now; `await x` reads it.
            Tok::Kw(Kw::Async) if *self.nth(1) == Tok::Kw(Kw::Let) => {
                let start = self.bump();
                let mut l = self.let_stmt();
                l.span = start.to(l.span);
                l.is_async = true;
                StmtKind::Let(l)
            }
            Tok::Kw(Kw::Var) => {
                self.bump();
                let name = self.ident("the variable's name");
                let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
                self.expect(P::Eq, "`=` and the value");
                let value = self.expr(Ctx::Normal);
                StmtKind::Var(VarStmt {
                    name,
                    ty,
                    span: start.to(value.span),
                    value,
                    state: None,
                    wrappers: Vec::new(),
                })
            }
            // `@Clamped(hi: 10) var level = 5` (Swift's property wrapper on a local).
            Tok::P(P::At) if matches!(self.nth(1), Tok::Ident(n) if is_upper(n) && n != "State") => {
                let (_, modifiers) = self.modifiers();
                if !self.eat_kw(Kw::Var) {
                    self.unexpected("`var` and the wrapped variable");
                    return None;
                }
                let name = self.ident("the variable's name");
                let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
                self.expect(P::Eq, "`=` and the value");
                let value = self.expr(Ctx::Normal);
                StmtKind::Var(VarStmt {
                    name,
                    ty,
                    span: start.to(value.span),
                    value,
                    state: None,
                    wrappers: modifiers.attrs,
                })
            }
            // `@State var x = v` (2.0): a hook function's state.
            Tok::P(P::At)
                if matches!(self.nth(1), Tok::Ident(n) if n == "State")
                    && *self.nth(2) == Tok::Kw(Kw::Var) =>
            {
                let at = self.bump();
                let attr = at.to(self.bump());
                self.bump();
                let name = self.ident("the state's name");
                let ty = if self.eat(P::Colon) { Some(self.type_expr()) } else { None };
                self.expect(P::Eq, "`=` and the initial value");
                let value = self.expr(Ctx::Normal);
                StmtKind::Var(VarStmt {
                    name,
                    ty,
                    span: start.to(value.span),
                    value,
                    state: Some(attr),
                    wrappers: Vec::new(),
                })
            }
            Tok::Kw(Kw::Return) => {
                self.bump();
                let value = if matches!(self.tok(), Tok::Newline | Tok::P(P::Semi | P::RBrace) | Tok::Eof) {
                    None
                } else {
                    Some(self.expr(Ctx::Normal))
                };
                StmtKind::Return(value)
            }
            Tok::Kw(Kw::Defer) => {
                self.bump();
                StmtKind::Defer(self.block())
            }
            Tok::Kw(Kw::While) => {
                self.bump();
                let cond = self.condition_list("`=` and the value to unwrap");
                let body = self.block();
                StmtKind::While(WhileStmt { cond, body, label: None, repeat: false })
            }
            // `repeat { … } while c` (Swift's).
            Tok::Ident(word) if word == "repeat" && matches!(self.nth(1), Tok::P(P::LBrace)) => {
                self.bump();
                let body = self.block();
                if !matches!(self.tok(), Tok::Kw(Kw::While)) {
                    self.unexpected("`while` and the condition of another turn");
                    return None;
                }
                self.bump();
                let cond = Cond::Expr(Box::new(self.expr(Ctx::Head)));
                StmtKind::While(WhileStmt { cond, body, label: None, repeat: true })
            }
            // `outer: for x in xs { … }`, `outer: while c { … }` (2.0): a loop with a name.
            Tok::Ident(_)
                if matches!(self.nth(1), Tok::P(P::Colon))
                    && (matches!(self.nth(2), Tok::Kw(Kw::For | Kw::While))
                        || matches!(self.nth(2), Tok::Ident(w) if w == "repeat")) =>
            {
                let label = self.ident("the loop's name");
                self.bump();
                let mut stmt = self.stmt()?;
                match &mut stmt.kind {
                    StmtKind::For(f) => f.label = Some(label),
                    StmtKind::While(w) => w.label = Some(label),
                    _ => {}
                }
                stmt.kind
            }
            // `break`, `continue`, each with the loop's name or not (2.0).
            Tok::Ident(word)
                if (word == "break" || word == "continue")
                    && matches!(
                        self.nth(1),
                        Tok::Newline | Tok::Eof | Tok::Ident(_) | Tok::P(P::Semi | P::RBrace)
                    ) =>
            {
                let is_break = word == "break";
                self.bump();
                let label = matches!(self.tok(), Tok::Ident(_)).then(|| self.ident("the loop's name"));
                if is_break { StmtKind::Break(label) } else { StmtKind::Continue(label) }
            }
            // `guard let x = v else { return }`, `guard ok else { … }` (2.0).
            // `fallthrough` (Swift's): the next case's body runs too.
            Tok::Ident(word)
                if word == "fallthrough"
                    && matches!(self.nth(1), Tok::Newline | Tok::Eof | Tok::P(P::Semi | P::RBrace)) =>
            {
                self.bump();
                StmtKind::Fallthrough
            }
            // `func inner(…) { … }` in a body (Swift's nested function).
            Tok::Ident(word) if word == "func" && matches!(self.nth(1), Tok::Ident(_)) => {
                StmtKind::Func(Box::new(self.fn_decl()))
            }
            Tok::Ident(word) if word == "guard" && self.statement_word() => {
                self.bump();
                let cond = self.condition_list("`=` and the value to unwrap");
                if !self.eat_kw(Kw::Else) {
                    self.unexpected("`else` and the block that leaves (`guard … else { return }`)");
                }
                let otherwise = self.block();
                StmtKind::Guard(GuardStmt { cond, otherwise })
            }
            // `throw .offline`: an implicit member after a space, not `throw.offline`.
            Tok::Ident(word)
                if word == "throw"
                    && (self.statement_word()
                        || matches!(self.nth(1), Tok::P(P::Dot))
                            && self.tokens[(self.pos + 1).min(self.tokens.len() - 1)].space_before) =>
            {
                self.bump();
                StmtKind::Throw(self.expr(Ctx::Normal))
            }
            Tok::Ident(word) if word == "do" && matches!(self.nth(1), Tok::P(P::LBrace)) => {
                self.bump();
                let body = self.block();
                let mut catches = Vec::new();
                while matches!(self.tok(), Tok::Ident(w) if w == "catch") || (self.next_line_word("catch")) {
                    self.skip_newlines();
                    let keyword = self.bump();
                    let (mut name, mut ty, mut pattern) = (None, None, None);
                    if self.eat_kw(Kw::Let) {
                        name = Some(self.ident("the error's name"));
                        if self.eat_kw(Kw::As) {
                            ty = Some(self.type_expr());
                        }
                    } else if !self.at(P::LBrace) {
                        pattern = Some(self.pattern());
                    }
                    let body = self.block();
                    let span = keyword.to(body.span);
                    catches.push(Catch { keyword, name, ty, pattern, body, span });
                }
                StmtKind::Do(DoStmt { body, catches })
            }
            Tok::Kw(Kw::For) => {
                self.bump();
                let case = self.eat_kw(Kw::Case);
                let pattern = self.pattern();
                if !self.eat_kw(Kw::In) {
                    self.unexpected("`in` (`for item in items { … }`)");
                }
                let iter = self.expr(Ctx::Head);
                let filter = matches!(self.tok(), Tok::Ident(w) if w == "where").then(|| {
                    self.bump();
                    self.expr(Ctx::Head)
                });
                let body = self.block();
                StmtKind::For(ForStmt { pattern, case, filter, iter, body, label: None })
            }
            _ => {
                let expr = self.expr(Ctx::Normal);
                let (op, width) = match (self.tok(), self.nth(1)) {
                    (Tok::P(P::Eq), _) => (Some(AssignOp::Set), 1),
                    (Tok::P(P::PlusEq), _) => (Some(AssignOp::Add), 1),
                    (Tok::P(P::MinusEq), _) => (Some(AssignOp::Sub), 1),
                    (Tok::P(P::StarEq), _) => (Some(AssignOp::Mul), 1),
                    (Tok::P(P::SlashEq), _) => (Some(AssignOp::Div), 1),
                    (Tok::P(P::PercentEq), _) => (Some(AssignOp::Rem), 1),
                    (Tok::P(P::AmpEq), _) => (Some(AssignOp::BitAnd), 1),
                    (Tok::P(P::PipeEq), _) => (Some(AssignOp::BitOr), 1),
                    (Tok::P(P::CaretEq), _) => (Some(AssignOp::BitXor), 1),
                    (Tok::P(P::Lt), Tok::P(P::Le)) if self.joined() => (Some(AssignOp::Shl), 2),
                    (Tok::P(P::Gt), Tok::P(P::Ge)) if self.joined() => (Some(AssignOp::Shr), 2),
                    _ => (None, 0),
                };
                match op {
                    Some(op) => {
                        for _ in 0..width {
                            self.bump();
                        }
                        if !is_place(&expr) {
                            self.error(
                                Diagnostic::error(
                                    "B0101",
                                    expr.span,
                                    "only a name or its fields can be assigned",
                                )
                                .label("not a place")
                                .help("assign a state, a `var` or a field of one: `draft.text = value`")
                                .spec("73-reactivity-compile-time"),
                            );
                        }
                        let value = self.expr(Ctx::Normal);
                        StmtKind::Assign(AssignStmt {
                            span: expr.span.to(value.span),
                            target: expr,
                            op,
                            value,
                        })
                    }
                    None => StmtKind::Expr(expr),
                }
            }
        };
        Some(Stmt { kind, span: start.to(Span::new(self.prev_end(), self.prev_end())) })
    }

    // ---- patterns -----------------------------------------------------

    /// A statement word (`guard`, `throw`) followed by what it takes, not a value named so.
    fn statement_word(&self) -> bool {
        !matches!(
            self.nth(1),
            Tok::P(
                P::Eq
                    | P::Dot
                    | P::LParen
                    | P::PlusEq
                    | P::MinusEq
                    | P::StarEq
                    | P::SlashEq
                    | P::PercentEq
                    | P::AmpEq
                    | P::PipeEq
                    | P::CaretEq
                    | P::QuestionDot
            ) | Tok::Newline
                | Tok::Eof
        )
    }

    /// The next non-blank line starts with the word `word` (a `catch` after `}`).
    fn next_line_word(&self, word: &str) -> bool {
        let mut at = self.pos;
        while matches!(self.tokens[at].tok, Tok::Newline) {
            at += 1;
        }
        at > self.pos && matches!(&self.tokens[at].tok, Tok::Ident(w) if w == word)
    }

    fn pattern(&mut self) -> Pattern {
        // `case let .ready(x)`, `.ready(let x)`: Swift's `let` binds what Bloom's names bind.
        if self.at_kw(Kw::Let) || self.at_kw(Kw::Var) {
            self.bump();
        }
        let first = self.single_pattern();
        if !self.at(P::Pipe) {
            return first;
        }
        let mut alternatives = vec![first];
        while self.eat(P::Pipe) {
            alternatives.push(self.single_pattern());
        }
        let span = alternatives[0].span.to(alternatives.last().expect("two").span);
        Pattern { kind: PatternKind::Or(alternatives), span }
    }

    fn pattern_args(&mut self) -> Option<Vec<Pattern>> {
        let open = self.at(P::LParen).then(|| self.bump())?;
        let mut args = Vec::new();
        while !self.at(P::RParen) && !matches!(self.tok(), Tok::Eof) {
            args.push(self.pattern());
            if !self.eat(P::Comma) {
                break;
            }
        }
        self.expect_close(P::RParen, open);
        Some(args)
    }

    fn single_pattern(&mut self) -> Pattern {
        let start = self.span();
        let kind = match self.tok().clone() {
            Tok::Ident(name) if name == "_" => {
                self.bump();
                PatternKind::Wildcard
            }
            Tok::Ident(name) if is_upper(&name) && matches!(self.nth(1), Tok::P(P::Dot)) => {
                let ty = self.ident("a type");
                self.bump();
                let name = self.name_or_keyword("a case name");
                let args = self.pattern_args();
                PatternKind::Case { ty: Some(ty), name, args }
            }
            Tok::Ident(_) if matches!(self.nth(1), Tok::P(P::LParen)) => {
                let name = self.ident("a case name");
                let args = self.pattern_args();
                PatternKind::Case { ty: None, name, args }
            }
            Tok::Ident(_) => PatternKind::Bind(self.ident("a name")),
            // `let body = …`: a soft keyword binds as a name.
            Tok::Kw(kw) if is_soft(kw) => PatternKind::Bind(self.soft_name("a name")),
            Tok::P(P::Dot) => {
                self.bump();
                let name = self.name_or_keyword("a case name");
                let args = self.pattern_args();
                PatternKind::Case { ty: None, name, args }
            }
            Tok::Kw(Kw::None) => {
                self.bump();
                PatternKind::None
            }
            // `..<0`, `...9`: a range open below.
            Tok::P(P::DotDotLt | P::DotDotDot) => {
                let closed = self.at(P::DotDotDot);
                self.bump();
                PatternKind::Range { lo: None, hi: Some(Box::new(self.unary(Ctx::Head))), closed }
            }
            Tok::Int(_)
            | Tok::Float(_)
            | Tok::Str { .. }
            | Tok::Kw(Kw::True | Kw::False)
            | Tok::P(P::Minus) => {
                let literal = self.unary(Ctx::Head);
                // `2..<5`, `0...9`, `90...`: a range pattern (Swift's).
                if self.at(P::DotDotLt) || self.at(P::DotDotDot) {
                    let closed = self.at(P::DotDotDot);
                    self.bump();
                    let open = matches!(
                        self.tok(),
                        Tok::P(P::Colon | P::Comma | P::RParen | P::FatArrow) | Tok::Newline
                    ) || matches!(self.tok(), Tok::Ident(w) if w == "where");
                    let hi = (!open).then(|| Box::new(self.unary(Ctx::Head)));
                    PatternKind::Range { lo: Some(Box::new(literal)), hi, closed }
                } else {
                    PatternKind::Literal(Box::new(literal))
                }
            }
            Tok::P(P::LParen) => {
                let open = self.bump();
                let mut items = Vec::new();
                while !self.at(P::RParen) && !matches!(self.tok(), Tok::Eof) {
                    items.push(self.pattern());
                    if !self.eat(P::Comma) {
                        break;
                    }
                }
                self.expect_close(P::RParen, open);
                if items.len() == 1 {
                    let mut only = items.pop().expect("one");
                    only.span = start.to(Span::new(self.prev_end(), self.prev_end()));
                    return only;
                }
                PatternKind::Tuple(items)
            }
            Tok::P(P::LBrace) => {
                let open = self.bump();
                let mut fields = Vec::new();
                loop {
                    self.skip_newlines();
                    if self.at(P::RBrace) {
                        break;
                    }
                    let name = self.ident("a field name");
                    let sub = if self.eat(P::Colon) { Some(self.pattern()) } else { None };
                    fields.push((name, sub));
                    self.skip_newlines();
                    if !self.eat(P::Comma) {
                        break;
                    }
                }
                self.expect_close(P::RBrace, open);
                PatternKind::Record(fields)
            }
            _ => {
                self.unexpected("a pattern");
                PatternKind::Wildcard
            }
        };
        let mut pattern = Pattern { kind, span: start.to(Span::new(self.prev_end(), self.prev_end())) };
        // `let n?`, `(a?, b)`: Swift's optional pattern, the value when it is not `none` (the
        // `.some(p)` case, its name spanning the `?`).
        while self.at(P::Question) && !self.token().space_before {
            let question = self.bump();
            let span = pattern.span.to(question);
            let some = Ident { name: "some".into(), span: question };
            pattern =
                Pattern { kind: PatternKind::Case { ty: None, name: some, args: Some(vec![pattern]) }, span };
        }
        pattern
    }

    // ---- expressions --------------------------------------------------

    fn expr(&mut self, ctx: Ctx) -> Expr {
        match self.tok() {
            // `try g(a) + h(b)`, `try? f() ?? x` (Swift's): a `try` that starts an expression
            // covers all of it to its right, the conditional too. One inside an operand
            // (`a + try f()`) covers that operand (`unary`).
            Tok::Ident(word) if word == "try" && self.try_ahead() => {
                let start = self.bump();
                let kind = self.try_kind();
                let operand = self.expr(ctx);
                let span = start.to(operand.span);
                return self.expr_node(ExprKind::Throwing(kind, Box::new(operand)), span);
            }
            Tok::Kw(Kw::If) => {
                let expr = self.if_expr();
                return self.postfix_after(expr, ctx);
            }
            Tok::Kw(Kw::Match) => {
                let expr = self.match_expr();
                return self.postfix_after(expr, ctx);
            }
            _ => {}
        }
        let cond = self.binary(0, ctx);
        if self.at(P::Question) && self.token().space_before {
            self.bump();
            let then = self.expr(ctx);
            if self.expect(P::Colon, "`:` and the value when the condition is false").is_none() {
                return then;
            }
            let otherwise = self.expr(ctx);
            let span = cond.span.to(otherwise.span);
            return self
                .expr_node(ExprKind::Ternary(Box::new(cond), Box::new(then), Box::new(otherwise)), span);
        }
        cond
    }

    /// An `if` or `match` continued by a modifier (`if … { } else { }.padding("md")` is rare but legal).
    fn postfix_after(&mut self, expr: Expr, ctx: Ctx) -> Expr {
        if self.at(P::Dot) { self.postfix_loop(expr, ctx, None) } else { expr }
    }

    /// Whether the token after this one starts where this one ends (`>>`, `<<=`).
    fn joined(&self) -> bool {
        self.tokens.get(self.pos + 1).is_some_and(|next| next.span.start == self.token().span.end)
    }

    /// A binary operator here, and how many tokens it is (`<<` and `>>` are two `<`s or `>`s
    /// against each other, so a type's `Array<Array<Int>>` still closes).
    fn binary_op2(&self) -> Option<(BinaryOp, usize)> {
        match (self.tok(), self.nth(1)) {
            (Tok::P(P::Lt), Tok::P(P::Lt)) if self.joined() => return Some((BinaryOp::Shl, 2)),
            (Tok::P(P::Gt), Tok::P(P::Gt)) if self.joined() => return Some((BinaryOp::Shr, 2)),
            // `<<=` and `>>=` are assignments, never a comparison.
            (Tok::P(P::Lt), Tok::P(P::Le)) | (Tok::P(P::Gt), Tok::P(P::Ge)) if self.joined() => return None,
            _ => {}
        }
        self.binary_op().map(|op| (op, 1))
    }

    fn binary_op(&self) -> Option<BinaryOp> {
        Some(match self.tok() {
            Tok::P(P::Amp) => BinaryOp::BitAnd,
            Tok::P(P::Pipe) => BinaryOp::BitOr,
            Tok::P(P::Caret) => BinaryOp::BitXor,
            Tok::P(P::AmpPlus) => BinaryOp::WrapAdd,
            Tok::P(P::AmpMinus) => BinaryOp::WrapSub,
            Tok::P(P::AmpStar) => BinaryOp::WrapMul,
            Tok::P(P::Star) => BinaryOp::Mul,
            Tok::P(P::Slash) => BinaryOp::Div,
            Tok::P(P::Percent) => BinaryOp::Rem,
            Tok::P(P::Plus) => BinaryOp::Add,
            Tok::P(P::Minus) => BinaryOp::Sub,
            Tok::P(P::Lt) => BinaryOp::Lt,
            Tok::P(P::Le) => BinaryOp::Le,
            Tok::P(P::Gt) => BinaryOp::Gt,
            Tok::P(P::Ge) => BinaryOp::Ge,
            Tok::P(P::EqEq) => BinaryOp::Eq,
            Tok::P(P::Ne) => BinaryOp::Ne,
            Tok::P(P::EqEqEq) => BinaryOp::Identical,
            Tok::P(P::NeEq) => BinaryOp::NotIdentical,
            Tok::P(P::AndAnd) => BinaryOp::And,
            Tok::P(P::OrOr) => BinaryOp::Or,
            Tok::P(P::QuestionQuestion) => BinaryOp::Default,
            Tok::P(P::DotDotLt) => BinaryOp::HalfOpen,
            Tok::P(P::DotDotDot) => BinaryOp::Closed,
            _ => return None,
        })
    }

    /// A subscript's index: an expression, or a one-sided range (`2...`, `...n`, `..<n`).
    fn subscript_index(&mut self) -> Expr {
        if self.at(P::DotDotLt) || self.at(P::DotDotDot) {
            let closed = self.at(P::DotDotDot);
            let start = self.bump();
            let hi = self.binary(BinaryOp::Closed.precedence() + 1, Ctx::Normal);
            let span = start.to(hi.span);
            return self.expr_node(ExprKind::PartialRange { lo: None, hi: Some(Box::new(hi)), closed }, span);
        }
        let first = self.expr(Ctx::Normal);
        if self.at(P::DotDotDot) && matches!(self.nth(1), Tok::P(P::RBracket)) {
            let end = self.bump();
            let span = first.span.to(end);
            return self.expr_node(
                ExprKind::PartialRange { lo: Some(Box::new(first)), hi: None, closed: true },
                span,
            );
        }
        first
    }

    fn binary(&mut self, min: u8, ctx: Ctx) -> Expr {
        let outer = std::mem::replace(&mut self.leading, min == 0);
        let lhs = self.unary(ctx);
        self.leading = outer;
        self.binary_from(lhs, min, ctx)
    }

    /// The operators after `lhs` whose precedence is at least `min`, and their operands.
    fn binary_from(&mut self, mut lhs: Expr, min: u8, ctx: Ctx) -> Expr {
        loop {
            // `x is T`, at the comparisons' level.
            if min <= BinaryOp::Eq.precedence() && matches!(self.tok(), Tok::Ident(word) if word == "is") {
                self.bump();
                let ty = self.type_expr();
                let span = lhs.span.to(ty.span);
                lhs = self.expr_node(ExprKind::Is(Box::new(lhs), ty), span);
                continue;
            }
            // `x as? T` and `x as! T`, at the comparisons' level too.
            if min <= BinaryOp::Eq.precedence()
                && matches!(self.tok(), Tok::Kw(Kw::As))
                && matches!(self.nth(1), Tok::P(P::Question | P::Bang))
            {
                self.bump();
                let forced = matches!(self.tok(), Tok::P(P::Bang));
                self.bump();
                let ty = self.type_expr();
                let span = lhs.span.to(ty.span);
                lhs = self.expr_node(ExprKind::CastAs(Box::new(lhs), ty, forced), span);
                continue;
            }
            let Some((op, width)) = self.binary_op2() else { break };
            let prec = op.precedence();
            if prec < min {
                break;
            }
            // `xs[2...]`: a one-sided range, the subscript's to read.
            if op == BinaryOp::Closed && matches!(self.nth(1), Tok::P(P::RBracket)) {
                break;
            }
            let mut op_span = self.bump();
            if width == 2 {
                op_span = op_span.to(self.bump());
            }
            let rhs =
                if op == BinaryOp::Default { self.binary(prec, ctx) } else { self.binary(prec + 1, ctx) };
            // Comparisons do not chain: `a < b < c` says nothing clear.
            if matches!(prec, 4 | 5)
                && let ExprKind::Binary(inner, _, _) = &lhs.kind
                && inner.precedence() == prec
            {
                self.error(
                    Diagnostic::error(
                        "B0101",
                        op_span,
                        format!("`{}` cannot follow another comparison", op.text()),
                    )
                    .label("comparisons do not chain")
                    .help("join two comparisons with `&&`: `a < b && b < c`")
                    .spec("61-precedence-high-to-low"),
                );
            }
            // Ranges do not chain either (Swift's range operators are not associative).
            if op.is_range()
                && let ExprKind::Binary(inner, _, _) = &lhs.kind
                && inner.is_range()
            {
                self.error(
                    Diagnostic::error(
                        "B0101",
                        op_span,
                        format!("`{}` cannot follow another range", op.text()),
                    )
                    .label("ranges do not chain")
                    .help("write one range: `a..<b`")
                    .spec("61-precedence-high-to-low"),
                );
            }
            let span = lhs.span.to(rhs.span);
            lhs = self.expr_node(ExprKind::Binary(op, Box::new(lhs), Box::new(rhs)), span);
        }
        lhs
    }

    /// After `try`: `?` (`try?`), `!` (`try!`) against it, or a plain `try`.
    fn try_kind(&mut self) -> TryKind {
        if self.at(P::Question) && !self.token().space_before {
            self.bump();
            TryKind::Optional
        } else if self.at(P::Bang) && !self.token().space_before {
            self.bump();
            TryKind::Force
        } else {
            TryKind::Plain
        }
    }

    fn unary(&mut self, ctx: Ctx) -> Expr {
        let start = self.span();
        match self.tok() {
            // `...n`, `..<n` outside a subscript: read whole, so the checker says where one goes.
            Tok::P(P::DotDotLt | P::DotDotDot) => self.subscript_index(),
            Tok::P(P::Bang) => {
                self.bump();
                let operand = self.unary(ctx);
                let span = start.to(operand.span);
                self.expr_node(ExprKind::Unary(UnaryOp::Not, Box::new(operand)), span)
            }
            Tok::P(P::Minus) => {
                self.bump();
                let operand = self.unary(ctx);
                let span = start.to(operand.span);
                self.expr_node(ExprKind::Unary(UnaryOp::Neg, Box::new(operand)), span)
            }
            // `~x`: an `Int`'s bits inverted.
            Tok::P(P::Tilde) => {
                self.bump();
                let operand = self.unary(ctx);
                let span = start.to(operand.span);
                self.expr_node(ExprKind::Unary(UnaryOp::BitNot, Box::new(operand)), span)
            }
            // `&x` (Swift's): a place passed to an `inout` parameter.
            Tok::P(P::Amp) => {
                self.bump();
                let operand = self.unary(ctx);
                let span = start.to(operand.span);
                self.expr_node(ExprKind::InOut(Box::new(operand)), span)
            }
            // `try f()`, `try? f()`, `try! f()` (2.0).
            Tok::Ident(word) if word == "try" && self.try_ahead() => {
                self.bump();
                let kind = self.try_kind();
                let operand = self.unary(ctx);
                let span = start.to(operand.span);
                self.expr_node(ExprKind::Throwing(kind, Box::new(operand)), span)
            }
            Tok::Kw(Kw::Await) => {
                let leading = std::mem::replace(&mut self.leading, false);
                self.bump();
                let primary = self.primary(ctx);
                let operand = self.postfix_loop(primary, ctx, Some(start));
                if contains_await_marker(&operand) {
                    // `await f()?` is `(await f())?`: the await was applied inside the chain.
                    return operand;
                }
                // `await a() + b()` (Swift's): at an expression's start, `await` covers the
                // operators to its right, each async call among them awaited.
                let operand = if leading && self.binary_op2().is_some() {
                    self.binary_from(operand, 0, ctx)
                } else {
                    operand
                };
                let span = start.to(operand.span);
                self.expr_node(ExprKind::Await(Box::new(operand)), span)
            }
            _ => {
                let primary = self.primary(ctx);
                self.postfix_loop(primary, ctx, None)
            }
        }
    }

    fn deprecate(&mut self, form: Deprecated, span: Span) {
        match self.deprecated.iter_mut().find(|(f, _, _)| *f == form) {
            Some((_, _, count)) => *count += 1,
            None => self.deprecated.push((form, span, 1)),
        }
    }

    /// `try` starts a throwing expression, not a value named `try`.
    fn try_ahead(&self) -> bool {
        let next = &self.tokens[self.pos + 1];
        match &next.tok {
            Tok::P(P::Question | P::Bang) => !next.space_before,
            Tok::Ident(_) | Tok::Kw(Kw::Await) | Tok::P(P::Dot | P::LParen | P::LBracket) => {
                next.space_before
            }
            _ => false,
        }
    }

    /// `switch x { case .a, .b: … case let .c(v) where v > 0: … default: … }` (2.0): a
    /// `match` whose arms run to the next `case`.
    fn switch_expr(&mut self) -> Expr {
        let start = self.bump();
        let scrutinee = self.expr(Ctx::Head);
        let mut arms = Vec::new();
        if let Some(open) = self.expect(P::LBrace, "`{` and the switch's `case`s") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                let arm_start = self.span();
                let pattern = if self.at_kw(Kw::Default) {
                    let span = self.bump();
                    Pattern { kind: PatternKind::Wildcard, span }
                } else if self.eat_kw(Kw::Case) {
                    // `case .a, .b:`: either.
                    let first = self.pattern();
                    let mut alternatives = vec![first];
                    while self.eat(P::Comma) {
                        self.skip_newlines();
                        alternatives.push(self.pattern());
                    }
                    if alternatives.len() == 1 {
                        alternatives.pop().expect("one")
                    } else {
                        let span = alternatives[0].span.to(alternatives.last().expect("two").span);
                        Pattern { kind: PatternKind::Or(alternatives), span }
                    }
                } else {
                    let span = self.span();
                    self.error(
                        Diagnostic::error(
                            "B0101",
                            span,
                            format!("expected `case` or `default`, found {}", describe(self.tok())),
                        )
                        .label("a switch's arm starts with `case`")
                        .help("write `case .ready(let value):`")
                        .spec("3-grammar-ebnf"),
                    );
                    self.recover_line();
                    continue;
                };
                let guard = if matches!(self.tok(), Tok::Ident(w) if w == "where") {
                    self.bump();
                    Some(self.expr(Ctx::Head))
                } else {
                    None
                };
                self.expect(P::Colon, "`:` and the case's statements");
                let body_start = self.span();
                let mut stmts = Vec::new();
                self.skip_newlines();
                while !self.at(P::RBrace) && !self.at_kw(Kw::Case) && !self.at_kw(Kw::Default) {
                    if matches!(self.tok(), Tok::Eof) {
                        break;
                    }
                    let before = self.pos;
                    if let Some(stmt) = self.stmt() {
                        stmts.push(stmt);
                    }
                    self.member_end();
                    if self.pos == before {
                        self.bump();
                    }
                    self.skip_newlines();
                }
                let end = Span::new(self.prev_end(), self.prev_end());
                // `break` last in a case: the case ends there anyway (alone: an empty case).
                if matches!(stmts.last(), Some(Stmt { kind: StmtKind::Break(None), .. })) {
                    stmts.pop();
                }
                let body = match stmts.as_slice() {
                    [Stmt { kind: StmtKind::Expr(_), .. }] => {
                        let Some(Stmt { kind: StmtKind::Expr(expr), .. }) = stmts.pop() else {
                            unreachable!()
                        };
                        ArmBody::Expr(expr)
                    }
                    _ => ArmBody::Block(Block { stmts, span: body_start.to(end) }),
                };
                arms.push(Arm { pattern, guard, body, span: arm_start.to(end) });
            }
            self.expect_close(P::RBrace, open);
        }
        let end = Span::new(self.prev_end(), self.prev_end());
        let kind = ExprKind::Match(MatchExpr { scrutinee: Box::new(scrutinee), arms, switch: true });
        self.expr_node(kind, start.to(end))
    }

    /// Calls, members, indexing, `?` and trailing closures after `expr`.
    /// Under `await`, the first `?` applies to the awaited value:
    /// `await f()?` is `(await f())?`.
    /// `Button { … } label: { … }` (2.0): the trailing closures after the first, each a
    /// labelled argument written after it (on the same line). Gives the last one's span.
    fn labelled_trailing(&mut self, args: &mut Vec<Arg>) -> Option<Span> {
        let mut end = None;
        while matches!(self.tok(), Tok::Ident(_))
            && matches!(self.nth(1), Tok::P(P::Colon))
            && matches!(self.nth(2), Tok::P(P::LBrace))
            && !self.at_line_start()
        {
            let label = self.ident("a closure's label");
            self.bump();
            let closure = self.closure();
            let (span, closure_span) = (label.span.to(closure.span), closure.span);
            let value = self.expr_node(ExprKind::Closure(closure), closure_span);
            args.push(Arg { label: Some(label), spread: false, value, span });
            end = Some(span);
        }
        end
    }

    fn postfix_loop(&mut self, mut expr: Expr, ctx: Ctx, mut awaiting: Option<Span>) -> Expr {
        loop {
            match self.tok() {
                Tok::P(P::LParen)
                    if !self.token().space_before
                        || matches!(expr.kind, ExprKind::Name(_) | ExprKind::Field(..)) =>
                {
                    let (mut args, end) = self.args();
                    let trailing = if ctx == Ctx::Normal && self.at(P::LBrace) {
                        Some(Box::new(self.closure()))
                    } else {
                        None
                    };
                    let end = trailing.as_ref().map_or(end, |c| c.span);
                    let end = if trailing.is_some() {
                        self.labelled_trailing(&mut args).unwrap_or(end)
                    } else {
                        end
                    };
                    let span = expr.span.to(end);
                    expr = self.expr_node(
                        ExprKind::Call(Call {
                            callee: Box::new(expr),
                            args,
                            parens: true,
                            trailing,
                            optional: false,
                        }),
                        span,
                    );
                }
                Tok::P(P::LBrace) if ctx == Ctx::Normal && is_callee(&expr) => {
                    let closure = self.closure();
                    let mut args = Vec::new();
                    let end = self.labelled_trailing(&mut args).unwrap_or(closure.span);
                    let span = expr.span.to(end);
                    expr = self.expr_node(
                        ExprKind::Call(Call {
                            callee: Box::new(expr),
                            args,
                            parens: false,
                            trailing: Some(Box::new(closure)),
                            optional: false,
                        }),
                        span,
                    );
                }
                Tok::P(P::Dot) => {
                    self.bump();
                    let name = match self.tok().clone() {
                        Tok::Int(index) => {
                            let span = self.bump();
                            Ident { name: index.to_string(), span }
                        }
                        _ => self.name_or_keyword("a member name"),
                    };
                    let span = expr.span.to(name.span);
                    expr = self.expr_node(ExprKind::Field(Box::new(expr), name), span);
                }
                Tok::P(P::QuestionDot) if matches!(self.nth(1), Tok::P(P::LParen)) => {
                    // `f?.(…)`: a call only when `f` is not `none`.
                    self.bump();
                    let (args, end) = self.args();
                    let span = expr.span.to(end);
                    expr = self.expr_node(
                        ExprKind::Call(Call {
                            callee: Box::new(expr),
                            args,
                            parens: true,
                            trailing: None,
                            optional: true,
                        }),
                        span,
                    );
                }
                Tok::P(P::QuestionDot) => {
                    self.bump();
                    // `c?.0`: a tuple's member, when the tuple is there.
                    let name = match self.tok().clone() {
                        Tok::Int(index) => {
                            let span = self.bump();
                            Ident { name: index.to_string(), span }
                        }
                        _ => self.name_or_keyword("a member name"),
                    };
                    let span = expr.span.to(name.span);
                    expr = self.expr_node(ExprKind::OptField(Box::new(expr), name), span);
                }
                // `x[keyPath: kp]` (Swift's): the field a key path names.
                Tok::P(P::LBracket)
                    if !self.token().space_before
                        && matches!(self.nth(1), Tok::Ident(word) if word == "keyPath")
                        && matches!(self.nth(2), Tok::P(P::Colon)) =>
                {
                    let open = self.bump();
                    self.bump();
                    self.bump();
                    let key = self.expr(Ctx::Normal);
                    self.expect_close(P::RBracket, open);
                    let span = expr.span.to(Span::new(self.prev_end(), self.prev_end()));
                    expr = self.expr_node(ExprKind::KeyPathIndex(Box::new(expr), Box::new(key)), span);
                }
                Tok::P(P::LBracket) if !self.token().space_before => {
                    let open = self.bump();
                    let first = self.subscript_index();
                    // `grid[r, c]`: a subscript's arguments, read as a tuple of them.
                    let index = if self.at(P::Comma) {
                        let mut items = vec![first];
                        while self.eat(P::Comma) {
                            items.push(self.expr(Ctx::Normal));
                        }
                        let span = items[0].span.to(Span::new(self.prev_end(), self.prev_end()));
                        self.expr_node(ExprKind::Tuple(items, Vec::new()), span)
                    } else {
                        first
                    };
                    self.expect_close(P::RBracket, open);
                    let span = expr.span.to(Span::new(self.prev_end(), self.prev_end()));
                    expr = self.expr_node(ExprKind::Index(Box::new(expr), Box::new(index)), span);
                }
                // `x!` (2.0): a force unwrap, written against its operand as Swift's is.
                Tok::P(P::Bang) if !self.token().space_before => {
                    let end = self.bump();
                    let span = expr.span.to(end);
                    expr = self.expr_node(ExprKind::Force(Box::new(expr)), span);
                }
                // `xs?[i]`: an optional subscript, as Swift's (not `xs?` then `[i]`).
                Tok::P(P::Question)
                    if !self.token().space_before
                        && matches!(self.nth(1), Tok::P(P::LBracket))
                        && self.tokens.get(self.pos + 1).is_some_and(|t| !t.space_before) =>
                {
                    self.bump();
                    let open = self.bump();
                    let index = self.expr(Ctx::Normal);
                    self.expect_close(P::RBracket, open);
                    let span = expr.span.to(Span::new(self.prev_end(), self.prev_end()));
                    expr = self.expr_node(ExprKind::OptIndex(Box::new(expr), Box::new(index)), span);
                }
                // `f?()` (Swift's optional call): a call only when `f` is not `none`, as `f?.()`.
                Tok::P(P::Question)
                    if !self.token().space_before
                        && matches!(self.nth(1), Tok::P(P::LParen))
                        && self.tokens.get(self.pos + 1).is_some_and(|t| !t.space_before) =>
                {
                    self.bump();
                    let (args, end) = self.args();
                    let span = expr.span.to(end);
                    expr = self.expr_node(
                        ExprKind::Call(Call {
                            callee: Box::new(expr),
                            args,
                            parens: true,
                            trailing: None,
                            optional: true,
                        }),
                        span,
                    );
                }
                Tok::P(P::Question) if !self.token().space_before => {
                    let end = self.bump();
                    if let Some(keyword) = awaiting.take() {
                        let span = keyword.to(expr.span);
                        expr = self.expr_node(ExprKind::Await(Box::new(expr)), span);
                    }
                    let span = expr.span.to(end);
                    expr = self.expr_node(ExprKind::Try(Box::new(expr)), span);
                }
                _ => break,
            }
        }
        expr
    }

    fn args(&mut self) -> (Vec<Arg>, Span) {
        let open = self.bump();
        let mut args = Vec::new();
        while !self.at(P::RParen) && !matches!(self.tok(), Tok::Eof) {
            let start = self.span();
            if self.eat(P::DotDot) {
                let value = self.expr(Ctx::Normal);
                args.push(Arg { label: None, spread: true, span: start.to(value.span), value });
            } else {
                let labelled = matches!(self.tok(), Tok::Ident(_) | Tok::Kw(_))
                    && matches!(self.nth(1), Tok::P(P::Colon));
                let label = if labelled {
                    let label = self.name_or_keyword("a label");
                    self.bump();
                    Some(label)
                } else {
                    None
                };
                // `@available(*, deprecated)`: `*` (every platform) as an argument of its own.
                let star = label.is_none()
                    && self.in_attribute
                    && self.at(P::Star)
                    && matches!(self.nth(1), Tok::P(P::Comma | P::RParen));
                let value = if star {
                    let span = self.bump();
                    self.expr_node(ExprKind::Name("*".into()), span)
                } else {
                    match self.operator_function() {
                        Some(value) => value,
                        None => self.expr(Ctx::Normal),
                    }
                };
                args.push(Arg { label, spread: false, span: start.to(value.span), value });
            }
            if !self.eat(P::Comma) {
                break;
            }
        }
        self.expect_close(P::RParen, open);
        (args, open.to(Span::new(self.prev_end(), self.prev_end())))
    }

    /// `{ [params in] stmts }`
    /// Whether the `{` here opens a record: a key (a name, a keyword or a string) and
    /// `:`, or `..`, first, and no closure's `in` on its first line (`{ x: Int in … }`).
    fn record_ahead(&self) -> bool {
        let mut at = 1;
        while matches!(self.nth(at), Tok::Newline) {
            at += 1;
        }
        let keyed = match self.nth(at) {
            Tok::P(P::DotDot) => return true,
            Tok::Ident(_) | Tok::Kw(_) | Tok::Str { .. } => matches!(self.nth(at + 1), Tok::P(P::Colon)),
            _ => false,
        };
        if !keyed {
            return false;
        }
        let mut depth = 0usize;
        loop {
            at += 1;
            match self.nth(at) {
                Tok::P(P::LParen | P::LBracket | P::LBrace) => depth += 1,
                Tok::P(P::RParen | P::RBracket) => depth = depth.saturating_sub(1),
                Tok::P(P::RBrace) if depth == 0 => return true,
                Tok::P(P::RBrace) => depth -= 1,
                Tok::Kw(Kw::In) if depth == 0 => return false,
                Tok::Newline if depth == 0 => return true,
                Tok::Eof => return true,
                _ => {}
            }
        }
    }

    /// `{ key: value, "quoted-key": v, ..spread }`
    fn record(&mut self) -> Expr {
        let open = self.bump();
        let mut entries = Vec::new();
        loop {
            self.skip_newlines();
            if self.at(P::RBrace) || matches!(self.tok(), Tok::Eof) {
                break;
            }
            if self.eat(P::DotDot) {
                entries.push(RecordEntry::Spread(self.expr(Ctx::Normal)));
            } else {
                let span = self.span();
                let name = match self.tok() {
                    Tok::Ident(name) => Some(name.clone()),
                    Tok::Kw(kw) => Some(self.keyword_text(*kw)),
                    Tok::Str { parts, .. } if parts.iter().all(|p| matches!(p, RawPart::Text(_))) => Some(
                        parts
                            .iter()
                            .map(|p| if let RawPart::Text(t) = p { t.as_str() } else { "" })
                            .collect(),
                    ),
                    _ => None,
                };
                let Some(name) = name else {
                    self.unexpected("a key (`name: value`) or `..spread`");
                    self.recover_to_close();
                    break;
                };
                self.bump();
                self.expect(P::Colon, "`:` and the value");
                let value = self.expr(Ctx::Normal);
                entries.push(RecordEntry::Field { key: Ident { name, span }, value });
            }
            self.skip_newlines();
            if !self.eat(P::Comma) {
                self.skip_newlines();
                if !self.at(P::RBrace) {
                    self.unexpected("`,` or `}`");
                    self.recover_to_close();
                }
                break;
            }
        }
        self.expect_close(P::RBrace, open);
        let span = open.to(Span::new(self.prev_end(), self.prev_end()));
        self.expr_node(ExprKind::Record(entries), span)
    }

    fn closure(&mut self) -> Closure {
        let open = self.bump();
        let mut params = Vec::new();
        let mut has_in = false;
        // `{ a, b: T in …`: read the parameters, or go back when there is no `in`.
        let save = self.pos;
        let quiet = self.diagnostics.len();
        let was_panicking = self.panicking;
        self.skip_newlines();
        let mut ret = None;
        // `{ () -> T in … }`: no parameter, and the result's type.
        if matches!(self.tok(), Tok::P(P::LParen)) && matches!(self.nth(1), Tok::P(P::RParen)) {
            self.bump();
            self.bump();
            if self.eat(P::Arrow) {
                ret = Some(self.type_expr());
            }
            if self.at_kw(Kw::In) {
                self.bump();
                has_in = true;
            }
        }
        // A parameter's name: an identifier, or a keyword that never starts an expression (`{ body in … }`, `{ type in … }`).
        let param_name = |tok: &Tok| match tok {
            Tok::Ident(_) => true,
            Tok::Kw(kw) => is_soft(*kw),
            _ => false,
        };
        let tuple = !has_in && matches!(self.tok(), Tok::P(P::LParen)) && param_name(self.nth(1));
        if tuple {
            self.bump();
        }
        if !has_in && param_name(self.tok()) {
            while param_name(self.tok()) {
                let name = self.name_or_keyword("a parameter");
                let ty = if self.at(P::Colon) {
                    self.bump();
                    Some(self.type_expr())
                } else {
                    None
                };
                params.push(ClosureParam { name, ty });
                if !self.eat(P::Comma) {
                    break;
                }
            }
            if tuple && !self.eat(P::RParen) {
                params.clear();
            }
            // `{ (a: Int) -> String in … }`.
            if tuple && !params.is_empty() && self.eat(P::Arrow) {
                ret = Some(self.type_expr());
            }
            if self.at_kw(Kw::In) && (!tuple || !params.is_empty()) {
                self.bump();
                has_in = true;
            }
        }
        // `{ (post: Post) in … }`: one parameter in parentheses (Swift's way), not a 1-tuple; and
        // `{ (ok: Bool, s: String) in … }`, typed, Swift's parameter list, not a tuple's names (a
        // function of one tuple still takes it apart: `splat_closures`).
        let tuple = tuple && has_in && params.len() != 1 && params.iter().all(|p| p.ty.is_none());
        if !has_in {
            params.clear();
            ret = None;
            self.pos = save;
            self.diagnostics.truncate(quiet);
            self.panicking = was_panicking;
        }
        self.shorthand.push(0);
        let body = self.stmts_until_close();
        let shorthand = self.shorthand.pop().unwrap_or(0);
        if !has_in {
            // `{ $0.id == id }`: the parameters it names, `$0` up to the last.
            params = (0..shorthand)
                .map(|n| ClosureParam { name: Ident { name: format!("${n}"), span: open }, ty: None })
                .collect();
        }
        self.expect_close(P::RBrace, open);
        Closure {
            params,
            has_in,
            tuple,
            ret,
            body,
            span: open.to(Span::new(self.prev_end(), self.prev_end())),
            operator: None,
        }
    }

    /// `+` as an argument (`reduce(0, +)`, `sorted(by: <)`) or in parentheses (`(+)`): an
    /// arithmetic or comparison operator directly before `,` or `)` is Swift's operator
    /// function, the closure `{ $0 + $1 }`.
    fn operator_function(&mut self) -> Option<Expr> {
        let op = self.binary_op().filter(|op| {
            matches!(
                op,
                BinaryOp::Mul
                    | BinaryOp::Div
                    | BinaryOp::Rem
                    | BinaryOp::Add
                    | BinaryOp::Sub
                    | BinaryOp::Lt
                    | BinaryOp::Le
                    | BinaryOp::Gt
                    | BinaryOp::Ge
                    | BinaryOp::Eq
                    | BinaryOp::Ne
            )
        })?;
        if !matches!(self.nth(1), Tok::P(P::Comma | P::RParen)) {
            return None;
        }
        let span = self.bump();
        let param = |n: u32| ClosureParam { name: Ident { name: format!("${n}"), span }, ty: None };
        let lhs = self.expr_node(ExprKind::Name("$0".into()), span);
        let rhs = self.expr_node(ExprKind::Name("$1".into()), span);
        let body = self.expr_node(ExprKind::Binary(op, Box::new(lhs), Box::new(rhs)), span);
        let closure = Closure {
            params: vec![param(0), param(1)],
            has_in: false,
            tuple: false,
            ret: None,
            body: vec![Stmt { kind: StmtKind::Expr(body), span }],
            span,
            operator: Some(op),
        };
        Some(self.expr_node(ExprKind::Closure(closure), span))
    }

    /// What `if let` / `guard let` unwraps: `= value`, or, after a bare name, the name itself
    /// (Swift 5.7's `if let x { … }`, `guard let x else { … }`). The shorthand's value has the
    /// pattern's span, which is how `bloom fmt` prints it back.
    fn let_value(&mut self, pattern: &Pattern, expected: &str) -> Expr {
        if let PatternKind::Bind(name) = &pattern.kind
            && !self.at(P::Eq)
        {
            return self.expr_node(ExprKind::Name(name.name.clone()), pattern.span);
        }
        self.expect(P::Eq, expected);
        self.expr(Ctx::Head)
    }

    /// One clause of a condition: `let pattern = value`, or a `Bool`.
    fn condition(&mut self, expected: &str) -> Cond {
        // `case .ready(let x) = load` (Swift's): a pattern the value matches.
        if self.eat_kw(Kw::Case) {
            let pattern = self.pattern();
            self.expect(P::Eq, "`=` and the value to match");
            return Cond::Case(pattern, Box::new(self.expr(Ctx::Head)));
        }
        if self.eat_kw(Kw::Let) {
            let pattern = self.pattern();
            let value = self.let_value(&pattern, expected);
            Cond::Let(pattern, Box::new(value))
        } else {
            Cond::Expr(Box::new(self.expr(Ctx::Head)))
        }
    }

    /// An `if`'s, `guard`'s or `while`'s condition: one clause, or Swift's list of them
    /// (`let a = x, let b = a.y, b > 0`).
    fn condition_list(&mut self, expected: &str) -> Cond {
        let first = self.condition(expected);
        if !self.at(P::Comma) {
            return first;
        }
        let mut clauses = vec![first];
        while self.eat(P::Comma) {
            self.skip_newlines();
            clauses.push(self.condition(expected));
        }
        Cond::List(clauses)
    }

    fn if_expr(&mut self) -> Expr {
        let start = self.bump();
        let cond = self.condition_list("`=` and the value to match");
        let then = self.block();
        let otherwise = if self.next_line_is(Kw::Else) {
            self.skip_newlines();
            self.bump();
            if self.at_kw(Kw::If) {
                Some(Box::new(Else::If(self.if_expr())))
            } else {
                Some(Box::new(Else::Block(self.block())))
            }
        } else {
            None
        };
        let end = Span::new(self.prev_end(), self.prev_end());
        self.expr_node(ExprKind::If(IfExpr { cond, then, otherwise }), start.to(end))
    }

    fn match_expr(&mut self) -> Expr {
        let start = self.bump();
        self.deprecate(Deprecated::Match, start);
        let scrutinee = self.expr(Ctx::Head);
        let mut arms = Vec::new();
        if let Some(open) = self.expect(P::LBrace, "`{` and the match's `case` arms") {
            self.skip_newlines();
            let mut last = usize::MAX;
            while !self.at(P::RBrace) && !matches!(self.tok(), Tok::Eof) {
                // A member refused without consuming a token is skipped, not retried forever.
                if self.stalled(&mut last) {
                    self.bump();
                    continue;
                }
                let arm_start = self.span();
                if !self.eat_kw(Kw::Case) {
                    let span = self.span();
                    self.error(
                        Diagnostic::error(
                            "B0101",
                            span,
                            format!("expected `case`, found {}", describe(self.tok())),
                        )
                        .label("a match arm starts with `case`")
                        .help("write `case .ready(value) => …`")
                        .spec("3-grammar-ebnf"),
                    );
                    self.recover_line();
                    continue;
                }
                let pattern = self.pattern();
                let guard = if self.eat_kw(Kw::If) { Some(self.expr(Ctx::Head)) } else { None };
                self.expect(P::FatArrow, "`=>` and the arm's value");
                let body = if self.at(P::LBrace) {
                    ArmBody::Block(self.block())
                } else {
                    // `case .ok(_) => draft = Draft()`: an arm may be one statement.
                    match self.stmt() {
                        Some(Stmt { kind: StmtKind::Expr(expr), .. }) => ArmBody::Expr(expr),
                        Some(stmt) => ArmBody::Block(Block { span: stmt.span, stmts: vec![stmt] }),
                        None => ArmBody::Block(Block { stmts: Vec::new(), span: self.span() }),
                    }
                };
                arms.push(Arm {
                    pattern,
                    guard,
                    body,
                    span: arm_start.to(Span::new(self.prev_end(), self.prev_end())),
                });
                self.eat(P::Comma);
                self.member_end();
            }
            self.expect_close(P::RBrace, open);
        }
        let end = Span::new(self.prev_end(), self.prev_end());
        self.expr_node(
            ExprKind::Match(MatchExpr { scrutinee: Box::new(scrutinee), arms, switch: false }),
            start.to(end),
        )
    }

    fn primary(&mut self, ctx: Ctx) -> Expr {
        let start = self.span();
        match self.tok().clone() {
            // `switch x {`, and `switch (a, b) {` over a tuple (a space before the `(`; `switch(x)`
            // is a call of something named so).
            Tok::Ident(word)
                if word == "switch"
                    && (!matches!(
                        self.nth(1),
                        Tok::P(P::Eq | P::Dot | P::LParen | P::Comma | P::RParen)
                    ) || matches!(self.nth(1), Tok::P(P::LParen))
                        && self.tokens[(self.pos + 1).min(self.tokens.len() - 1)].space_before) =>
            {
                self.switch_expr()
            }
            // `import("./X")`: a dynamic import, a call TS types (`lazy(() => import("./X"))`).
            Tok::Kw(Kw::Import) if matches!(self.nth(1), Tok::P(P::LParen)) => {
                self.bump();
                self.expr_node(ExprKind::Name("import".into()), start)
            }
            // `type`, `body`, …: a name where a value goes (a prop or field of a TS API). Not
            // `body {` or `view X`, which start a member or a declaration, not a value.
            Tok::Kw(kw)
                if is_soft(kw)
                    && !(matches!(kw, Kw::Body) && matches!(self.nth(1), Tok::P(P::LBrace)))
                    && !(matches!(kw, Kw::View | Kw::Screen | Kw::Layout)
                        && matches!(self.nth(1), Tok::Ident(_))) =>
            {
                let ident = self.name_or_keyword("a name");
                self.expr_node(ExprKind::Name(ident.name), start)
            }
            Tok::Int(value) => {
                self.bump();
                self.expr_node(ExprKind::Int(value), start)
            }
            Tok::Float(value) => {
                self.bump();
                self.expr_node(ExprKind::Float(value), start)
            }
            Tok::Kw(Kw::True) => {
                self.bump();
                self.expr_node(ExprKind::Bool(true), start)
            }
            Tok::Kw(Kw::False) => {
                self.bump();
                self.expr_node(ExprKind::Bool(false), start)
            }
            Tok::Kw(Kw::None) => {
                self.bump();
                self.expr_node(ExprKind::None, start)
            }
            Tok::Str { parts, raw } => {
                self.bump();
                let parts = parts
                    .into_iter()
                    .map(|part| match part {
                        RawPart::Text(text) => StrPart::Text(text),
                        RawPart::Interp(span) => StrPart::Interp(self.interpolation(span)),
                    })
                    .collect();
                self.expr_node(ExprKind::Str { parts, raw }, start)
            }
            Tok::Ident(name) => {
                if is_upper(&name) && self.at_type_application() {
                    let ident = self.ident("a type");
                    self.bump();
                    let mut args = Vec::new();
                    loop {
                        args.push(self.type_expr());
                        if !self.eat(P::Comma) {
                            break;
                        }
                    }
                    self.expect(P::Gt, "`>`");
                    let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                    return self.expr_node(ExprKind::TypeApply { name: ident, args }, span);
                }
                self.bump();
                self.expr_node(ExprKind::Name(name), start)
            }
            Tok::P(P::Dot) => {
                self.bump();
                let name = self.name_or_keyword("a case name after `.`");
                let span = start.to(name.span);
                self.expr_node(ExprKind::ImplicitMember(name), span)
            }
            Tok::P(P::Backslash) => {
                self.bump();
                let root = match self.tok() {
                    Tok::Ident(name) if is_upper(name) => Some(self.ident("a type")),
                    _ => None,
                };
                let mut path = Vec::new();
                let mut chained = Vec::new();
                loop {
                    // `\.author.name`, `\.author?.name` (after the first segment).
                    let optional = !path.is_empty() && self.at(P::QuestionDot);
                    if !(self.at(P::Dot) || optional)
                        || (!path.is_empty() || root.is_some()) && self.token().space_before
                    {
                        break;
                    }
                    self.bump();
                    path.push(self.ident("a field (`\\.likes`)"));
                    chained.push(optional);
                    if !matches!(self.tok(), Tok::P(P::Dot | P::QuestionDot)) {
                        break;
                    }
                }
                if path.is_empty() {
                    self.unexpected("`.field` after `\\` (`\\.likes`, `\\Prefs.likes`)");
                }
                let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                self.expr_node(ExprKind::KeyPath { root, path, chained }, span)
            }
            // `$0`: a closure's shorthand parameter.
            Tok::P(P::Dollar)
                if matches!(self.nth(1), Tok::Int(_)) && !self.tokens[self.pos + 1].space_before =>
            {
                self.bump();
                let Tok::Int(n) = *self.tok() else { unreachable!("an Int") };
                let start = start.to(self.bump());
                let n = u32::try_from(n).unwrap_or(u32::MAX);
                match self.shorthand.last_mut() {
                    Some(count) => *count = (*count).max(n.saturating_add(1)),
                    None => self.error(
                        Diagnostic::error("B0101", start, format!("`${n}` outside a closure"))
                            .label("a shorthand parameter names a closure's argument")
                            .help("write it inside `{ … }`, or name the parameter: `{ x in … }`")
                            .spec("3-grammar-ebnf"),
                    ),
                }
                let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                self.expr_node(ExprKind::Name(format!("${n}")), span)
            }
            Tok::P(P::Dollar) => {
                self.bump();
                let mut path = vec![self.ident("the state to bind (`$draft`)")];
                while self.at(P::Dot) && !self.token().space_before && matches!(self.nth(1), Tok::Ident(_)) {
                    self.bump();
                    path.push(self.ident("a field"));
                }
                let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                self.expr_node(ExprKind::Binding(path), span)
            }
            Tok::P(P::LParen) => {
                let open = self.bump();
                let mut items = Vec::new();
                // `(min: lo, max: hi)` (Swift's labelled tuple): each element's label.
                let mut labels = Vec::new();
                let mut trailing_comma = false;
                while !self.at(P::RParen) && !matches!(self.tok(), Tok::Eof) {
                    if matches!(self.tok(), Tok::Ident(_)) && matches!(self.nth(1), Tok::P(P::Colon)) {
                        labels.push(self.ident("a label"));
                        self.bump();
                    }
                    // `(+)`: an operator function anywhere a value goes (`let add: (Int, Int) -> Int = (+)`).
                    let item = match self.operator_function() {
                        Some(item) => item,
                        None => self.expr(Ctx::Normal),
                    };
                    items.push(item);
                    trailing_comma = self.eat(P::Comma);
                    if !trailing_comma {
                        break;
                    }
                }
                self.expect_close(P::RParen, open);
                let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                if items.is_empty() {
                    return self.expr_node(ExprKind::Unit, span);
                }
                if items.len() == 1 && !trailing_comma {
                    if let Some(label) = labels.first() {
                        self.error(
                            Diagnostic::error("B0101", label.span, "a tuple of one element takes no label")
                                .label("a label names one of several elements")
                                .help("remove the label, or add the other elements")
                                .spec("41-the-types"),
                        );
                    }
                    let inner = items.pop().expect("one");
                    return self.expr_node(ExprKind::Paren(Box::new(inner)), span);
                }
                let labels = self.tuple_labels(labels, items.len(), span);
                self.expr_node(ExprKind::Tuple(items, labels), span)
            }
            // `[Int]()`, `[String: Int]()` (Swift's empty-collection initializers): the type, called.
            Tok::P(P::LBracket) if self.empty_init_ahead() => {
                let ty = self.type_expr();
                let span = ty.span;
                self.expr_node(
                    ExprKind::TypeApply { name: Ident { name: "[]".into(), span }, args: vec![ty] },
                    span,
                )
            }
            Tok::P(P::LBracket) => {
                let open = self.bump();
                if self.at(P::Colon) && matches!(self.nth(1), Tok::P(P::RBracket)) {
                    self.bump();
                    self.bump();
                    let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                    return self.expr_node(ExprKind::Map(Vec::new()), span);
                }
                let mut items = Vec::new();
                let mut entries = Vec::new();
                while !self.at(P::RBracket) && !matches!(self.tok(), Tok::Eof) {
                    let dots = self.span();
                    if self.eat(P::DotDot) {
                        let inner = self.expr(Ctx::Normal);
                        let span = dots.to(inner.span);
                        items.push(self.expr_node(ExprKind::Spread(Box::new(inner)), span));
                        if !self.eat(P::Comma) {
                            break;
                        }
                        continue;
                    }
                    let key = self.expr(Ctx::Normal);
                    if self.eat(P::Colon) {
                        let value = self.expr(Ctx::Normal);
                        entries.push((key, value));
                    } else {
                        items.push(key);
                    }
                    if !self.eat(P::Comma) {
                        break;
                    }
                }
                self.expect_close(P::RBracket, open);
                let span = start.to(Span::new(self.prev_end(), self.prev_end()));
                if !entries.is_empty() {
                    if !items.is_empty() {
                        self.error(
                            Diagnostic::error("B0101", span, "a literal is a list or a map, not both")
                                .label("some entries have a key and some do not")
                                .help("write `[a, b]` for a list or `[\"k\": v]` for a map")
                                .spec("3-grammar-ebnf"),
                        );
                    }
                    return self.expr_node(ExprKind::Map(entries), span);
                }
                self.expr_node(ExprKind::List(items), span)
            }
            Tok::P(P::LBrace) if self.record_ahead() => self.record(),
            Tok::P(P::LBrace) => {
                let closure = self.closure();
                let span = closure.span;
                self.expr_node(ExprKind::Closure(closure), span)
            }
            Tok::Kw(Kw::If) => self.if_expr(),
            Tok::Kw(Kw::Match) => self.match_expr(),
            Tok::Kw(Kw::Task) => {
                self.bump();
                let block = self.block();
                let span = start.to(block.span);
                self.expr_node(ExprKind::Task(block), span)
            }
            _ => {
                let _ = ctx;
                self.unexpected("an expression");
                self.expr_node(ExprKind::Error, start)
            }
        }
    }

    /// `Name<…>(` or `Name<…>.`: a type applied, read ahead without moving.
    fn at_type_application(&self) -> bool {
        if !matches!(self.nth(1), Tok::P(P::Lt)) || self.tokens[self.pos + 1].space_before {
            return false;
        }
        let mut depth = 0i32;
        let mut at = self.pos + 1;
        while at < self.tokens.len() {
            match &self.tokens[at].tok {
                Tok::P(P::Lt) => depth += 1,
                Tok::P(P::Gt) => {
                    depth -= 1;
                    if depth == 0 {
                        return matches!(
                            self.tokens.get(at + 1).map(|t| &t.tok),
                            Some(Tok::P(P::LParen | P::Dot))
                        );
                    }
                }
                Tok::Ident(_) | Tok::P(P::Comma | P::LBracket | P::RBracket | P::Colon | P::Question) => {}
                _ => return false,
            }
            at += 1;
        }
        false
    }

    fn interpolation(&mut self, span: Span) -> Expr {
        let open = (span.start as usize).saturating_sub(2);
        if self.source.get(open..span.start as usize) == Some("${") {
            self.deprecate(Deprecated::Interpolation, Span::new(open as u32, span.start));
        }
        let lexed = lex(self.source, span.start as usize, span.end as usize);
        self.sub_comments.extend(lexed.comments);
        let mut sub = Parser::new(self.source, lexed.tokens, self.next_id);
        sub.diagnostics = lexed.diagnostics;
        // `"\($0)"` inside a closure: the closure's shorthand parameter.
        if !self.shorthand.is_empty() {
            sub.shorthand.push(0);
        }
        sub.skip_newlines();
        let expr = if matches!(sub.tok(), Tok::Eof) {
            sub.error(
                Diagnostic::error(
                    "B0101",
                    Span::new(span.start.saturating_sub(2), span.end + 1),
                    "an empty interpolation",
                )
                .label("`${}` has no value")
                .help("write the value inside: `${count}`, or `\\$` for a dollar sign"),
            );
            sub.expr_node(ExprKind::Error, span)
        } else {
            sub.expr(Ctx::Normal)
        };
        sub.skip_newlines();
        if !matches!(sub.tok(), Tok::Eof) {
            sub.unexpected("`}` to end the interpolation");
        }
        let diagnostics = std::mem::take(&mut sub.diagnostics);
        let comments = std::mem::take(&mut sub.sub_comments);
        let used = sub.shorthand.pop().unwrap_or(0);
        drop(sub);
        if let Some(count) = self.shorthand.last_mut() {
            *count = (*count).max(used);
        }
        if !self.panicking {
            self.panicking = !diagnostics.is_empty();
            self.diagnostics.extend(diagnostics);
        }
        self.sub_comments.extend(comments);
        expr
    }
}

fn contains_await_marker(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Await(_) => true,
        ExprKind::Field(inner, _)
        | ExprKind::OptField(inner, _)
        | ExprKind::Try(inner)
        | ExprKind::Force(inner)
        | ExprKind::Index(inner, _)
        | ExprKind::OptIndex(inner, _) => contains_await_marker(inner),
        ExprKind::Call(call) => contains_await_marker(&call.callee),
        _ => false,
    }
}

/// Whether `{` after `expr` is its trailing closure: after a name, a member
/// or a call (`VStack {`, `.onPress {`, `a?.map {`, `f(x) {`).
fn is_callee(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Name(_) | ExprKind::Field(..) | ExprKind::OptField(..) | ExprKind::TypeApply { .. } => true,
        ExprKind::Call(call) => call.trailing.is_none(),
        _ => false,
    }
}

fn is_place(expr: &Expr) -> bool {
    match &expr.kind {
        ExprKind::Name(name) => !is_upper(name),
        // `Counter.count = 0`: a type's `static var`.
        ExprKind::Field(inner, _) => {
            is_place(inner) || matches!(&inner.kind, ExprKind::Name(n) if is_upper(n))
        }
        // `posts[i].likes += 1` (2.0): an element, rebuilt with value semantics.
        ExprKind::Index(inner, _) => is_place(inner),
        // `next[keyPath: key] = v` (Swift's): a `var`'s copy with the field the key path names.
        ExprKind::KeyPathIndex(inner, _) => matches!(inner.kind, ExprKind::Name(_)),
        _ => false,
    }
}

/// A keyword written the way another language spells it.
fn keyword_typo(word: &str) -> Option<&'static str> {
    Some(match word {
        "func" | "function" | "def" => "fn",
        "const" => "let",
        "switch" => "match",
        "elif" | "elsif" => "else if",
        "null" | "undefined" => "none",
        "export" => "pub",
        "interface" => "struct",
        "foreach" => "for",
        "await_" => "await",
        _ => return None,
    })
}

/// Keywords that never start an expression, so they may name a parameter, a field or a value.
fn is_soft(kw: Kw) -> bool {
    matches!(kw, Kw::Type | Kw::Body | Kw::View | Kw::Screen | Kw::Layout | Kw::From)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The syntax errors (a 0.x form's deprecation is a warning).
    fn errors(source: &str) -> (File, Vec<Diagnostic>) {
        let (file, _, mut diagnostics) = parse(source);
        diagnostics.retain(|d| d.severity == crate::diagnostic::Severity::Error);
        (file, diagnostics)
    }

    fn parse_ok(source: &str) -> File {
        let (file, diagnostics) = errors(source);
        assert!(diagnostics.is_empty(), "{:#?}", diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>());
        file
    }

    #[test]
    fn parses_the_taste() {
        let file = parse_ok(
            "import { useTranslation } from \"react-i18next\"\n\
             enum Load<T> {\n  loading\n  failed(message: String)\n  ready(T)\n}\n\
             struct Draft {\n  text: String = \"\"\n  sensitive: Bool = false\n}\n\
             pub view Composer(maxLength: Int = 500, onSend: async (Draft) -> Result<Unit, String>) {\n\
               let { t } = useTranslation()\n  @state draft = Draft()\n\
               let left = maxLength - draft.text.count\n\
               async fn send() {\n    match await onSend(draft) {\n      case .ok(_) => draft = Draft()\n      case .err(message) => toast(message, type: \"error\")\n    }\n  }\n\
               body {\n    VStack {\n      Text(\"${left}\").foreground(left < 0 ? \"error\" : \"muted\")\n      Button(Text(\"x\")).disabled(!true).onPress { await send() }\n    }\n    .spacing(\"md\")\n  }\n}\n",
        );
        assert_eq!(file.imports.len(), 1);
        assert_eq!(file.items.len(), 3);
    }

    #[test]
    fn await_binds_before_try() {
        let file = parse_ok("fn f() { let x = await g()? }");
        let ItemKind::Fn(f) = &file.items[0].kind else { panic!() };
        let StmtKind::Let(l) = &f.body.stmts[0].kind else { panic!() };
        let ExprKind::Try(inner) = &l.value.kind else { panic!("{:?}", l.value.kind) };
        assert!(matches!(inner.kind, ExprKind::Await(_)));
    }

    #[test]
    fn no_trailing_closure_in_heads() {
        let file = parse_ok("fn f(x: Bool) { if x { g() } else { h() } }");
        let ItemKind::Fn(f) = &file.items[0].kind else { panic!() };
        let StmtKind::Expr(e) = &f.body.stmts[0].kind else { panic!() };
        assert!(matches!(e.kind, ExprKind::If(_)));
    }

    #[test]
    fn one_typo_one_error() {
        let (_, diagnostics) = errors("fn f() {\n  let x = (1 +\n  g(x)\n}\nfn g() { 1 }\n");
        assert_eq!(diagnostics.len(), 1, "{diagnostics:#?}");
    }

    #[test]
    fn a_refused_member_at_a_line_start_is_skipped() {
        // A view's `var` after a comment was refused at the same token forever: recovery stops
        // at a line-start `var`, and each retry pushed another diagnostic (12 GB in 10 s on a
        // corpus file).
        let (_, diagnostics) =
            errors("view P {\n  // a note\n  var s = 1\n  body {\n    Text(\"x\")\n  }\n}\n");
        assert_eq!(diagnostics[0].message, "a view has no `var` members", "{diagnostics:#?}");
        assert!(diagnostics.len() <= 3, "{diagnostics:#?}");
    }

    #[test]
    fn a_retired_form_warns_once_per_file() {
        let (_, _, diagnostics) = parse("pub fn f() { \"${1}\" }\nfn g() { 1 }\nfunc h() -> Int { 1 }\n");
        let messages: Vec<&str> = diagnostics.iter().map(|d| d.message.as_str()).collect();
        assert_eq!(
            messages,
            [
                "`pub` is Bloom 0.x (once in this file)",
                "`fn` is Bloom 0.x (2 times in this file)",
                "`${…}` interpolation is Bloom 0.x (once in this file)",
            ]
        );
    }
}
