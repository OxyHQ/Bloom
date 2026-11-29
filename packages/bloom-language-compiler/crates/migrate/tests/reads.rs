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
/// bound by name where it is tested.
#[test]
fn a_json_member_kind_test_binds_the_member() {
    let bloom = module(
        "titles",
        "export function titles(items: Record<string, unknown>[]): string[] {\n\
         \x20 return items.map((l: Record<string, unknown>) =>\n\
         \x20   typeof l.title === 'string' && l.title ? l.title : 'Untitled',\n\
         \x20 );\n}\n",
    );
    assert!(bloom.contains("if let title = l[\"title\"]?.string"), "{bloom}");
    assert!(bloom.contains("!title.isEmpty ? title : \"Untitled\""), "{bloom}");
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
