//! `bloomc migrate`: an embedded-language `.tsx` module to a `.bloom` module
//! (ADR 0001, "Migration from the embedded language").
//!
//! The UI part is mechanical: chains become builders and modifiers 1:1,
//! `view()` becomes `view`, `Embed(<C … />)` becomes the component node
//! `C(…)`, `toElement` boundaries disappear, `useState` becomes `@state` and
//! its setter calls assignments, `useCallback`/`useMemo` are dropped (bloomc
//! memoises), interfaces become `struct`s and local string-literal unions
//! fieldless `enum`s. The logic part is assisted: a `try`/`catch` around one
//! await becomes `match await …` under a `// bloom: review` marker.
//!
//! Anything the codemod cannot translate keeping the same meaning is a
//! refusal with a reason, and the file stays `.tsx`: it never writes code it
//! cannot vouch for. A translation is then printed by `bloom_fmt` and compiled
//! by bloomc (`bloom_lang::compile`); a file that does not compile with 0
//! errors is refused too, with bloomc's first error as the reason.

mod bindings;
mod comments;
mod dates;
mod enums;
mod expr;
mod i18n;
mod importers;
mod inline;
mod intl;
mod json;
mod jsx;
mod keypaths;
mod module;
mod props;
pub mod report;
pub use importers::{declared_slots, draw_fork_slots, draw_views_as_nodes, with_to_element};
mod spelling;
mod stdlib;
mod swiftui;
mod tokens;
mod truthiness;
mod typed;
mod types;
mod view;

use std::path::{Path, PathBuf};

/// The marker an assisted translation leaves above what a person should read.
pub const REVIEW_MARKER: &str = "bloom: review";

/// What the codemod made of a file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Status {
    /// Translated mechanically and compiled with 0 errors.
    Migrated,
    /// Compiled with 0 errors, with assisted parts under `// bloom: review`.
    NeedsReview,
    /// Left as `.tsx`: the reasons say why.
    Refused,
    /// Not an embedded-language module (no `@oxy.so/bloom-language` import).
    Skipped,
}

impl Status {
    pub fn word(&self) -> &'static str {
        match self {
            Status::Migrated => "migrated",
            Status::NeedsReview => "needs review",
            Status::Refused => "refused",
            Status::Skipped => "skipped",
        }
    }
}

/// Why a file was refused. `code` groups reasons in the report.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reason {
    pub code: String,
    pub detail: String,
    /// 1-based line in the `.tsx` source (0 for a compile error of the output).
    pub line: u32,
}

#[derive(Debug, Clone)]
pub struct Migration {
    pub status: Status,
    /// The `.bloom` source (formatted), when the file was translated; with a
    /// refusal, the draft as far as it went (for `--report` debugging).
    pub bloom: Option<String>,
    pub reasons: Vec<Reason>,
    /// How many `// bloom: review` markers the translation carries.
    pub reviews: usize,
    /// The module's `Name.d.bloom.ts`, when it compiled.
    pub dts: Option<String>,
    /// The view or function the TS module exported as its default: 2.0 exports it by name,
    /// so its TS importers import it by name (`import { X as Y }`).
    pub default_export: Option<String>,
}

/// The `.bloom` path a `.tsx`/`.ts` module moves to.
pub fn bloom_path(path: &Path) -> PathBuf {
    path.with_extension("bloom")
}

/// A module ported by hand: its `.bloom` (`bloom`), written beside the TS module it replaces
/// (`filename`, the `.tsx`/`.ts` path), compiled as a migrated one is. It is migrated when it
/// compiles with no error, and `--write` then moves the module to it as to a migrated one (its
/// declarations beside it, the TS removed, the importers pointed at it).
pub fn adopt(bloom: &str, filename: &str, options: &bloom_lang::Options) -> Migration {
    let target = bloom_path(Path::new(filename)).to_string_lossy().into_owned();
    let compiled = crate::spelling::compile(bloom, &target, options);
    let reviews = bloom.matches(REVIEW_MARKER).count();
    if !compiled.diagnostics.is_empty() {
        let reasons = compiled
            .diagnostics
            .iter()
            .map(|d| Reason {
                code: format!("hand-port:bloomc:{}", d.code),
                detail: d.message.clone(),
                line: d.line,
            })
            .collect();
        return Migration {
            status: Status::Refused,
            bloom: Some(bloom.to_string()),
            reasons,
            reviews,
            dts: None,
            default_export: None,
        };
    }
    let status = if reviews > 0 { Status::NeedsReview } else { Status::Migrated };
    Migration {
        status,
        bloom: Some(bloom.to_string()),
        reasons: Vec::new(),
        reviews,
        dts: compiled.dts,
        default_export: None,
    }
}

/// Whether `source` is written in the embedded language.
pub fn is_language_module(source: &str) -> bool {
    source.contains("'@oxy.so/bloom-language") || source.contains("\"@oxy.so/bloom-language")
}

/// Migrates one module. `filename` is the `.tsx` path (relative to
/// `options.root` or absolute); the output is compiled as its `.bloom` twin.
pub fn migrate(source: &str, filename: &str, options: &bloom_lang::Options) -> Migration {
    let first = migrate_once(source, filename, options);
    // React Native's FlatList written as Bloom's VirtualList types its rows, which a FlatList
    // left unchecked (a generic hook's result the TS typed by its type arguments): when that
    // file does not check, it is migrated again with its lists left React Native's.
    if first.status == Status::Refused && jsx::wrote_virtual_lists() {
        jsx::set_virtual_lists(false);
        let again = migrate_once(source, filename, options);
        jsx::set_virtual_lists(true);
        if again.status != Status::Refused {
            return again;
        }
    }
    // TanStack's `useInfiniteQuery` as Bloom's `@PagedQuery`: when that file does not check, it is
    // migrated again with TanStack's binding reading it, the other Swift forms kept.
    if first.status == Status::Refused && view::wrote_paged_queries() {
        if std::env::var_os("BLOOM_MIGRATE_TRACE_PASSES").is_some() {
            eprintln!("{filename}: retried with TanStack's useInfiniteQuery: {:?}", first.reasons);
        }
        view::set_paged_queries(false);
        let again = migrate_once(source, filename, options);
        if again.status != Status::Refused {
            view::set_paged_queries(true);
            return again;
        }
        // Neither: the Swift forms' retry below keeps TanStack's useInfiniteQuery too.
        if std::env::var_os("BLOOM_MIGRATE_TRACE_PASSES").is_some() {
            eprintln!("{filename}: still refused: {:?}", again.reasons);
        }
        let swift = expr::wrote_swift_forms();
        if !swift {
            view::set_paged_queries(true);
            return first;
        }
        expr::set_swift_forms(false);
        let js = migrate_once(source, filename, options);
        expr::set_swift_forms(true);
        view::set_paged_queries(true);
        if js.status != Status::Refused {
            return js;
        }
        return first;
    }
    // The standard library's Swift forms of JS's (`Object.entries(d)` as `d.entries`, a caught
    // `new URL(s)` as `guard let`): when the file does not check with them, it is migrated again
    // with JS's.
    if first.status == Status::Refused && expr::wrote_swift_forms() {
        if std::env::var_os("BLOOM_MIGRATE_TRACE_PASSES").is_some() {
            eprintln!("{filename}: retried with JS's forms: {:?}", first.reasons);
        }
        expr::set_swift_forms(false);
        let again = migrate_once(source, filename, options);
        expr::set_swift_forms(true);
        if again.status != Status::Refused {
            return again;
        }
    }
    first
}

