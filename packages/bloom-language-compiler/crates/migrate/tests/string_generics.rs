//! `<Code extends string>` (a TS component generic over a string union): no type parameter in
//! Bloom, `Code` read as `String`, which a string literal union already is.

use bloom_migrate::{Status, migrate};

#[test]
fn a_string_bounded_type_parameter_is_string() {
    let ts = "import { Text, toElement } from '@oxy.so/bloom-language';\n\n\
              interface PickerProps<Code extends string> {\n  value: Code;\n  options: Code[];\n}\n\n\
              export function Picker<Code extends string>({ value, options }: PickerProps<Code>) {\n  \
              return toElement(Text(options.includes(value) ? value : ''));\n}\n";
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, "components/Picker.tsx", &options);
    let bloom = m.bloom.clone().unwrap_or_default();
    assert!(!bloom.contains("<Code>"), "{bloom}");
    assert!(!bloom.contains("Code"), "{bloom}");
    assert!(bloom.contains("value: String"), "{bloom}\n{:?}", m.reasons);
    assert_ne!(m.status, Status::Refused, "{bloom}\n{:?}", m.reasons);
}
