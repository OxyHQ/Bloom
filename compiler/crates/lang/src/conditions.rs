//! Swift's compile-time conditionals (spec 2.4): `#if DEBUG`, `#if os(web)`, `#elseif`, `#else`,
//! `#endif`, around imports, items, members, statements, a builder's children and a chain's
//! modifiers. Read on the lexer's tokens, before line breaks are folded: a build keeps the
//! tokens of each active branch and drops the rest, so the parser, the checker and every backend
//! see one program, as Swift's do. The formatter keeps every branch (`Mode::All`): each
//! directive line is a comment of its own, printed back where it was.

use std::cell::Cell;

use crate::ast::{Comment, CommentKind, Span};
use crate::diagnostic::Diagnostic;
use crate::lexer::{Kw, P, Tok, Token};

/// The platform a build is for, as `#if os(…)` names it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Platform {
    /// `os(web)`.
    Web,
    /// `os(Android)`.
    Android,
    /// `os(iOS)`.
    Ios,
}

impl Platform {
    pub const ALL: [Platform; 3] = [Platform::Web, Platform::Android, Platform::Ios];

    /// Metro's, Jest's and `bloom build`'s name of it: `web`, `android`, `ios`.
    pub fn from_host(name: &str) -> Option<Platform> {
        match name {
            "web" => Some(Platform::Web),
            "android" => Some(Platform::Android),
            "ios" => Some(Platform::Ios),
            _ => None,
        }
    }

    /// The name `os(…)` writes, Swift's (`iOS`, `Android`), and `web`.
    pub fn name(self) -> &'static str {
        match self {
            Platform::Web => "web",
            Platform::Android => "Android",
            Platform::Ios => "iOS",
        }
    }
}

/// What a build's `#if`s test. `None`: not known, as for a check that runs for each.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct Conditions {
    pub platform: Option<Platform>,
    pub debug: Option<bool>,
}

/// How a file's conditionals are read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Mode {
    /// Every branch, the directives as comments: what the formatter prints.
    All,
    /// The branches a build's conditions select.
    Build(Conditions),
}

thread_local! {
    static MODE: Cell<Mode> = const { Cell::new(Mode::All) };
}

/// How this thread reads conditionals now: a compile's or a check's conditions while one runs,
/// every branch otherwise (the formatter, an outline).
pub fn mode() -> Mode {
    MODE.with(Cell::get)
}

/// Reads conditionals with `conditions` until the guard drops: one compile, one check.
pub fn enter(conditions: Conditions) -> Scope {
    Scope(MODE.with(|m| m.replace(Mode::Build(conditions))))
}

pub struct Scope(Mode);

impl Drop for Scope {
    fn drop(&mut self) {
        MODE.with(|m| m.set(self.0));
    }
}

/// What a file's conditionals test, read from its text: whether a check runs once per
/// platform (`os`) and once per configuration (`DEBUG`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Usage {
    pub os: bool,
    pub debug: bool,
}

pub fn usage(source: &str) -> Usage {
    let mut usage = Usage::default();
    if !source.contains("#if") {
        return usage;
    }
    for line in source.lines() {
        let line = line.trim_start();
        let Some(rest) = line.strip_prefix("#if").or_else(|| line.strip_prefix("#elseif")) else { continue };
        let rest = rest.split("//").next().unwrap_or(rest);
        usage.os |= rest.contains("os(");
        usage.debug |= rest.split(|c: char| !c.is_ascii_alphanumeric() && c != '_').any(|w| w == "DEBUG");
    }
    usage
}

/// How a conditional is written, for an error in its shape.
const SHAPE: &str = "a conditional is `#if <condition>`, then any `#elseif <condition>`, an `#else`, and `#endif`, each on its own line";
/// How a condition is written, for an error in one.
const CONDITION: &str = "a condition is `DEBUG`, `os(web)`, `os(iOS)`, `os(Android)`, `true` or `false`, with `!`, `&&`, `||` and parentheses";

const DIRECTIVES: [&str; 4] = ["#if", "#elseif", "#else", "#endif"];