fn migrate_once(source: &str, filename: &str, options: &bloom_lang::Options) -> Migration {
    jsx::reset_virtual_lists();
    view::reset_paged_queries();
    expr::reset_swift_forms();
    if !is_language_module(source) {
        return Migration {
            status: Status::Skipped,
            bloom: None,
            reasons: Vec::new(),
            reviews: 0,
            dts: None,
            default_export: None,
        };
    }
    // A private hook with an effect, used by one view, is spliced into that view first.
    let inlined = inline::private_hooks(source, filename);
    let source = inlined.as_deref().unwrap_or(source);
    // A relative `filename` is read from `options.root` (the props files it opens, too).
    let path = match &options.root {
        Some(root) if Path::new(filename).is_relative() => root.join(filename).to_string_lossy().into_owned(),
        _ => filename.to_string(),
    };
    let mut translated = module::translate(source, filename, &path);
    if let Some(text) = virtual_list_rows(&translated.text) {
        translated.text = text;
    }
    let mut default_export = named_default(&mut translated.text);
    // A `screen()` exported as the default of a module outside `app/` (CameraPage, BoostScreen) is
    // no route: 2.0 exports it by name, so its importers import it by name too.
    if default_export.is_none() && !Path::new(filename).components().any(|c| c.as_os_str() == "app") {
        default_export = named_default_screen(&mut translated.text);
    }
    let reviews = translated.text.matches(REVIEW_MARKER).count();
    if !translated.reasons.is_empty() {
        return Migration {
            status: Status::Refused,
            bloom: Some(translated.text),
            reasons: translated.reasons,
            reviews,
            dts: None,
            default_export: None,
        };
    }
    let target = bloom_path(Path::new(filename)).to_string_lossy().into_owned();
    let formatted = match bloom_fmt::format(&translated.text, &target) {
        Ok(formatted) => formatted,
        Err(diagnostics) => {
            // The codemod wrote something that does not parse: its own bug, reported as such.
            if let Some(dir) = std::env::var_os("BLOOM_MIGRATE_DUMP_PASSES") {
                let name = format!("{}.unparsable.bloom", target.replace('/', "_"));
                let _ = std::fs::write(std::path::Path::new(&dir).join(name), &translated.text);
            }
            let reasons = diagnostics
                .iter()
                .map(|d| Reason { code: "codemod:unparsable".into(), detail: d.message.clone(), line: 0 })
                .collect();
            return Migration {
                status: Status::Refused,
                bloom: Some(translated.text),
                reasons,
                reviews,
                dts: None,
                default_export: None,
            };
        }
    };
    if let Some(dir) = std::env::var_os("BLOOM_MIGRATE_DUMP_PASSES") {
        let name = format!(
            "{}.draft{}.bloom",
            target.replace('/', "_"),
            if crate::expr::swift_forms() { "" } else { "-js" }
        );
        let _ = std::fs::write(std::path::Path::new(&dir).join(name), &formatted);
    }
    let mut compiled = crate::spelling::compile(&formatted, &target, options);
    // A TS file-private name a sibling `.bloom` file of the module also declares (B0807; a
    // sibling written in this batch, as `--write`'s second pass sees it: `AVATAR_SIZE`) is
    // `private` from the draft on, as 2.0's passes below would make it. Kept unless it checks worse.
    let mut formatted = formatted;
    let clashes: Vec<String> = compiled
        .diagnostics
        .iter()
        .filter(|d| d.code == "B0807")
        .filter_map(|d| d.message.strip_prefix('`')?.split('`').next().map(str::to_string))
        .collect();
    if !clashes.is_empty()
        && let Some(private) = swiftui::private_named(&formatted, &target, &clashes)
        && let Ok(private) = bloom_fmt::format(&private, &target)
    {
        let again = crate::spelling::compile(&private, &target, options);
        if again.diagnostics.len() <= compiled.diagnostics.len() {
            formatted = private;
            compiled = again;
        }
    }
    // JS truthiness of the conditions the codemod could not type, spelled from bloomc's types.
    // JS members (`s.has(x)`, `m.size`) respelled from the receivers' types, the same way.
    // One kind of respelling a round: each reads the spans of the text it was compiled from.
    for _ in 0..12 {
        // Truthiness first: a value `a || b` types as `Bool` until it is spelled, and
        // what reads it (`owner?.name`) would be respelled from that.
        let spelled = truthiness::spell(
            &formatted,
            &compiled.diagnostics,
            &translated.conditions,
            &translated.defaults,
        )
        .or_else(|| typed::fix(&formatted, &compiled.diagnostics, source))
        .or_else(|| typed::casts(&formatted, &compiled.diagnostics, &translated.casts))
        .or_else(|| truthiness::fold(&formatted));
        let Some(spelled) = spelled else { break };
        let Ok(reformatted) = bloom_fmt::format(&spelled, &target) else { break };
        if reformatted == formatted {
            break;
        }
        formatted = reformatted;
        compiled = crate::spelling::compile(&formatted, &target, options);
    }
    // `Boolean(x)`'s `!!x` is `x` where `x` is a `Bool`; on a TS value it stays JS's truthiness.
    if let Some(dropped) = typed::double_negations(&formatted, &target, options)
        && let Ok(reformatted) = bloom_fmt::format(&dropped, &target)
    {
        let again = crate::spelling::compile(&reformatted, &target, options);
        if again.diagnostics.len() <= compiled.diagnostics.len() {
            formatted = reformatted;
            compiled = again;
        }
    }
    // A renamed JS member on a `Foreign` receiver is TS's own: written back as JS wrote it.
    if compiled.diagnostics.is_empty()
        && let Some(js) = typed::foreign_js_names(&formatted, &target, options)
        && let Ok(reformatted) = bloom_fmt::format(&js, &target)
    {
        let again = crate::spelling::compile(&reformatted, &target, options);
        if again.diagnostics.is_empty() {
            formatted = reformatted;
            compiled = again;
        }
    }
    // A keyed write into a `@ref`'s value is 0.x's gap only: 2.0 prints it `r.value[k] = v` (the
    // lead's decision), and the 2.0 text is checked whole below.
    compiled.diagnostics.retain(|d| {
        !(d.code == "B0403"
            && d.message.strip_prefix("an element of `").and_then(|m| m.split('`').next()).is_some_and(
                |name| {
                    formatted.contains(&format!("@ref {name} "))
                        || formatted.contains(&format!("@ref {name}:"))
                },
            ))
    });
    if !compiled.diagnostics.is_empty() {
        let reasons = compiled
            .diagnostics
            .iter()
            .map(|d| Reason { code: format!("bloomc:{}", d.code), detail: d.message.clone(), line: 0 })
            .collect();
        return Migration {
            status: Status::Refused,
            bloom: Some(formatted),
            reasons,
            reviews,
            dts: None,
            default_export: None,
        };
    }
    // Bloom 2.0 (ADR 0002): the checked draft printed in 2.0's forms, then compiled again. A
    // form 2.0 retires that is left (B0950) or an error of the 2.0 text is a reason: the file
    // is migrated only when it is 2.0 throughout.
    let (bloom, notes) = match bloom_fmt::migrate(&formatted, &target) {
        Ok(migrated) => migrated,
        Err(diagnostics) => {
            let reasons = diagnostics
                .iter()
                .map(|d| Reason { code: "codemod:2.0-unparsable".into(), detail: d.message.clone(), line: 0 })
                .collect();
            return Migration {
                status: Status::Refused,
                bloom: Some(formatted),
                reasons,
                reviews,
                dts: None,
                default_export: None,
            };
        }
    };
    let _ = notes;
    let bloom = match keyed_query_members(&bloom) {
        Some(text) => bloom_fmt::format(&text, &target).unwrap_or(text),
        None => bloom,
    };
    let bloom = js_null_fields(&bloom);
    let mut bloom = bloom;
    if let Some(dir) = std::env::var_os("BLOOM_MIGRATE_DUMP_PASSES") {
        let name = format!(
            "{}.2.0{}.bloom",
            target.replace('/', "_"),
            if crate::expr::swift_forms() { "" } else { "-js" }
        );
        let _ = std::fs::write(std::path::Path::new(&dir).join(name), &bloom);
    }
    let mut compiled = crate::spelling::compile(&bloom, &target, options);
    // A string's JS length and offsets are its UTF-16 units: `s.utf16.count`, `s.utf16.slice(…)`.
    if let Some(units) = typed::utf16_units(&bloom, &target, options)
        && let Ok(reformatted) = bloom_fmt::format(&units, &target)
    {
        let again = crate::spelling::compile(&reformatted, &target, options);
        if again.diagnostics.len() <= compiled.diagnostics.len() {
            bloom = reformatted;
            compiled = again;
        }
    }
    let mut reasons: Vec<Reason> = compiled
        .diagnostics
        .iter()
        .map(|d| Reason { code: format!("2.0:bloomc:{}", d.code), detail: d.message.clone(), line: 0 })
        .collect();
    reasons.extend(compiled.warnings.iter().filter(|w| w.code == "B0950").map(|w| Reason {
        code: format!("0.x:{}", retired_form(&w.message)),
        detail: w.message.clone(),
        line: 0,
    }));
    if !reasons.is_empty() {
        return Migration {
            status: Status::Refused,
            bloom: Some(bloom),
            reasons,
            reviews,
            dts: None,
            default_export: None,
        };
    }
    // JS's `xs.filter(Boolean)` and `Number(s)` in Swift's forms where bloomc types them: all at
    // once when the file still checks, else each edit that does on its own.
    let builtins = typed::js_builtins(&bloom, &target, options);
    if !builtins.is_empty() {
        let apply =
            |text: &str, edits: &[&Vec<(usize, usize, String)>]| -> Option<(String, bloom_lang::Output)> {
                let mut parts: Vec<&(usize, usize, String)> = edits.iter().flat_map(|e| e.iter()).collect();
                parts.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
                parts.dedup();
                let mut out = text.to_string();
                for (start, end, with) in parts {
                    out.replace_range(*start..*end, with);
                }
                let next = bloom_fmt::format(&stdlib::prune_js(&out), &target).ok()?;
                let again = crate::spelling::compile(&next, &target, options);
                again.diagnostics.is_empty().then_some((next, again))
            };
        let all: Vec<&Vec<(usize, usize, String)>> = builtins.iter().collect();
        if let Some((next, again)) = apply(&bloom, &all) {
            bloom = next;
            compiled = again;
        } else {
            let mut kept: Vec<&Vec<(usize, usize, String)>> = Vec::new();
            for edit in &builtins {
                let mut trial = kept.clone();
                trial.push(edit);
                if apply(&bloom, &trial).is_some() {
                    kept.push(edit);
                }
            }
            if let Some((next, again)) = (!kept.is_empty()).then(|| apply(&bloom, &kept)).flatten() {
                bloom = next;
                compiled = again;
            }
        }
    }
    // `hasPoll != none` of a `let hasPoll = (…)` that is a `Bool` (JS's truthiness spelled for
    // the type the draft had; `Bool != none` is always true): the `Bool` itself, each name kept
    // only when the file still checks (an optional one does not: B0201).
    for name in bool_none_candidates(&bloom) {
        let next = bool_none_dropped(&bloom, &name);
        if next == bloom {
            continue;
        }
        let Ok(next) = bloom_fmt::format(&next, &target) else { continue };
        let again = crate::spelling::compile(&next, &target, options);
        if again.diagnostics.is_empty() {
            bloom = next;
            compiled = again;
        }
    }
    // i18next's `t("k")` as `String(localized: "k")`, string tokens as typed ones (`.padding("md")` → `.padding(.md)`), then SwiftUI's names
    // (`VStack(spacing: .sm) { … }`): each kept when the file still checks.
    let routes = options.root.as_deref().map(bindings::app_routes).unwrap_or_default();
    let mention_types =
        options.root.as_deref().map(|r| bindings::module_names(r, "MentionTypes")).unwrap_or_default();
    let query_keys = options
        .root
        .as_deref()
        .map(|r| bindings::file_names(&r.join("lib/queryKeys.bloom")))
        .unwrap_or_default();
    let passes: [Pass; 29] = [
        // TS's `unknown` by the stdlib's name for it (`JSONValue` is `Foreign<"unknown">`).
        &|text| {
            text.contains("Foreign<\"unknown\">").then(|| text.replace("Foreign<\"unknown\">", "JSONValue"))
        },
        &|text| swiftui::private_items(text, &target),
        &|text| i18n::localize(text, &target),
        // JS's `Error("…")` as the stdlib's `RuntimeError(message: "…")`, a JS `Error` on TS
        // (#1159), where the file sees the standard library.
        &|text| runtime_errors(text),
        &|text| stdlib::globals(text, &target),
        // Bloom's `toast` from `@oxy.so/bloom/toast` as the language's builtin (no TS import).
        &|text| bindings::toast_builtin(text, &target),
        // Mention's query keys from their `.bloom` port (`lib/queryKeys.bloom`; the TS stays their facade).
        &|text| bindings::ported_module(text, "@/lib/viewerQueryKeys", "@/lib/queryKeys", &query_keys),
        // An import from a TS facade over a `.bloom` port (`utils/displayName.ts` reads
        // `./formatting.bloom`): the port, when it declares every name imported.
        &|text| options.root.as_deref().and_then(|root| bindings::facade_ports(text, &target, root)),
        // `@mention/shared-types`' wire types from the app's own module of them (`import MentionTypes`).
        &|text| {
            bindings::shared_module(text, &target, "@mention/shared-types", "MentionTypes", &mention_types)
        },
        // `@oxy.so/core`'s pure helpers as `OxyCore`'s, where the app declares that module.
        &|text| {
            bindings::oxy_core_helpers(text, &target, &|draft| {
                spelling::compile(draft, &target, options).diagnostics
            })
        },
        // `@oxy.so/core/logger` as the standard library's `Logger`, its subsystem the package's name.
        &|text| bindings::std_logger(text, &target, &bindings::subsystem(options)),
        &|text| tokens::typed(text, &target, options),
        &|text| swiftui::names(text, &target),
        &|text| swiftui::icons(text, &target),
        // A Bloom icon handed on as a value (`RowIcon(icon: RiEarthLine)`): a `Glyph`, `.earth`.
        &|text| bindings::icon_glyph_values(text, &target),
        // expo-router's `router.push("/jobs/\(id)")`: the language's checked `navigate` (core27's bridge).
        &|text| bindings::router_navigate(text, &target, &routes),
        // A route's `useLocalSearchParams()`: the route Screen's or Layout's own `let`s (#1431).
        &|text| bindings::route_params(text, &target),
        // `s.startsWith(p)` as Swift's `s.hasPrefix(p)`, on a Bloom `String` (never a TS value).
        &|text| typed::swift_string_names(text, &target, options),
        // Every deprecation bloomc gives a fix for (B0951: a built-in spelled with its JS name,
        // `xs.find { … }`, has its Swift spelling, `xs.first { … }`): the fix applied.
        &|text| deprecations_fixed(text, &target, options),
        // A file's own string union as Swift's raw-value enum (main's ruling; same-file only).
        &|text| enums::string_unions(text, &target, options),
        // A public hook's inferred result written out (`-> T`): its importers read signatures,
        // never bodies, as Swift requires a function's result type.
        &|text| inferred_returns(text, &target, options),
        // A stored icon component (`ComponentType<{ width, height, fill }>`) drawn at one size and
        // colour: the standard library's `Glyph`, drawn as `Icon(g)` with its size and role (#1205).
        &|text| icon_glyphs(text),
        // react-native-safe-area-context's `useSafeAreaInsets()`: the view's
        // `@Environment(\.safeAreaInsets)` (#1204).
        &|text| safe_area_environment(text),
        // A styling hook's result no line reads any more (its style is a modifier now).
        &|text| unused_style_hooks(text),
        // i18next's `i18n.language`: the locale the view is drawn in (main's ruling).
        &|text| locale_environment(text),
        // `void Linking.openURL(s)`: the view's `@Environment(\.openURL)` action (#1155).
        &|text| open_url_environment(text),
        // An awaited `Linking.openURL(s)` in an action a view's member function runs and catches:
        // `openURL(url) { accepted in … }`, the catch's body when it was not opened (#1155).
        &|text| awaited_open_url(text),
        // `__DEV__ ? require(p).default : null`, a development-only module: `#if DEBUG` (#1152).
        &|text| debug_requires(text),
        // A press handler's `event.stopPropagation()`: Bloom's `.onPress` is the deepest press
        // target, which takes the press from any one around it on every platform.
        &|text| press_propagation_dropped(text),
    ];
    for (index, pass) in passes.into_iter().enumerate() {
        let Some(next) = pass(&bloom) else { continue };
        let Ok(next) = bloom_fmt::format(&next, &target) else {
            if std::env::var_os("BLOOM_MIGRATE_TRACE_PASSES").is_some() {
                eprintln!("pass {index} on {target}: the formatter refused its text");
            }
            continue;
        };
        let again = crate::spelling::compile(&next, &target, options);
        if std::env::var_os("BLOOM_MIGRATE_TRACE_PASSES").is_some() && !again.diagnostics.is_empty() {
            eprintln!("pass {index} on {target}: dropped, {} diagnostics", again.diagnostics.len());
            if let Some(dir) = std::env::var_os("BLOOM_MIGRATE_DUMP_PASSES") {
                let name = format!("{}.pass{index}.bloom", target.replace('/', "_"));
                let _ = std::fs::write(std::path::Path::new(&dir).join(name), &next);
            }
            for d in again.diagnostics.iter().take(6) {
                eprintln!("  {} {}:{} {}", d.code, d.line, d.column, d.message);
            }
        }
        if again.diagnostics.is_empty() {
            bloom = next;
            compiled = again;
        }
    }
    // The fixes after the draft may add review notes of their own.
    let reviews = bloom.matches(REVIEW_MARKER).count();
    let status = if reviews > 0 { Status::NeedsReview } else { Status::Migrated };
    Migration { status, bloom: Some(bloom), reasons: Vec::new(), reviews, dts: compiled.dts, default_export }
}

