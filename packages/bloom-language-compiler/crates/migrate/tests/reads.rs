//! Reads the TS spells as patterns or kind tests: list destructures, JSON members, rest props.

use bloom_migrate::{Status, migrate};

fn module(name: &str, ts: &str) -> String {
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let ts = format!(
        "import {{ Text }} from '@oxy.so/bloom-language';\n\nexport const Label = () => Text('x');\n\n{ts}"
    );
    let m = migrate(&ts, &format!("components/{name}.tsx"), &options);
    assert!(
        matches!(m.status, Status::Migrated | Status::NeedsReview),
        "{:?} {:?} {:?}",
        m.status,
        m.reasons,
        m.bloom
    );
    m.bloom.unwrap_or_default()
}

/// `const [a, b] = s.split(':')` is a list, never a TS tuple: each element is read as JS reads
/// one past the end (main's ruling), so a short list gives `none`, not a trap.
#[test]
fn a_list_destructure_reads_each_element() {
    let bloom = module(
        "clock",
        "export function minutesOf(time: string): string | undefined {\n\
         \x20 const [hours, minutes] = time.split(':');\n\
         \x20 return minutes ?? hours;\n}\n",
    );
    assert!(bloom.contains("let hoursMinutesParts = time"), "{bloom}");
    assert!(bloom.contains("let hours = hoursMinutesParts.first"), "{bloom}");
    assert!(bloom.contains("hoursMinutesParts.count > 1 ? hoursMinutesParts[1] : none"), "{bloom}");
}

/// `typeof l.title === 'string' && l.title ? l.title : d` of a JSON record: the member's string,
/// bound by name where it is tested. Outside a package the standard library's `JSONValue` is not in
/// scope, so `title` stays a `Foreign` and its `.isEmpty` is TS's, which has none (it was written as
/// it was, `undefined` at run time): the file is refused with the draft kept for reading, instead
/// of migrated with a test that is always true.
#[test]
fn a_json_member_kind_test_binds_the_member() {
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let ts = "import { Text } from '@oxy.so/bloom-language';\n\nexport const Label = () => Text('x');\n\n\
         export function titles(items: Record<string, unknown>[]): string[] {\n\
         \x20 return items.map((l: Record<string, unknown>) =>\n\
         \x20   typeof l.title === 'string' && l.title ? l.title : 'Untitled',\n\
         \x20 );\n}\n";
    let m = migrate(ts, "components/titles.tsx", &options);
    assert_eq!(m.status, Status::Refused, "{:?}", m.bloom);
    assert_eq!(m.reasons.len(), 1, "{:?}", m.reasons);
    assert_eq!(m.reasons[0].code, "bloomc:B0601");
    let bloom = m.bloom.unwrap_or_default();
    assert!(bloom.contains("if let title = l[\"title\"]?.string"), "{bloom}");
    assert!(bloom.contains("!title.isEmpty ? title : \"Untitled\""), "{bloom}");
}

/// A `(…): Promise<void>` function whose returns chain the promise is `async throws`: each
/// returned promise awaited (its rejection propagates), `Promise.resolve().then(f)` one
/// microtask (`await Task.yield()`) then `f`'s body (main's ruling).
#[test]
fn a_promise_function_that_chains_is_async_throws() {
    let bloom = crate_module_src(
        "menu",
        "declare function present(label: string): Promise<void>;\n\
         let open = false;\n\
         function show(label: string, aborted: boolean, onClosed: () => void): Promise<void> {\n\
         \x20 if (aborted) return Promise.resolve().then(() => onClosed());\n\
         \x20 open = true;\n\
         \x20 return present(label).then(() => {\n\
         \x20   open = false;\n\
         \x20 });\n}\n\
         export function showAgain(label: string): Promise<void> {\n\
         \x20 return show(label, false, () => {});\n}\n",
    );
    assert!(bloom.contains("await Task.yield()\n"), "{bloom}");
    assert!(bloom.contains("try await present(label)\n"), "{bloom}");
    assert!(bloom.contains("try await show(label, false"), "{bloom}");
    assert!(!bloom.contains(".then"), "{bloom}");
}

/// The first pass's text, whether or not it checks (the test does not need `Task.yield`).
fn crate_module_src(name: &str, ts: &str) -> String {
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let ts = format!(
        "import {{ Text }} from '@oxy.so/bloom-language';\n\nexport const Label = () => Text('x');\n\n{ts}"
    );
    let m = migrate(&ts, &format!("components/{name}.tsx"), &options);
    m.bloom.unwrap_or_default()
}