/// One `#if … #endif` being read.
struct Frame {
    /// The `#if`'s span, for an unclosed one.
    open: Span,
    /// Whether the enclosing branches are active.
    outer: bool,
    /// Whether a branch so far was taken.
    taken: bool,
    /// Whether the current branch is.
    active: bool,
    /// Whether `#else` was read.
    otherwise: bool,
}

/// The raw tokens (every line break one) with the conditionals read: a build's active branches,
/// or every branch with each directive line a comment (`Mode::All`). Comments in a dropped
/// branch are dropped with it.
pub fn apply(
    tokens: Vec<Token>,
    source: &str,
    comments: &mut Vec<Comment>,
    diagnostics: &mut Vec<Diagnostic>,
    mode: Mode,
) -> Vec<Token> {
    if !tokens.iter().any(|t| matches!(&t.tok, Tok::Ident(name) if name.starts_with('#'))) {
        return tokens;
    }
    let mut out = Vec::with_capacity(tokens.len());
    let mut frames: Vec<Frame> = Vec::new();
    // Where each dropped branch is: the comments inside one go with it.
    let mut dropped: Vec<(u32, u32)> = Vec::new();
    let mut dropped_from: Option<u32> = None;
    let mut i = 0;
    // Every branch is kept for the formatter; a build keeps its active ones.
    let live = |frames: &[Frame]| mode == Mode::All || frames.last().is_none_or(|f| f.outer && f.active);
    while i < tokens.len() {
        let token = &tokens[i];
        let at_line_start = i == 0 || matches!(tokens[i - 1].tok, Tok::Newline);
        let directive = match &token.tok {
            Tok::Ident(name) if at_line_start && DIRECTIVES.contains(&name.as_str()) => Some(name.as_str()),
            _ => None,
        };
        let Some(directive) = directive else {
            if live(&frames) {
                out.push(token.clone());
            }
            i += 1;
            continue;
        };
        // The directive's line: its condition, up to the line break, which goes with it.
        let mut end = i + 1;
        while end < tokens.len() && !matches!(tokens[end].tok, Tok::Newline | Tok::Eof) {
            end += 1;
        }
        let condition = &tokens[i + 1..end];
        let last = condition.last().map_or(token.span, |t| t.span);
        let line = token.span.to(last);
        let was_live = live(&frames);
        let value = |diagnostics: &mut Vec<Diagnostic>| {
            if condition.is_empty() {
                diagnostics.push(
                    Diagnostic::error("B0111", token.span, format!("`{directive}` needs a condition"))
                        .help("write `#if DEBUG`, `#if os(web)`, `#if os(iOS)` or `#if os(Android)`"),
                );
                return false;
            }
            let mut reader = Reader { tokens: condition, pos: 0, mode, diagnostics };
            let value = reader.or();
            if reader.pos < condition.len() {
                let at = condition[reader.pos].span;
                reader.diagnostics.push(
                    Diagnostic::error("B0111", at, "expected `&&`, `||` or the end of the condition")
                        .help("a condition is `DEBUG`, `os(…)`, `true` or `false`, with `!`, `&&`, `||` and parentheses"),
                );
            }
            value
        };
        match directive {
            "#if" => {
                let active = value(diagnostics);
                frames.push(Frame {
                    open: token.span,
                    outer: was_live,
                    taken: active,
                    active,
                    otherwise: false,
                });
            }
            "#elseif" | "#else" => match frames.last_mut() {
                None => diagnostics.push(
                    Diagnostic::error("B0111", token.span, format!("`{directive}` without its `#if`"))
                        .help(SHAPE),
                ),
                Some(frame) => {
                    if frame.otherwise {
                        diagnostics.push(
                            Diagnostic::error(
                                "B0111",
                                token.span,
                                format!("`{directive}` after the `#else`"),
                            )
                            .help("the `#else` is a conditional's last branch: move it after this one"),
                        );
                    }
                    let condition = if directive == "#else" {
                        if !condition.is_empty() {
                            diagnostics.push(
                                Diagnostic::error("B0111", condition[0].span, "`#else` takes no condition")
                                    .help("write `#elseif` and the condition"),
                            );
                        }
                        frame.otherwise = true;
                        true
                    } else {
                        let taken = frame.taken;
                        // Read even when a branch was taken: its errors are errors either way.
                        let frame_value = value(diagnostics);
                        !taken && frame_value
                    };
                    let frame = frames.last_mut().unwrap();
                    frame.active = !frame.taken && condition;
                    frame.taken |= frame.active;
                }
            },
            _ => {
                if frames.pop().is_none() {
                    diagnostics.push(
                        Diagnostic::error("B0111", token.span, "`#endif` without its `#if`").help(SHAPE),
                    );
                }
                if !condition.is_empty() {
                    diagnostics.push(
                        Diagnostic::error("B0111", condition[0].span, "`#endif` takes no condition")
                            .help("write a note after it as a comment, `#endif // DEBUG`"),
                    );
                }
            }
        }
        if mode == Mode::All {
            comments.push(Comment {
                kind: CommentKind::Directive,
                text: source[line.start as usize..line.end as usize].to_string(),
                span: line,
            });
        }
        // The branch the directive starts: dropped or not, from the end of its line.
        let resume = tokens.get(end).map_or(line.end, |t| t.span.end);
        if let Some(from) = dropped_from.take() {
            dropped.push((from, token.span.start));
        }
        if !live(&frames) && mode != Mode::All {
            dropped_from = Some(resume);
        }
        // The directive's line break goes with it.
        i = if matches!(tokens.get(end).map(|t| &t.tok), Some(Tok::Newline)) { end + 1 } else { end };
    }
    if let Some(frame) = frames.first() {
        diagnostics.push(
            Diagnostic::error("B0111", frame.open, "this `#if` has no `#endif`")
                .help("close it with `#endif`"),
        );
    }
    if let Some(from) = dropped_from {
        dropped.push((from, source.len() as u32));
    }
    if !dropped.is_empty() {
        comments.retain(|c| !dropped.iter().any(|&(a, b)| c.span.start >= a && c.span.start < b));
    }
    out
}