/// The passes that bind a module's TS imports to what Bloom has for them (`bindings`), by name:
/// what `bloom migrate --from bindings --passes …` runs on a module already written in Bloom.
pub const BINDING_PASSES: &[&str] = &[
    "toast",
    "theme",
    "query-keys",
    "facades",
    "shared-types",
    "oxy-core",
    "logger",
    "icons",
    "router",
    "route-params",
];

/// An app's `.bloom` module, already written (a shipped one), with the TS packages it imports
/// bound to what Bloom has for them: the binding passes named in `passes` (all of
/// `BINDING_PASSES` when empty), each kept only when the module still checks with no
/// diagnostic. `None` when the module does not check as it is, or no pass changed it.
pub fn rebind(
    bloom: &str,
    filename: &str,
    passes: &[String],
    options: &bloom_lang::Options,
) -> Option<String> {
    let target = filename.to_string();
    let compiled = crate::spelling::compile(bloom, &target, options);
    if !compiled.diagnostics.is_empty() {
        return None;
    }
    let routes = options.root.as_deref().map(bindings::app_routes).unwrap_or_default();
    let mention_types =
        options.root.as_deref().map(|r| bindings::module_names(r, "MentionTypes")).unwrap_or_default();
    let query_keys = options
        .root
        .as_deref()
        .map(|r| bindings::file_names(&r.join("lib/queryKeys.bloom")))
        .unwrap_or_default();
    let subsystem = bindings::subsystem(options);
    let all: [(&str, Pass); 10] = [
        ("toast", &|text| bindings::toast_builtin(text, &target)),
        // An unread `let theme = useTheme()` (a style hook whose style is a modifier now): the
        // line and its import go (#1390's migrate drops it from a module it writes, too).
        ("theme", &|text| unused_style_hooks(text)),
        ("query-keys", &|text| {
            bindings::ported_module(text, "@/lib/viewerQueryKeys", "@/lib/queryKeys", &query_keys)
        }),
        ("facades", &|text| {
            options.root.as_deref().and_then(|root| bindings::facade_ports(text, &target, root))
        }),
        ("shared-types", &|text| {
            bindings::shared_module(text, &target, "@mention/shared-types", "MentionTypes", &mention_types)
        }),
        ("oxy-core", &|text| {
            bindings::oxy_core_helpers(text, &target, &|draft| {
                crate::spelling::compile(draft, &target, options).diagnostics
            })
        }),
        ("logger", &|text| bindings::std_logger(text, &target, &subsystem)),
        ("icons", &|text| bindings::icon_glyph_values(text, &target)),
        ("router", &|text| bindings::router_navigate(text, &target, &routes)),
        ("route-params", &|text| bindings::route_params(text, &target)),
    ];
    let mut out = bloom.to_string();
    for (name, pass) in all {
        if !passes.is_empty() && !passes.iter().any(|p| p == name) {
            continue;
        }
        let Some(next) = pass(&out) else { continue };
        let Ok(next) = bloom_fmt::format(&next, &target) else { continue };
        if crate::spelling::compile(&next, &target, options).diagnostics.is_empty() {
            out = next;
        }
    }
    (out != bloom).then_some(out)
}

/// The names a condition compares with `none` (`hasPoll != none`) that the file binds with `let`.
fn bool_none_candidates(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for (at, _) in text.match_indices(" != none") {
        let name: String =
            text[..at].chars().rev().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
        let name: String = name.chars().rev().collect();
        if name.is_empty() || name.starts_with(|c: char| c.is_ascii_digit()) {
            continue;
        }
        let before = text[..at - name.len()].trim_end();
        let in_condition = ["if", "||", "&&", "(", "!("].iter().any(|k| before.ends_with(k));
        let bound = text.contains(&format!("let {name} = ("));
        if in_condition && bound && !out.contains(&name) {
            out.push(name);
        }
    }
    out
}

/// `text` with each condition's `name != none` as `name`.
fn bool_none_dropped(text: &str, name: &str) -> String {
    let needle = format!("{name} != none");
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find(&needle) {
        let whole =
            !rest[..at].chars().next_back().is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '.');
        let after = rest[at + needle.len()..].trim_start();
        let ends = after.starts_with('{')
            || after.starts_with("||")
            || after.starts_with("&&")
            || after.starts_with(')');
        out.push_str(&rest[..at]);
        out.push_str(if whole && ends { name } else { &needle });
        rest = &rest[at + needle.len()..];
    }
    out.push_str(rest);
    out
}

/// [`bloom_lang::compile`] as migrate checks a written module: a file that tests `#if os(…)` with
/// no platform given is compiled for each platform and has every platform's diagnostics (a
/// compile with none is B0112). `bloom migrate --write`'s own checks read it.
pub fn compile_checked(source: &str, filename: &str, options: &bloom_lang::Options) -> bloom_lang::Output {
    spelling::compile(source, filename, options)
}

/// A default-exported view or function (`pub default view X`, or a closure `let`) as a named one: 2.0 has no
/// default exports but a route's screen or layout. Returns its name.
pub fn named_default(text: &mut String) -> Option<String> {
    for kind in ["view ", "fn ", "let "] {
        let marker = format!("pub default {kind}");
        let Some(at) = text.find(&marker) else { continue };
        let at_line = at == 0 || text.as_bytes()[at - 1] == b'\n';
        if !at_line {
            continue;
        }
        let rest = &text[at + marker.len()..];
        let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
        text.replace_range(at..at + marker.len(), &format!("pub {kind}"));
        return Some(name);
    }
    None
}

/// `pub default screen X` as `pub screen X`, and `X`.
fn named_default_screen(text: &mut String) -> Option<String> {
    let marker = "pub default screen ";
    let at = text
        .match_indices(marker)
        .map(|(at, _)| at)
        .find(|&at| at == 0 || text.as_bytes()[at - 1] == b'\n')?;
    let name: String =
        text[at + marker.len()..].chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
    text.replace_range(at..at + marker.len(), "pub screen ");
    Some(name)
}