/// `const [h, m] = s.split(':').map(Number)` tested by `Number.isInteger` before any use: one
/// `guard let`, each element read as JS reads past the end, then `Int(exactly:)` (NaN, ±Infinity,
/// a fraction and a missing element all fail it, as they fail `Number.isInteger`).
#[test]
fn integer_parts_tested_by_is_integer_are_one_guard() {
    // The first pass's text: `Int(exactly:)` and `Double.nan` check from #1131 on.
    let bloom = crate_module_src(
        "clock2",
        "export function total(time: string): number | null {\n\
         \x20 const [hours, minutes] = time.split(':').map(Number);\n\
         \x20 if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;\n\
         \x20 return hours * 60 + minutes;\n}\n",
    );
    assert!(bloom.contains("guard let hoursValue = hoursMinutesParts.first, let hours = Int("), "{bloom}");
    assert!(bloom.contains("let minutes = Int(exactly: minutesValue)"), "{bloom}");
    assert!(bloom.contains("part.trimmed().isEmpty ? 0.0 :"), "{bloom}");
    assert!(!bloom.contains("Number"), "{bloom}");
}

/// `X(props)` above `const X = view(({ kind, ...visual }: P) => …)`, `P extends B`: the rest is
/// B's fields as one record, though the view is declared after the call.
#[test]
fn a_rest_view_called_before_its_declaration_takes_its_base() {
    let bloom = module(
        "badge",
        "import { view } from '@oxy.so/bloom-language';\n\
         interface Visual { size?: string; tone?: string }\n\
         export interface BadgeProps extends Visual { kind?: string }\n\
         export function Badge(props: BadgeProps) {\n\
         \x20 if (!props.kind) return null;\n\
         \x20 return Marker(props);\n}\n\
         const Marker = view(function Marker({ kind, ...visual }: BadgeProps) {\n\
         \x20 return Text(kind ?? visual.size ?? '');\n});\n",
    );
    assert!(bloom.contains("visual: { size: props.size, tone: props.tone }"), "{bloom}");
}

/// An exported component function of one props value that hands it on whole
/// (`AccountBadge(props)`, `isMentionChannel(props)`): labelled, `@jsOptions` for its TS callers,
/// the props the record of its labels, so a Bloom caller's `Badge(kind: k)` checks.
#[test]
fn a_component_function_handing_its_props_on_is_labelled() {
    let bloom = crate_module_src(
        "badge",
        "import { view } from '@oxy.so/bloom-language';\n\
         declare function seen(p: object): boolean;\n\
         interface Visual { size?: string; tone?: string }\n\
         export interface BadgeProps extends Visual { kind?: string }\n\
         export function Badge(props: BadgeProps) {\n\
         \x20 if (!props.kind && !seen(props)) return null;\n\
         \x20 return Marker(props);\n}\n\
         const Marker = view(function Marker({ kind, ...visual }: BadgeProps) {\n\
         \x20 return Text(kind ?? visual.size ?? '');\n});\n",
    );
    assert!(bloom.contains("@jsOptions"), "{bloom}");
    assert!(bloom.contains("kind: String? = none"), "{bloom}");
}

/// A name the file binds itself, named like a JS global (`const { location } = form`), is the
/// file's own: never an import from `"js"`.
#[test]
fn a_bound_name_like_a_js_global_is_the_files_own() {
    let bloom = module(
        "place",
        "export function placeOf(form: { location: string }): string {\n\
         \x20 const { location } = form;\n\
         \x20 return location.trim();\n}\n",
    );
    assert!(!bloom.contains("from \"js\""), "{bloom}");
    assert!(bloom.contains("location.trimmed()"), "{bloom}");
}

/// `Object.entries(d).filter(…).sort(([, a], [, b]) => b - a)` and `pairs[0]?.[0]`: a Bloom
/// dictionary's `entries`, Swift's `sorted` on the pairs' fields, and `pairs.first?.0`.
#[test]
fn object_entries_are_a_dictionarys_pairs() {
    let bloom = crate_module_src(
        "formats",
        "export function leading(counts: Record<string, number>): string | undefined {\n\
         \x20 const pairs = Object.entries(counts)\n\
         \x20   .filter(([, count]) => count > 0)\n\
         \x20   .sort(([, a], [, b]) => b - a);\n\
         \x20 return pairs[0]?.[0];\n}\n",
    );
    assert!(bloom.contains("let pairs = counts.entries"), "{bloom}");
    assert!(bloom.contains(".sorted { lhs, rhs in rhs.1 < lhs.1 }"), "{bloom}");
    assert!(bloom.contains("pairs.first?.0"), "{bloom}");
    assert!(!bloom.contains("from \"js\""), "{bloom}");
}