/// A directive's condition: `DEBUG`, `os(web)`, `true`, `!c`, `a && b`, `a || b`, `(c)`.
struct Reader<'t, 'd> {
    tokens: &'t [Token],
    pos: usize,
    mode: Mode,
    diagnostics: &'d mut Vec<Diagnostic>,
}

impl Reader<'_, '_> {
    fn peek(&self) -> Option<&Tok> {
        self.tokens.get(self.pos).map(|t| &t.tok)
    }

    fn span(&self) -> Span {
        self.tokens.get(self.pos).or(self.tokens.last()).map_or(Span::new(0, 0), |t| t.span)
    }

    fn or(&mut self) -> bool {
        let mut value = self.and();
        while matches!(self.peek(), Some(Tok::P(P::OrOr))) {
            self.pos += 1;
            let right = self.and();
            value = value || right;
        }
        value
    }

    fn and(&mut self) -> bool {
        let mut value = self.unary();
        while matches!(self.peek(), Some(Tok::P(P::AndAnd))) {
            self.pos += 1;
            let right = self.unary();
            value = value && right;
        }
        value
    }

    fn unary(&mut self) -> bool {
        if matches!(self.peek(), Some(Tok::P(P::Bang))) {
            self.pos += 1;
            return !self.unary();
        }
        self.primary()
    }