/// A rewrite of the 2.0 text, kept when the file still checks.
type Pass<'a> = &'a dyn Fn(&str) -> Option<String>;

/// The retired form a B0950 warning names (its first backquoted word): `effect`, `@ref`, ….
fn retired_form(message: &str) -> String {
    message.split('`').nth(1).unwrap_or(message).to_string()
}

/// `source` with the fix of each deprecation bloomc reports (B0951) applied, or `None` when
/// there is none. Overlapping fixes keep the first.
fn deprecations_fixed(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    let compiled = crate::spelling::compile(source, filename, options);
    let mut fixes: Vec<(usize, usize, String)> = compiled
        .warnings
        .iter()
        .filter(|w| w.code == "B0951")
        .filter_map(|w| w.fix.as_ref())
        .map(|(span, text)| (span.start as usize, span.end as usize, text.clone()))
        .filter(|(start, end, _)| start <= end && *end <= source.len())
        .collect();
    if fixes.is_empty() {
        return None;
    }
    fixes.sort_by_key(|(start, ..)| *start);
    let mut out = String::with_capacity(source.len());
    let mut at = 0;
    for (start, end, text) in fixes {
        if start < at || !source.is_char_boundary(start) || !source.is_char_boundary(end) {
            continue;
        }
        out.push_str(&source[at..start]);
        out.push_str(&text);
        at = end;
    }
    out.push_str(&source[at..]);
    (out != source).then_some(out)
}

/// `source` with each public function bloomc inferred a result for (a hook, `-> T` left out as TS
/// left it out) given that result, or `None` when there is none to write.
fn inferred_returns(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    let mut found = bloom_lang::inferred_returns(source, filename, options);
    if found.is_empty() {
        return None;
    }
    found.sort_by_key(|(span, _)| std::cmp::Reverse(span.start));
    let mut out = source.to_string();
    for (span, ty) in found {
        let after = span.end as usize;
        let Some(open) = out[after..].find('(').map(|i| after + i) else { continue };
        let mut depth = 0usize;
        let mut close = None;
        for (i, c) in out[open..].char_indices() {
            match c {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        close = Some(open + i + 1);
                        break;
                    }
                }
                _ => {}
            }
        }
        let Some(close) = close else { continue };
        // The body's `{` after the parameters (and any `async` / `throws`).
        let Some(body) = out[close..].find('{').map(|i| close + i) else { continue };
        let between = out[close..body].trim();
        if between.contains("->") || !between.split_whitespace().all(|w| matches!(w, "async" | "throws")) {
            continue;
        }
        let head = out[..body].trim_end().len();
        out.replace_range(head..body, &format!(" -> {ty} "));
    }
    (out != source).then_some(out)
}

/// `let { i18n } = useTranslation()` read only as `i18n.language`, in a view: Swift's
/// `@Environment(\.locale) private var locale` and `locale.identifier` (main's ruling: Bloom's
/// locale is the app's chosen language, the BloomProvider's, as i18next's is).
fn locale_environment(text: &str) -> Option<String> {
    let line = text.lines().find(|l| l.trim() == "let { i18n } = useTranslation()")?;
    let indent = &line[..line.len() - line.trim_start().len()];
    // A view's member (one level in), and every read `i18n.language`.
    if indent.len() != 2
        || text.matches("i18n").count() - text.matches("i18next").count()
            != text.matches("i18n.language").count() + 1
    {
        return None;
    }
    let word = |c: char| c.is_alphanumeric() || c == '_';
    if text.match_indices("locale").any(|(at, _)| {
        !text[..at].ends_with(|c: char| word(c) || c == '.' || c == '\\')
            && !text[at + "locale".len()..].starts_with(|c: char| word(c) || c == ':')
    }) {
        return None;
    }
    let mut out = text.replacen(line, &format!("{indent}@Environment(\\.locale) private var locale"), 1);
    out = out.replace("i18n.language", "locale.identifier");
    if !out.contains("useTranslation(") {
        out = out
            .lines()
            .filter_map(|l| {
                if !(l.starts_with("import ") && l.contains("\"react-i18next\"")) {
                    return Some(l.to_string());
                }
                let open = l.find('{')?;
                let close = l.find('}')?;
                let names: Vec<&str> = l[open + 1..close]
                    .split(',')
                    .map(str::trim)
                    .filter(|n| !n.is_empty() && *n != "useTranslation")
                    .collect();
                (!names.is_empty())
                    .then(|| format!("{}{{ {} }}{}", &l[..open], names.join(", "), &l[close + 1..]))
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
    }
    Some(out)
}

/// `Error(m)` of the `"js"` import (`throw new Error(m)`, `fail(Error(m))`) as the stdlib's
/// `RuntimeError(message: m)`, which is a JS `Error` on TS (`instanceof Error`, `.message`). The
/// `"js"` import of `Error` goes once nothing reads it (`stdlib::prune_js`).
fn runtime_errors(text: &str) -> Option<String> {
    let imports_error =
        text.lines().any(|l| l.starts_with("import {") && l.ends_with("from \"js\"") && l.contains("Error"));
    if !imports_error {
        return None;
    }
    let word = |c: char| c.is_alphanumeric() || c == '_' || c == '.';
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut changed = false;
    while let Some(at) = rest.find("Error(") {
        if rest[..at].ends_with(word) || rest[..at].trim_end().ends_with("import {") {
            out.push_str(&rest[..at + "Error(".len()]);
            rest = &rest[at + "Error(".len()..];
            continue;
        }
        out.push_str(&rest[..at]);
        out.push_str("RuntimeError(message: ");
        rest = &rest[at + "Error(".len()..];
        changed = true;
    }
    out.push_str(rest);
    changed.then(|| stdlib::prune_js(&out))
}

/// React Native's `void Linking.openURL(s)` in a view (a link opened and nothing awaited: written
/// `task { try await Linking.openURL(s) }`) as the view's `@Environment(\.openURL)` action,
/// SwiftUI's `OpenURLAction`: `if let url = URL(string: s) { openURL(url) }`. A link nothing can
/// open is dropped either way (JS's rejection goes unhandled, the action drops it). An awaited
/// `Linking.openURL` (a caller that catches its rejection) stays.
/// A module only development builds load, as TS wrote the boundary (`const X = __DEV__ ?
/// require(p).default : null`, read as `X ? <X /> : alt`): Swift's compile-time conditional, so
/// a release build never reads the module (#1152).
///
/// ```text
/// #if DEBUG
/// import { default as X } from "p"
/// #endif
/// … #if DEBUG X() #else alt #endif
/// ```
///
/// Only when every other read of `X` is the `if let X = X { … } else { … }` that draws it.
fn debug_requires(text: &str) -> Option<String> {
    const HEAD: &str = " = __DEV__ ? require(";
    let at = text.find(HEAD)?;
    let line_start = text[..at].rfind('\n').map_or(0, |i| i + 1);
    let declared = &text[line_start..at];
    let declared = declared.strip_prefix("private ").unwrap_or(declared);
    let declared = declared.strip_prefix("let ")?;
    let (name, ty) = match declared.split_once(": ") {
        Some((name, ty)) => (name, Some(ty.strip_suffix('?').unwrap_or(ty))),
        None => (declared, None),
    };
    if name.is_empty() || !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return None;
    }
    // `require(\n  "p",\n).default : none` up to the line's end.
    let rest = &text[at + HEAD.len()..];
    let close = rest.find(").default : none")?;
    let path = rest[..close].trim().trim_end_matches(',').trim();
    let path = path.strip_prefix('"')?.strip_suffix('"')?;
    if path.contains('"') {
        return None;
    }
    let after = &rest[close + ").default : none".len()..];
    if !after.starts_with('\n') {
        return None;
    }
    let decl_end = text.len() - after.len() + 1;
    // The one `if let X = X { body } else { alt }`.
    let open = format!("if let {name} = {name} {{");
    let use_at = text.find(&open)?;
    if text[use_at + 1..].contains(&open) {
        return None;
    }
    let block = |from: usize| -> Option<(usize, usize)> {
        let mut depth = 0i32;
        for (i, c) in text[from..].char_indices() {
            match c {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        return Some((from, from + i));
                    }
                }
                _ => {}
            }
        }
        None
    };
    let (body_open, body_close) = block(use_at + open.len() - 1)?;
    let else_head = text[body_close + 1..].strip_prefix(" else {")?;
    let else_open = text.len() - else_head.len() - 1;
    let (_, else_close) = block(else_open)?;
    let body = text[body_open + 1..body_close].trim();
    let alt = text[else_open + 1..else_close].trim();
    // Another read of the name, outside `#if DEBUG`, fails the release build's check, which
    // keeps the file as it was (`bloom check` compiles both ways).
    let mut out = String::with_capacity(text.len());
    out.push_str(&text[..use_at]);
    out.push_str(&format!("\n#if DEBUG\n{body}\n#else\n{alt}\n#endif\n"));
    out.push_str(&text[else_close + 1..]);
    // The declaration with the comment lines above it, which go with the import.
    let mut comment_start = line_start;
    while comment_start > 0 {
        let prev = text[..comment_start - 1].rfind('\n').map_or(0, |i| i + 1);
        if !text[prev..comment_start].trim_start().starts_with("//") {
            break;
        }
        comment_start = prev;
    }
    let comment = &text[comment_start..line_start];
    let decl = &text[comment_start..decl_end];
    let mut out = out.replacen(decl, "", 1);
    // The import, after the file's last one.
    let import = format!("{comment}#if DEBUG\nimport {{ default as {name} }} from \"{path}\"\n#endif\n");
    let mut lines: Vec<&str> = out.lines().collect();
    let insert_at = lines.iter().rposition(|l| l.starts_with("import ")).map_or(0, |i| i + 1);
    let tail = lines.split_off(insert_at);
    let mut next = lines.join("\n");
    if !next.is_empty() {
        next.push('\n');
    }
    next.push_str(&import);
    next.push_str(&tail.join("\n"));
    next.push('\n');
    out = next;
    // JS's `__DEV__` and `require`, and the boundary's type, once nothing reads them.
    out = stdlib::prune_js(&out);
    if let Some(ty) = ty {
        let code: String = out.lines().filter(|l| !l.starts_with("import ")).collect::<Vec<_>>().join("\n");
        if !reads_word(&code, ty) {
            out = drop_import_name(&out, ty);
        }
    }
    Some(out)
}