/// `xs.filter(Boolean)` of strings drops the empty ones; `Number(s)` of a string is JS's reading
/// (a blank string 0, text that is no number `NaN`). (The first pass's text: `Float(s)` is the
/// app's standard library.)
#[test]
fn filter_boolean_and_number_of_strings_are_swift() {
    let bloom = crate_module_src(
        "parts",
        "export function parts(text: string): string[] {\n\
         \x20 return text.split('\\n').map((value) => value.trim()).filter(Boolean);\n}\n\
         export function amount(whole: string): number {\n\
         \x20 return Number(whole) * 100;\n}\n",
    );
    assert!(bloom.contains("Float(whole) ?? Double.nan"), "{bloom}");
}

/// `setTimeout(() => f(), ms)` whose id nothing keeps outlives the view as JS's timer does: a
/// started task that sleeps first. (The first pass's text: the stdlib's `Task` is the app's.)
#[test]
fn a_kept_free_timeout_is_a_task_that_sleeps() {
    let bloom = crate_module_src(
        "later",
        "export function later(back: () => void): void {\n\
         \x20 setTimeout(() => back(), 300);\n}\n",
    );
    assert!(bloom.contains(".run { _ in"), "{bloom}");
    assert!(bloom.contains("try await sleep(for: .milliseconds(300))"), "{bloom}");
    assert!(!bloom.contains("setTimeout"), "{bloom}");
}

/// `Embed(<><X … /></>)`, a fragment of one TS element: the element itself, a node.
#[test]
fn an_embedded_fragment_of_one_element_is_the_element() {
    let bloom = module(
        "trailing",
        "import { Embed, VStack, toElement } from '@oxy.so/bloom-language';\n\
         import { Badge } from '@oxy.so/bloom/badge';\n\
         export const Row = () => toElement(VStack(Embed(<>\n  <Badge label=\"x\" />\n</>)));\n",
    );
    assert!(bloom.contains("Badge(label: \"x\")"), "{bloom}");
    assert!(!bloom.contains("Embed("), "{bloom}");
}

/// `const [a, b] = await Promise.all([x(), y()])`: Swift's concurrent bindings, started at once and
/// awaited together (bloomc compiles them to `Promise.all`).
#[test]
fn a_promise_all_destructure_is_async_lets() {
    let bloom = crate_module_src(
        "both",
        "declare function rooms(kind: string): Promise<string[]>;\n\
         export async function load(): Promise<number> {\n\
         \x20 const [live, scheduled] = await Promise.all([rooms('live'), rooms('scheduled')]);\n\
         \x20 return live.length + scheduled.length;\n}\n",
    );
    assert!(bloom.contains("async let liveValue = rooms(\"live\")"), "{bloom}");
    assert!(bloom.contains("let (live, scheduled) = try await (liveValue, scheduledValue)"), "{bloom}");
    assert!(!bloom.contains("Promise"), "{bloom}");
}

/// React Native's `Platform.OS === 'web'` is the platform the module is compiled for: a module
/// constant Swift's `#if os(web)` sets, and no `react-native` import.
#[test]
fn platform_os_is_a_compile_time_condition() {
    let bloom = module(
        "plat",
        "import { Platform } from 'react-native';\n\
         const IS_WEB = Platform.OS === 'web';\n\
         export function label(): string {\n\
         \x20 if (IS_WEB) return 'web';\n\
         \x20 return Platform.OS !== 'android' ? 'ios' : 'android';\n}\n",
    );
    assert!(
        bloom.contains("#if os(web)\nprivate let isWeb = true\n#else\nprivate let isWeb = false\n#endif"),
        "{bloom}"
    );
    assert!(bloom.contains("#if os(Android)"), "{bloom}");
    assert!(bloom.contains("!isAndroid"), "{bloom}");
    assert!(!bloom.contains("react-native"), "{bloom}");
}

/// `new URL(s).pathname` is the stdlib's `URL(string:)`, `""` where JS's `new URL` throws.
#[test]
fn a_url_pathname_is_url_string_path() {
    let bloom = crate_module_src(
        "path",
        "export function pathOf(href: string): string {\n\
         \x20 return new URL(href).pathname;\n}\n",
    );
    assert!(bloom.contains("(URL(string: href)?.path ?? \"\")"), "{bloom}");
}

/// `xs.filter(Boolean)` of strings drops the empty ones, and the `"js"` import goes.
#[test]
fn filter_boolean_of_strings_drops_the_empty_ones() {
    let bloom = module(
        "lines",
        "export function lines(text: string): string[] {\n\
         \x20 return text.split('\\n').map((value) => value.trim()).filter(Boolean);\n}\n",
    );
    assert!(bloom.contains(".filter { !$0.isEmpty }"), "{bloom}");
    assert!(!bloom.contains("from \"js\""), "{bloom}");
}