    fn primary(&mut self) -> bool {
        let span = self.span();
        match self.peek().cloned() {
            Some(Tok::P(P::LParen)) => {
                self.pos += 1;
                let value = self.or();
                if matches!(self.peek(), Some(Tok::P(P::RParen))) {
                    self.pos += 1;
                } else {
                    self.diagnostics
                        .push(Diagnostic::error("B0111", self.span(), "expected `)`").help(CONDITION));
                }
                value
            }
            Some(Tok::Kw(Kw::True)) => {
                self.pos += 1;
                true
            }
            Some(Tok::Kw(Kw::False)) => {
                self.pos += 1;
                false
            }
            Some(Tok::Ident(name)) if name == "DEBUG" => {
                self.pos += 1;
                match self.mode {
                    Mode::Build(Conditions { debug: Some(debug), .. }) => debug,
                    _ => false,
                }
            }
            Some(Tok::Ident(name)) if name == "os" => {
                self.pos += 1;
                let Some(argument) = self.argument() else { return false };
                let (named, at) = argument;
                let platform = match named.as_str() {
                    "web" => Some(Platform::Web),
                    "Android" => Some(Platform::Android),
                    "iOS" => Some(Platform::Ios),
                    // Swift's other systems: known, never this build's.
                    "macOS" | "tvOS" | "watchOS" | "visionOS" | "Linux" | "Windows" | "FreeBSD"
                    | "OpenBSD" | "WASI" | "Cygwin" | "Haiku" | "PS4" => None,
                    other => {
                        let fix = Platform::ALL.iter().find(|p| p.name().eq_ignore_ascii_case(other));
                        let help = match fix {
                            Some(p) => format!("write `os({})`, Swift's spelling", p.name()),
                            None => "write `os(web)`, `os(iOS)` or `os(Android)`".to_string(),
                        };
                        let diagnostic = Diagnostic::warning(
                            "B0111",
                            at,
                            format!("`{other}` is not a platform `os(…)` names"),
                        )
                        .help(help);
                        self.diagnostics.push(match fix {
                            Some(p) => diagnostic.fix(at, p.name()),
                            None => diagnostic,
                        });
                        fix.copied()
                    }
                };
                match (self.mode, platform) {
                    (_, None) => false,
                    (Mode::Build(Conditions { platform: Some(this), .. }), Some(p)) => this == p,
                    (Mode::Build(Conditions { platform: None, .. }), Some(_)) => {
                        self.diagnostics.push(
                            Diagnostic::error("B0112", span, "this build names no platform for `#if os(…)`")
                                .help(
                                    "build it for one: Metro, Jest and `bloom build web|android|ios` name it, \
                                     `bloomc build --platform web`",
                                ),
                        );
                        false
                    }
                    (Mode::All, Some(_)) => false,
                }
            }
            Some(Tok::Ident(name))
                if matches!(
                    name.as_str(),
                    "canImport" | "targetEnvironment" | "arch" | "swift" | "compiler"
                ) =>
            {
                self.pos += 1;
                self.argument();
                self.diagnostics.push(
                    Diagnostic::error("B0111", span, format!("`{name}(…)` is not a condition Bloom reads"))
                        .help("Bloom's conditions are `DEBUG` and `os(web)`, `os(iOS)`, `os(Android)`"),
                );
                false
            }
            Some(Tok::Ident(name)) => {
                self.pos += 1;
                // Swift's custom flags (`-D NAME`) are false unless set; Bloom sets none.
                self.diagnostics.push(
                    Diagnostic::warning(
                        "B0111",
                        span,
                        format!("`{name}` is never set: the branch is never built"),
                    )
                    .help("Bloom's conditions are `DEBUG` and `os(web)`, `os(iOS)`, `os(Android)`"),
                );
                false
            }
            _ => {
                self.diagnostics
                    .push(Diagnostic::error("B0111", span, "expected a condition").help(CONDITION));
                self.pos = self.tokens.len();
                false
            }
        }
    }

    /// `(name)`: the name and its span.
    fn argument(&mut self) -> Option<(String, Span)> {
        if !matches!(self.peek(), Some(Tok::P(P::LParen))) {
            self.diagnostics.push(Diagnostic::error("B0111", self.span(), "expected `(`").help(CONDITION));
            return None;
        }
        self.pos += 1;
        let found = match self.peek().cloned() {
            Some(Tok::Ident(name)) => {
                let span = self.span();
                self.pos += 1;
                Some((name, span))
            }
            _ => {
                self.diagnostics
                    .push(Diagnostic::error("B0111", self.span(), "expected a name").help(CONDITION));
                None
            }
        };
        // Swift's `swift(>=5.9)` and the like: read to the `)`.
        while !matches!(self.peek(), Some(Tok::P(P::RParen)) | None) {
            self.pos += 1;
        }
        if self.peek().is_some() {
            self.pos += 1;
        } else {
            self.diagnostics.push(Diagnostic::error("B0111", self.span(), "expected `)`").help(CONDITION));
        }
        found
    }
}