/// Whether `code` reads `name` as a whole word.
fn reads_word(code: &str, name: &str) -> bool {
    let word = |c: char| c.is_alphanumeric() || c == '_';
    code.match_indices(name).any(|(i, _)| {
        !code[..i].chars().next_back().is_some_and(word)
            && !code[i + name.len()..].chars().next().is_some_and(word)
    })
}

/// `out` with `name` off its `import { … }` lines (a line left empty goes).
fn drop_import_name(out: &str, name: &str) -> String {
    out.lines()
        .filter_map(|l| {
            if !l.starts_with("import {") {
                return Some(l.to_string());
            }
            let open = l.find('{')?;
            let close = l.find('}')?;
            let names: Vec<&str> = l[open + 1..close]
                .split(',')
                .map(str::trim)
                .filter(|n| !n.is_empty() && *n != name && *n != format!("type {name}"))
                .collect();
            (!names.is_empty())
                .then(|| format!("{}{{ {} }}{}", &l[..open], names.join(", "), &l[close + 1..]))
        })
        .collect::<Vec<_>>()
        .join("\n")
        + "\n"
}

/// `func open(_ event: GestureResponderEvent) { event.stopPropagation?.(); … }` handed only to
/// `.onPress(open)`: `func open() { … }`. Bloom draws `.onPress` as React Native's `Pressable`, the
/// deepest press target, so no press target around it sees the press: React Native's responder
/// grants the deepest one that asks, and react-native-web's press responder stops the click before
/// its `onPress` (lang-mention-27's nested-press tests). The call stopped nothing, and the handler
/// takes no event.
fn press_propagation_dropped(text: &str) -> Option<String> {
    const TYPE: &str = ": GestureResponderEvent) {";
    let mut out = text.to_string();
    let mut changed = false;
    let mut from = 0;
    while let Some(found) = out[from..].find(TYPE) {
        let at = from + found;
        from = at + TYPE.len();
        let line_start = out[..at].rfind('\n').map_or(0, |i| i + 1);
        let head = &out[line_start..at];
        let Some(open) = head.find("func ") else { continue };
        let Some(paren) = head[open..].find("(_ ") else { continue };
        let name = &head[open + "func ".len()..open + paren];
        let param = &head[open + paren + "(_ ".len()..];
        let word = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_alphanumeric() || c == '_');
        if !word(name) || !word(param) {
            continue;
        }
        // The body, to its closing brace.
        let body_start = from;
        let mut depth = 1;
        let mut body_end = None;
        for (i, c) in out[body_start..].char_indices() {
            match c {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        body_end = Some(body_start + i);
                        break;
                    }
                }
                _ => {}
            }
        }
        let Some(body_end) = body_end else { continue };
        let body = &out[body_start..body_end];
        let stops = [format!("{param}.stopPropagation?.()"), format!("{param}.stopPropagation()")];
        let kept: Vec<&str> =
            body.split('\n').filter(|l| !stops.iter().any(|s| l.trim() == s.as_str())).collect();
        let kept = kept.join("\n");
        if kept.len() == body.len() {
            continue;
        }
        let reads = |s: &str, n: &str| {
            s.match_indices(n).any(|(i, _)| {
                !s[..i].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.')
                    && !s[i + n.len()..].starts_with(|c: char| c.is_alphanumeric() || c == '_')
            })
        };
        if reads(&kept, param) {
            continue;
        }
        // Every other use of the handler is a press modifier's.
        let others = out.match_indices(name).filter(|(i, _)| {
            !out[..*i].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.')
                && !out[i + name.len()..].starts_with(|c: char| c.is_alphanumeric() || c == '_')
                && !(out[..*i].ends_with("func ") && out[i + name.len()..].starts_with('('))
                && !(out[..*i].ends_with(".onPress(") && out[i + name.len()..].starts_with(')'))
        });
        if others.count() > 0 {
            continue;
        }
        let header = format!("{}func {name}() {{", &out[line_start..line_start + open]);
        out = format!("{}{header}{kept}{}", &out[..line_start], &out[body_end..]);
        from = line_start + header.len();
        changed = true;
    }
    if !changed {
        return None;
    }
    if !out.contains("GestureResponderEvent)") && !out.contains("GestureResponderEvent>") {
        let uses = out.matches("GestureResponderEvent").count();
        let imported =
            out.lines().filter(|l| l.starts_with("import") && l.contains("GestureResponderEvent")).count();
        if uses == imported {
            out = drop_import_name(&out, "GestureResponderEvent");
        }
    }
    Some(out)
}

/// `try await Linking.openURL(s)` in a closure handed to a view's member function that runs it
/// in a `do` and catches (`func action(_ operation: …) async { do { try await operation() … }
/// catch let failure { … } }`): SwiftUI's `OpenURLAction` with its completion. A text that is no
/// URL throws into that catch, as JS's rejection did, and a link nothing opened runs the catch's
/// body with the error JS's `Linking` gave (main's ruling: the error path stays).
///
/// ```text
/// guard let link = URL(string: s) else { throw RuntimeError(message: "Unable to open URL: \(s)") }
/// openURL(link) { accepted in
///   if !accepted { let failure = RuntimeError(message: "Unable to open URL: \(s)"); … }
/// }
/// ```
fn awaited_open_url(text: &str) -> Option<String> {
    const OPEN: &str = "try await Linking.openURL(";
    if !text.contains(OPEN) || text.contains("var openURL") {
        return None;
    }
    let mut out = text.to_string();
    let mut headers: Vec<String> = Vec::new();
    while let Some(at) = out.find(OPEN) {
        let line_start = out[..at].rfind('\n').map_or(0, |i| i + 1);
        let line_end = out[at..].find('\n').map_or(out.len(), |e| at + e);
        if out[line_start..at].trim() != "" || !out[..line_end].ends_with(')') {
            return None;
        }
        let arg = out[at + OPEN.len()..line_end - 1].to_string();
        if arg.matches('(').count() != arg.matches(')').count() || arg.contains('"') {
            return None;
        }
        // The view around it, and the member function the closure is handed to: the nearest
        // `name(` before the line among the view's `func name(_ x: () -> …) async`.
        let view_at = out[..at].rfind(": View {\n")?;
        let header_start = out[..view_at].rfind('\n').map_or(0, |i| i + 1);
        let header = out[header_start..view_at + ": View {\n".len()].to_string();
        let view_end = out[view_at..].find("\n}\n").map_or(out.len(), |e| view_at + e);
        let view = &out[view_at..view_end];
        let mut runner: Option<(String, String, String)> = None;
        for (f, _) in view.match_indices("func ") {
            let rest = &view[f + "func ".len()..];
            let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            let sig_end = rest.find('{')?;
            let sig = &rest[..sig_end];
            let Some(param) =
                sig.split_once("(_ ").and_then(|(_, p)| p.split_once(':')).map(|(p, _)| p.trim())
            else {
                continue;
            };
            if !sig.contains("async") || !sig.contains("->") {
                continue;
            }
            // Its `do { … try await <param>() … } catch let e { body }`.
            let body = &rest[sig_end..];
            let Some(catch) = body.find("} catch") else { continue };
            if !body[..catch].contains(&format!("try await {param}()")) {
                continue;
            }
            let after = &body[catch + "} catch".len()..];
            let (bound, open) = match after.strip_prefix(" let ") {
                Some(r) => {
                    let n: String = r.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
                    (n.clone(), catch + "} catch let ".len() + n.len())
                }
                None => ("error".to_string(), catch + "} catch".len()),
            };
            let block = &body[open..];
            let Some(block) = block.trim_start().strip_prefix('{') else { continue };
            let mut depth = 1;
            let mut end = None;
            for (i, c) in block.char_indices() {
                match c {
                    '{' => depth += 1,
                    '}' => {
                        depth -= 1;
                        if depth == 0 {
                            end = Some(i);
                            break;
                        }
                    }
                    _ => {}
                }
            }
            runner = Some((name, bound, block[..end?].trim().to_string()));
            let call = format!("{}(", runner.as_ref()?.0);
            let used = out[view_at..at].rfind(&call);
            let declared = out[view_at..at].rfind(&format!("func {call}"));
            if used.is_some() && used.map(|u| u + "func ".len()) != declared {
                break;
            }
            runner = None;
        }
        let (_, bound, catch_body) = runner?;
        let failure = format!("RuntimeError(message: \"Unable to open URL: \\({arg})\")");
        let indent = &out[line_start..at];
        let replacement = format!(
            "{indent}guard let link = URL(string: {arg}) else {{ throw {failure} }}\n\
             {indent}openURL(link) {{ accepted in\n\
             {indent}  if !accepted {{\n{indent}    let {bound} = {failure}\n{indent}    {catch_body}\n{indent}  }}\n\
             {indent}}}"
        );
        out.replace_range(line_start..line_end, &replacement);
        if !headers.contains(&header) {
            headers.push(header);
        }
    }
    for header in headers {
        let at = out.find(&header)? + header.len();
        out.insert_str(at, "  @Environment(\\.openURL) private var openURL\n");
    }
    if !out.contains("Linking.") {
        out = drop_import_name(&out, "Linking");
    }
    Some(out)
}

/// The draft's `let q: QueryState<T> = useKeyedQuery({ signal in … }, key: k, …)` in a view, the
/// call a `@Query` lowers onto, as the 2.0 property it stands for: `@Query(key: k, …) private var
/// q: T = { signal in … }` (the 0.x draft has no `@Query`).
fn keyed_query_members(text: &str) -> Option<String> {
    let keyed = format!(" = {}(", view::KEYED_QUERY);
    let paged = format!(" = {}(", view::PAGED_QUERY);
    if !text.contains(&keyed) && !text.contains(&paged) {
        return None;
    }
    /// The index just past the bracket closing the one at `open` (strings skipped).
    fn close(text: &str, open: usize, pair: (char, char)) -> Option<usize> {
        let mut depth = 0;
        let mut in_str = false;
        let mut escaped = false;
        for (i, c) in text[open..].char_indices() {
            if in_str {
                match c {
                    _ if escaped => escaped = false,
                    '\\' => escaped = true,
                    '"' => in_str = false,
                    _ => {}
                }
                continue;
            }
            match c {
                '"' => in_str = true,
                c if c == pair.0 => depth += 1,
                c if c == pair.1 => {
                    depth -= 1;
                    if depth == 0 {
                        return Some(open + i + c.len_utf8());
                    }
                }
                _ => {}
            }
        }
        None
    }
    let mut out = text.to_string();
    loop {
        // The next of either call: `@Query` (`QueryState<T>`) or `@PagedQuery` (`PagedQueryState<T>`).
        let (at, marker, wrapper, attribute) = match (out.find(&keyed), out.find(&paged)) {
            (Some(k), Some(p)) if p < k => (p, &paged, ": PagedQueryState<", "PagedQuery"),
            (Some(k), _) => (k, &keyed, ": QueryState<", "Query"),
            (None, Some(p)) => (p, &paged, ": PagedQueryState<", "PagedQuery"),
            (None, None) => break,
        };
        let line_start = out[..at].rfind('\n').map_or(0, |i| i + 1);
        let decl = out[line_start..at].trim_start();
        let indent = out[line_start..at].len() - decl.len();
        let decl = decl.strip_prefix("private ").unwrap_or(decl);
        let name_ty = decl.strip_prefix("let ")?;
        let name_ty = match name_ty.split_once(wrapper) {
            Some((name, ty)) => format!("{name}: {}", ty.strip_suffix('>')?),
            None => name_ty.to_string(),
        };
        let paren = at + marker.len() - 1;
        let call_end = close(&out, paren, ('(', ')'))?;
        let brace = paren + 1 + out[paren + 1..].find('{')?;
        if !out[paren + 1..brace].trim().is_empty() {
            return None;
        }
        let closure_end = close(&out, brace, ('{', '}'))?;
        let closure = out[brace..closure_end].to_string();
        let args = out[closure_end..call_end - 1]
            .trim()
            .trim_start_matches(',')
            .trim()
            .trim_end_matches(',')
            .to_string();
        let replacement = format!(
            "{}@{attribute}({args}) private var {name_ty} = {closure}",
            &out[line_start..line_start + indent]
        );
        out.replace_range(line_start..call_end, &replacement);
    }
    Some(out)
}

fn open_url_environment(text: &str) -> Option<String> {
    const OPEN: &str = "task { try await Linking.openURL(";
    if !text.contains(OPEN) || text.contains("openURL(url)") || text.contains("var openURL") {
        return None;
    }
    let mut out = String::with_capacity(text.len());
    let mut structs: Vec<usize> = Vec::new();
    let mut rest = text;
    let mut offset = 0;
    while let Some(at) = rest.find(OPEN) {
        let start = at + OPEN.len();
        // The argument up to its `)` and the task's `}`, on one line.
        let line_end = rest[start..].find('\n').map_or(rest.len(), |e| start + e);
        let close = rest[start..line_end].rfind(") }")? + start;
        let arg = &rest[start..close];
        if arg.matches('(').count() != arg.matches(')').count() {
            return None;
        }
        let head = &text[..offset + at];
        let view = head.rfind(": View {\n")?;
        let view_line = head[..view].rfind('\n').map_or(0, |l| l + 1);
        if !structs.contains(&view_line) {
            structs.push(view_line);
        }
        out.push_str(&rest[..at]);
        out.push_str(&format!("if let url = URL(string: {arg}) {{ openURL(url) }}"));
        rest = &rest[close + ") }".len()..];
        offset = text.len() - rest.len();
    }
    out.push_str(rest);
    // `@Environment(\.openURL) private var openURL` first in each view that opens one, found by
    // its header line (the replacements above shifted the offsets).
    for view_line in structs {
        let header = &text[view_line..view_line + text[view_line..].find('\n')? + 1];
        if out.matches(header).count() != 1 {
            return None;
        }
        let at = out.find(header)? + header.len();
        out.insert_str(at, "  @Environment(\\.openURL) private var openURL\n");
    }
    // `Linking` off the react-native import once nothing reads it.
    if !out.contains("Linking.") {
        out = out
            .lines()
            .filter_map(|l| {
                if !(l.starts_with("import ")
                    && l.ends_with("from \"react-native\"")
                    && l.contains("Linking"))
                {
                    return Some(l.to_string());
                }
                let open = l.find('{')?;
                let close = l.find('}')?;
                let names: Vec<&str> = l[open + 1..close]
                    .split(',')
                    .map(str::trim)
                    .filter(|n| !n.is_empty() && *n != "Linking")
                    .collect();
                (!names.is_empty())
                    .then(|| format!("{}{{ {} }}{}", &l[..open], names.join(", "), &l[close + 1..]))
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
    }
    Some(out)
}

/// The role a Bloom theme colour (`colors.textSecondary`) paints (`spec/language.json`'s colors).
const THEME_ROLES: &[(&str, &str)] = &[
    ("text", "foreground"),
    ("textSecondary", "muted"),
    ("textTertiary", "textTertiary"),
    ("primary", "primary"),
    ("primarySubtleForeground", "primaryText"),
    ("primaryForeground", "onPrimary"),
    ("secondary", "secondary"),
    ("secondaryForeground", "onSecondary"),
    ("background", "background"),
    ("border", "border"),
    ("success", "success"),
    ("warning", "warning"),
    ("error", "error"),
    ("info", "info"),
    ("destructive", "destructive"),
    ("white", "white"),
    ("black", "black"),
    ("accent", "accent"),
];

/// An icon's side in points as its `iconSize` token, a named rung over a numeric one.
fn icon_size_token(points: &str) -> Option<String> {
    const NAMED: &[(&str, &str)] = &[
        ("8", "2xs"),
        ("12", "xs"),
        ("16", "sm"),
        ("20", "md"),
        ("24", "lg"),
        ("28", "xl"),
        ("32", "2xl"),
        ("48", "3xl"),
    ];
    let token = NAMED
        .iter()
        .find(|(p, _)| *p == points)
        .map(|(_, t)| *t)
        .or_else(|| bloom_lang::is_token("iconSize", points).then_some(points))?;
    Some(match bloom_lang::swift_token_name("iconSize", token) {
        Some(name) => format!(".{name}"),
        None => format!("\"{token}\""),
    })
}

/// `typealias NoteTipIcon = ComponentType<{ width: Float?, height: Float?, fill: String? }>`, a
/// struct's `let icon: NoteTipIcon` drawn as `tip.icon(width: 20, height: 20, fill: colors.text)`:
/// the standard library's `Glyph` (#1205), drawn as `Icon(tip.icon).size(.md).foregroundStyle(.foreground)`.
/// Only when every draw of every field of the alias is one at a square size of the icon scale and
/// a theme colour's role; a TS icon component fits a `Glyph`, so callers stay as they are.
fn icon_glyphs(text: &str) -> Option<String> {
    const HEAD: &str = "typealias ";
    let mut out = text.to_string();
    let mut changed = false;
    for line in text.lines() {
        let Some(at) = line.find(HEAD) else { continue };
        let rest = &line[at + HEAD.len()..];
        let Some((alias, ty)) = rest.split_once(" = ") else { continue };
        let Some(props) = ty.strip_prefix("ComponentType<{").and_then(|t| t.strip_suffix("}>")) else {
            continue;
        };
        let icon_props =
            props.split(',').map(str::trim).filter(|p| !p.is_empty()).all(|p| {
                matches!(p, "width: Float?" | "height: Float?" | "fill: String?" | "color: String?")
            });
        if !icon_props || !alias.chars().all(|c| c.is_alphanumeric() || c == '_') {
            continue;
        }
        // The fields of the alias's type, and each draw of one.
        let fields: Vec<String> = out
            .lines()
            .filter_map(|l| {
                let l = l.trim();
                let l = l.strip_prefix("let ").or_else(|| l.strip_prefix("var "))?;
                let (name, ty) = l.split_once(": ")?;
                let ty = ty.split(" =").next()?.trim();
                (ty == alias || ty == format!("{alias}?")).then(|| name.to_string())
            })
            .collect();
        if fields.is_empty() {
            continue;
        }
        let mut edits: Vec<(usize, usize, String)> = Vec::new();
        let mut ok = true;
        for field in &fields {
            let needle = format!(".{field}(width: ");
            for (i, _) in out.match_indices(&needle) {
                // The receiver: a name or a member chain before `.field`.
                let start = out[..i]
                    .rfind(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.'))
                    .map_or(0, |s| s + 1);
                let receiver = &out[start..i];
                let args_start = i + needle.len() - "width: ".len();
                let Some(close) = out[args_start..].find(')').map(|c| args_start + c) else {
                    ok = false;
                    break;
                };
                let args: Vec<(&str, &str)> =
                    out[args_start..close].split(',').filter_map(|a| a.trim().split_once(": ")).collect();
                let get = |k: &str| args.iter().find(|(n, _)| *n == k).map(|(_, v)| v.trim());
                let (Some(w), Some(h)) = (get("width"), get("height")) else {
                    ok = false;
                    break;
                };
                let color = get("fill").or(get("color"));
                let role = color.and_then(|c| {
                    let key = c.rsplit('.').next()?;
                    c.contains("colors.").then_some(())?;
                    THEME_ROLES.iter().find(|(k, _)| *k == key).map(|(_, r)| *r)
                });
                let size = (w == h).then(|| icon_size_token(w)).flatten();
                let (Some(size), Some(role)) = (size, role) else {
                    ok = false;
                    break;
                };
                if receiver.is_empty() || args.len() != if color.is_some() { 3 } else { 2 } {
                    ok = false;
                    break;
                }
                edits.push((
                    start,
                    close + 1,
                    format!("Icon({receiver}.{field}).size({size}).foregroundStyle(.{role})"),
                ));
            }
        }
        if !ok || edits.is_empty() {
            continue;
        }
        edits.sort_by_key(|e| std::cmp::Reverse(e.0));
        for (s, e, with) in edits {
            out.replace_range(s..e, &with);
        }
        out = out.replacen(&format!("{HEAD}{alias} = {ty}"), &format!("{HEAD}{alias} = Glyph"), 1);
        changed = true;
    }
    if !changed {
        return None;
    }
    if !out.lines().any(|l| !l.starts_with("import") && l.contains("ComponentType")) {
        out = drop_import_name(&out, "ComponentType");
    }
    Some(out)
}

/// `let insets = useSafeAreaInsets()` in a view: SwiftUI's `@Environment(\.safeAreaInsets) private
/// var insets` (#1204), an `EdgeInsets` read live; its `left` and `right` are `leading` and
/// `trailing`. Only a view's own line (a hook function keeps the hook).
fn safe_area_environment(text: &str) -> Option<String> {
    const CALL: &str = " = useSafeAreaInsets()";
    let mut out = String::with_capacity(text.len());
    let mut names: Vec<String> = Vec::new();
    let mut in_view = false;
    for line in text.split_inclusive('\n') {
        if !line.starts_with(' ') && !line.trim().is_empty() {
            in_view = line.contains(": View {");
        }
        let trimmed = line.trim_start();
        let indent = &line[..line.len() - trimmed.len()];
        if in_view
            && let Some(name) = trimmed.strip_prefix("let ").and_then(|l| l.trim_end().strip_suffix(CALL))
            && name.chars().all(|c| c.is_alphanumeric() || c == '_')
        {
            out.push_str(&format!("{indent}@Environment(\\.safeAreaInsets) private var {name}\n"));
            names.push(name.to_string());
            continue;
        }
        out.push_str(line);
    }
    if names.is_empty() {
        return None;
    }
    for name in &names {
        out = out.replace(&format!("{name}.left"), &format!("{name}.leading"));
        out = out.replace(&format!("{name}.right"), &format!("{name}.trailing"));
    }
    if !out.contains("useSafeAreaInsets(") {
        out = drop_import_name(&out, "useSafeAreaInsets");
    }
    Some(out)
}

/// `let surfaceFill = useSurfaceFill()`, `let { colors } = useTheme()`: a styling hook's result
/// that nothing reads once its style became a modifier (`.background(.surfaceFill)`). These hooks
/// only read the theme's context, so the line goes, and the hook's import once unused.
fn unused_style_hooks(text: &str) -> Option<String> {
    const HOOKS: &[&str] = &["useTheme", "useSurfaceFill", "useColorTokens", "useColorScheme"];
    let read = |name: &str, skip: (usize, usize)| {
        text.match_indices(name).any(|(at, _)| {
            let end = at + name.len();
            let word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
            // An import's module path is no read (`"@oxy.so/bloom/theme"` names no `theme`).
            let line_start = text[..at].rfind('\n').map_or(0, |i| i + 1);
            let line = &text[line_start..];
            let line_end = line.find('\n').map_or(text.len(), |i| line_start + i);
            // A comment names no read (`// theme.colors.primary + '15'` explains a port), and
            // neither does another view's own `let theme = useTheme()` in the same file.
            let comment = text[line_start..at].contains("//");
            let hook_let = text[line_start..line_end].trim().strip_prefix("let ").is_some_and(|rest| {
                rest.split_once(" = ")
                    .and_then(|(_, call)| call.strip_suffix("()"))
                    .is_some_and(|hook| HOOKS.contains(&hook))
            });
            !(skip.0 <= at && at < skip.1)
                && !comment
                && !hook_let
                && !line.starts_with("import ")
                && !text[..at].ends_with(|c: char| word(c) || c == '.' || c == '/')
                && !text[end..].starts_with(word)
        })
    };
    let mut cuts = Vec::new();
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let start = at;
        at += line.len();
        let Some(rest) = line.trim().strip_prefix("let ") else { continue };
        let Some((names, call)) = rest.split_once(" = ") else { continue };
        let Some(hook) = call.strip_suffix("()") else { continue };
        if !HOOKS.contains(&hook) {
            continue;
        }
        let names: Vec<&str> = names
            .trim_start_matches('{')
            .trim_end_matches('}')
            .split(',')
            .map(|n| n.split(':').next_back().unwrap_or("").trim())
            .collect();
        if names.iter().any(|n| n.is_empty() || !n.chars().all(|c| c.is_alphanumeric() || c == '_')) {
            continue;
        }
        if names.iter().all(|n| !read(n, (start, at))) {
            cuts.push((start, at, hook));
        }
    }
    if cuts.is_empty() {
        return None;
    }
    let mut out = text.to_string();
    for (start, end, _) in cuts.iter().rev() {
        out.replace_range(*start..*end, "");
    }
    // The hook's import, once nothing calls it.
    for (_, _, hook) in &cuts {
        if out.contains(&format!("{hook}(")) {
            continue;
        }
        out = out
            .lines()
            .filter_map(|l| {
                if !(l.starts_with("import {") && l.split(['{', '}', ',']).any(|n| n.trim() == *hook)) {
                    return Some(l.to_string());
                }
                let open = l.find('{')?;
                let close = l.find('}')?;
                let names: Vec<&str> = l[open + 1..close]
                    .split(',')
                    .map(str::trim)
                    .filter(|n| !n.is_empty() && n != hook)
                    .collect();
                (!names.is_empty())
                    .then(|| format!("{}{{ {} }}{}", &l[..open], names.join(", "), &l[close + 1..]))
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
    }
    Some(out)
}

/// A row closure TS typed `VirtualListRow<T>` (`({ item }: VirtualListRow<T>) => …`, FlashList's
/// `{ item, index }`), held by a `let` and handed to `VirtualList(rows, f)`: Swift's form, the item
/// closure `{ item: T in … }` and `VirtualList(rows) { item in f(item) }` (with the index,
/// `VirtualList(rows.enumerated()) { index, item in f(index, item) }`). The language names no
/// row type (main's ruling, as SwiftUI's `List` has none).
fn virtual_list_rows(text: &str) -> Option<String> {
    let mut out = text.to_string();
    let mut rows: Vec<(String, bool)> = Vec::new();
    // `let f = { arg: VirtualListRow<T> in` (a closure) or `fn f(arg: VirtualListRow<T>) -> View {`
    // (a view's member), then `let { item } = arg`; TS's `({ item }: { item: T })` too, when it
    // is handed to a `VirtualList`.
    const HEADS: [(&str, bool, bool); 4] = [
        ("{ arg: VirtualListRow<", true, false),
        ("(arg: VirtualListRow<", false, false),
        ("{ arg: { item: ", true, true),
        ("(arg: { item: ", false, true),
    ];
    let mut from = 0;
    while let Some((at, closure, record, head_len)) = HEADS
        .iter()
        .filter_map(|(head, closure, record)| {
            out[from..].find(head).map(|i| (from + i, *closure, *record, head.len()))
        })
        .min()
    {
        from = at + head_len;
        let ty_start = at + head_len;
        let mut depth = 1i32;
        let mut ty_end = None;
        let (open, close) = if record { ('{', '}') } else { ('<', '>') };
        for (i, c) in out[ty_start..].char_indices() {
            if c == open || (record && matches!(c, '(' | '[' | '<')) {
                depth += 1;
            } else if c == close || (record && matches!(c, ')' | ']' | '>')) {
                depth -= 1;
                if depth == 0 {
                    ty_end = Some(ty_start + i);
                    break;
                }
            }
        }
        let Some(ty_end) = ty_end else { continue };
        let mut ty = out[ty_start..ty_end].trim().to_string();
        // `{ item: T, index: Int }`: the index is FlashList's too.
        if record {
            if let Some((item, index)) = ty.rsplit_once(", index: ") {
                if !matches!(index.trim(), "Int" | "Float") {
                    continue;
                }
                ty = item.trim().to_string();
            }
            if ty.contains(", ") && !ty.starts_with(['{', '(', '[']) {
                continue;
            }
        }
        let after = &out[ty_end + 1..];
        let Some(line_end) = after.find('\n') else { continue };
        let rest_of_line = after[..line_end].trim().to_string();
        if closure && rest_of_line != "in"
            || !closure && !(rest_of_line.starts_with(')') && rest_of_line.ends_with('{'))
        {
            continue;
        }
        let next = &after[line_end + 1..];
        let Some(next_end) = next.find('\n') else { continue };
        let Some(fields) =
            next[..next_end].trim().strip_prefix("let {").and_then(|f| f.strip_suffix("} = arg"))
        else {
            continue;
        };
        let fields: Vec<&str> = fields.split(',').map(str::trim).collect();
        let index = match fields.as_slice() {
            ["item"] => false,
            ["item", "index"] | ["index", "item"] => true,
            _ => continue,
        };
        let before = out[..at].trim_end();
        let name = if closure {
            before.strip_suffix('=').map(str::trim_end).and_then(|bound| {
                let name = bound.rsplit(|c: char| c.is_whitespace()).next()?;
                bound.ends_with(&format!("let {name}")).then(|| name.to_string())
            })
        } else {
            before.rsplit(|c: char| c.is_whitespace()).next().and_then(|name| {
                before.strip_suffix(name)?.trim_end().ends_with("fn").then(|| name.to_string())
            })
        };
        let Some(name) = name else { continue };
        // TS's own record type: only a row handed to a `VirtualList`.
        if record && !out.contains(&format!(", {name})")) {
            continue;
        }
        let params = if index { format!("index: Int, item: {ty}") } else { format!("item: {ty}") };
        let head = if closure { format!("{{ {params} in\n") } else { format!("({params}{rest_of_line}\n") };
        let remove_to = ty_end + 1 + line_end + 1 + next_end + 1;
        out.replace_range(at..remove_to, &head);
        from = at + head.len();
        // A row that may draw nothing (`-> View?`) is handed on by name (bloomc calls it with the
        // item); a trailing row builds a `View`.
        if !closure && rest_of_line.contains("-> View?") {
            continue;
        }
        rows.push((name, index));
    }
    if out == text {
        return None;
    }
    for (name, index) in &rows {
        let tail = format!(", {name})");
        let mut from = 0;
        while let Some(rel) = out[from..].find("VirtualList(") {
            let open = from + rel + "VirtualList(".len();
            let Some(close) = out[open..].find(&tail).map(|i| open + i) else { break };
            let rows_text = out[open..close].to_string();
            let line = &out[out[..open].rfind('\n').map_or(0, |i| i + 1)..open];
            // One argument on the call's own line, outside a comment.
            if rows_text.contains(['\n', ',', '{', '}']) || line.trim_start().starts_with("//") {
                from = open;
                continue;
            }
            let replacement = if *index {
                format!("VirtualList({rows_text}.enumerated()) {{ index, item in {name}(index, item) }}")
            } else {
                format!("VirtualList({rows_text}) {{ item in {name}(item) }}")
            };
            let start = open - "VirtualList(".len();
            out.replace_range(start..close + tail.len(), &replacement);
            from = start + replacement.len();
        }
    }
    // The TS type's import is no longer read.
    for spelling in ["type VirtualListRow, ", ", type VirtualListRow", "type VirtualListRow"] {
        out = out.replace(spelling, "");
    }
    let lines: Vec<&str> =
        out.lines().filter(|l| !(l.starts_with("import {  }") || l.starts_with("import { }"))).collect();
    Some(lines.join("\n") + if out.ends_with('\n') { "\n" } else { "" })
}

#[cfg(test)]
mod deprecation_tests {
    #[test]
    fn a_deprecated_name_is_written_as_its_rename() {
        let source = "@available(*, deprecated, renamed: \"newer\")\nfunc older() -> Int { 1 }\n\n\
                      func newer() -> Int { 2 }\n\npublic func value() -> Int { older() }\n";
        let fixed = super::deprecations_fixed(source, "Value.bloom", &bloom_lang::Options::default());
        assert_eq!(
            fixed.as_deref(),
            Some(
                "@available(*, deprecated, renamed: \"newer\")\nfunc older() -> Int { 1 }\n\n\
                 func newer() -> Int { 2 }\n\npublic func value() -> Int { newer() }\n"
            )
        );
    }
}

#[cfg(test)]
mod style_hook_tests {
    use super::unused_style_hooks;

    #[test]
    fn an_unread_styling_hook_goes_with_its_import() {
        let text = "import { useSurfaceFill, useTheme } from \"@oxy.so/bloom/styles\"\n\n\
                    public struct Bar: View {\n  let surfaceFill = useSurfaceFill()\n  let { colors } = useTheme()\n\n  \
                    var body: some View {\n    Text(colors.primary).background(.surfaceFill)\n  }\n}\n";
        let out = unused_style_hooks(text).expect("dropped");
        assert!(!out.contains("useSurfaceFill"), "{out}");
        assert!(out.contains("let { colors } = useTheme()"), "{out}");
        assert!(out.contains("import { useTheme } from"), "{out}");
    }

    #[test]
    fn the_theme_modules_path_is_no_read_of_theme() {
        let text = "import { useTheme } from \"@oxy.so/bloom/theme\"\n\n\
                    public struct Bar: View {\n  let theme = useTheme()\n\n  \
                    var body: some View {\n    Text(\"x\").foreground(.muted)\n  }\n}\n";
        let out = unused_style_hooks(text).expect("dropped");
        assert!(!out.contains("useTheme"), "{out}");
        assert!(!out.contains("@oxy.so/bloom/theme"), "{out}");
    }
}

#[cfg(test)]
mod locale_tests {
    use super::locale_environment;

    #[test]
    fn i18n_language_is_the_views_locale() {
        let text = "import { useTranslation } from \"react-i18next\"\n\npublic struct Card: View {\n  let { i18n } = useTranslation()\n\n  \
                    var body: some View {\n    Text(date.formatted(locale: i18n.language))\n  }\n}\n";
        let out = locale_environment(text).expect("rewritten");
        assert!(out.contains("  @Environment(\\.locale) private var locale\n"), "{out}");
        assert!(out.contains("locale: locale.identifier"), "{out}");
        assert!(!out.contains("react-i18next"), "{out}");
    }
}

#[cfg(test)]
mod open_url_tests {
    use super::open_url_environment;

    /// `task { try await Linking.openURL(s) }` (JS's `void Linking.openURL(s)`) in two views: each
    /// view takes the action, and `Linking` leaves the import.
    #[test]
    fn a_fire_and_forget_link_is_the_open_url_action() {
        let text = "import { Linking, View } from \"react-native\"\n\npublic struct A: View {\n  let href: String\n  var body: some View {\n    Text(\"a\").onPress { task { try await Linking.openURL(href) } }\n  }\n}\n\nprivate struct B: View {\n  var body: some View {\n    Text(\"b\").onPress { task { try await Linking.openURL(link(\"b\")) } }\n  }\n}\n";
        let out = open_url_environment(text).unwrap();
        assert_eq!(out.matches("  @Environment(\\.openURL) private var openURL\n").count(), 2, "{out}");
        assert!(
            out.contains(
                "public struct A: View {\n  @Environment(\\.openURL) private var openURL\n  let href"
            ),
            "{out}"
        );
        assert!(out.contains("if let url = URL(string: href) { openURL(url) }"), "{out}");
        assert!(out.contains("if let url = URL(string: link(\"b\")) { openURL(url) }"), "{out}");
        assert!(out.starts_with("import { View } from \"react-native\""), "{out}");
    }
}

#[cfg(test)]
mod runtime_error_tests {
    use super::runtime_errors;

    #[test]
    fn a_js_error_is_a_runtime_error() {
        let text = "import { Error } from \"js\"\n\nfunc f() { fail(Error(\"No track\")) }\nlet e = JSError.cast(x)\n";
        let out = runtime_errors(text).unwrap();
        assert!(out.contains("fail(RuntimeError(message: \"No track\"))"), "{out}");
        assert!(out.contains("JSError.cast(x)"), "{out}");
        assert!(!out.contains("from \"js\""), "{out}");
    }
}

#[cfg(test)]
mod press_propagation_tests {
    use super::press_propagation_dropped;

    #[test]
    fn a_press_handlers_stop_propagation_goes_with_its_event() {
        let source = "import { type GestureResponderEvent } from \"react-native\"\n\n\
                      struct Notice: View {\n  func open(_ event: GestureResponderEvent) {\n    \
                      event.stopPropagation?.()\n    push(\"/x\")\n  }\n\n  \
                      var body: some View { Text(\"x\").onPress(open) }\n}\n";
        assert_eq!(
            press_propagation_dropped(source).as_deref(),
            Some(
                "\nstruct Notice: View {\n  func open() {\n    push(\"/x\")\n  }\n\n  \
                 var body: some View { Text(\"x\").onPress(open) }\n}\n"
            )
        );
    }

    #[test]
    fn a_handler_read_elsewhere_or_reading_its_event_stays() {
        let read = "struct N: View {\n  func open(_ event: GestureResponderEvent) {\n    \
                    event.stopPropagation()\n    log(event.nativeEvent)\n  }\n  \
                    var body: some View { Text(\"x\").onPress(open) }\n}\n";
        assert_eq!(press_propagation_dropped(read), None);
        let handed = "struct N: View {\n  func open(_ event: GestureResponderEvent) {\n    \
                      event.stopPropagation()\n  }\n  var body: some View { Row(onPress: open) }\n}\n";
        assert_eq!(press_propagation_dropped(handed), None);
    }
}

#[cfg(test)]
mod icon_glyph_tests {
    use super::icon_glyphs;

    #[test]
    fn a_stored_icon_component_drawn_at_one_size_is_a_glyph() {
        let source = "import { type ComponentType } from \"react\"\n\n\
                      public typealias TipIcon = ComponentType<{ width: Float?, height: Float?, fill: String? }>\n\n\
                      public struct Tip {\n  let icon: TipIcon\n}\n\n\
                      struct Row: View {\n  let tip: Tip\n  var body: some View { \
                      tip.icon(width: 20, height: 20, fill: colors.textSecondary) }\n}\n";
        let out = icon_glyphs(source).expect("a glyph");
        assert!(out.contains("public typealias TipIcon = Glyph"), "{out}");
        assert!(out.contains("Icon(tip.icon).size(.md).foregroundStyle(.muted)"), "{out}");
        assert!(!out.contains("ComponentType"), "{out}");
    }

    #[test]
    fn an_icon_drawn_at_two_sides_or_an_unknown_colour_stays() {
        let source = "public typealias TipIcon = ComponentType<{ width: Float?, height: Float?, fill: String? }>\n\
                      struct Row: View {\n  let icon: TipIcon\n  var body: some View { \
                      icon(width: 20, height: 24, fill: colors.text) }\n}\n";
        assert_eq!(icon_glyphs(source), None);
        let hex = source.replace("height: 24, fill: colors.text", "height: 20, fill: \"#fff\"");
        assert_eq!(icon_glyphs(&hex), None);
    }
}

#[cfg(test)]
mod safe_area_tests {
    use super::safe_area_environment;

    #[test]
    fn a_views_insets_are_its_environment() {
        let source = "import { useSafeAreaInsets } from \"react-native-safe-area-context\"\n\n\
                      public struct Badge: View {\n  let insets = useSafeAreaInsets()\n\n  \
                      var body: some View { Text(\"x\").padding(.leading, insets.left + 8) }\n}\n";
        let out = safe_area_environment(source).expect("the environment");
        assert!(out.contains("  @Environment(\\.safeAreaInsets) private var insets\n"), "{out}");
        assert!(out.contains("insets.leading + 8"), "{out}");
        assert!(!out.contains("react-native-safe-area-context"), "{out}");
    }
}

#[cfg(test)]
mod awaited_open_url_tests {
    use super::awaited_open_url;

    #[test]
    fn an_awaited_open_url_runs_the_actions_catch_when_not_opened() {
        let source = "import { Linking } from \"react-native\"\n\n\
                      public struct Card: View {\n  @State private var error = \"\"\n  \
                      func action(_ operation: () -> Promise<JSONValue>) async {\n    do {\n      \
                      try await operation()\n    } catch let failure {\n      error = describe(failure)\n    }\n  }\n\n  \
                      var body: some View {\n    Button(\"Open\") {\n      task {\n        await action({\n          \
                      let url = try await link()\n          try await Linking.openURL(url)\n        })\n      }\n    }\n  }\n}\n";
        let out = awaited_open_url(source).expect("the completion form");
        assert!(out.contains("  @Environment(\\.openURL) private var openURL\n"), "{out}");
        assert!(out.contains("guard let link = URL(string: url) else { throw RuntimeError("), "{out}");
        assert!(out.contains("openURL(link) { accepted in"), "{out}");
        assert!(
            out.contains("let failure = RuntimeError(message: \"Unable to open URL: \\(url)\")"),
            "{out}"
        );
        assert!(out.contains("error = describe(failure)\n            }\n          }"), "{out}");
        assert!(!out.contains("Linking"), "{out}");
    }
}

/// The draft's mark on a record field TS declares `T | null` (`crate::module`'s `struct_fields`):
/// the 0.x draft has no attribute on a field, so the field is marked and, in the 2.0 text,
/// written `@jsNull let x: T?` (`@jsNull var x: T? = none` when TS's is optional).
pub(crate) const JS_NULL_MARKER: &str = "// bloom:js-null-field";

/// `text` with each marked field `@jsNull`, and the marks gone.
fn js_null_fields(text: &str) -> String {
    if !text.contains(JS_NULL_MARKER) {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut marked = false;
    for line in text.split_inclusive('\n') {
        if line.trim() == JS_NULL_MARKER {
            marked = true;
            continue;
        }
        if marked {
            let indent = &line[..line.len() - line.trim_start().len()];
            let rest = line.trim_start();
            if (rest.starts_with("let ") || rest.starts_with("var ")) && rest.contains('?') {
                out.push_str(indent);
                out.push_str("@jsNull ");
                out.push_str(rest);
                marked = false;
                continue;
            }
            // A comment between the mark and the field keeps the mark for the field.
            if !rest.starts_with("//") {
                marked = false;
            }
        }
        out.push_str(line);
    }
    out
}
