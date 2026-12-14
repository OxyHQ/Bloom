//! The checked program, for the native backends (ADR 0003).
//!
//! The TypeScript emitter reads two things: the tree the checker checked (with 2.0's type
//! members lowered, `extensions`) and the checker's side tables keyed by [`ExprId`]
//! (`CheckResult`: each expression's [`Ty`], what each call, field, name, `await` and `try`
//! resolved to, the definitions, the locals). That pair is Bloom's checked IR. This module
//! hands the same pair to another backend, read-only, without emitting TypeScript, so the
//! Kotlin and Swift backends consume exactly what the TypeScript one does.
//!
//! Additive: nothing here changes what the checker computes or what `compile` emits.
//!
//! The parser's expression ids survive the lowering (it adds its own nodes past
//! `u32::MAX / 2`), so a backend may walk the tree as the parser wrote it (`parse`, the 2.0
//! surface) and look each parser-made expression up in `result`.

pub use crate::ast::ExprId;
pub use crate::check::{
    AssignRes, AwaitRes, Bound, CallRes, CheckResult, ClosureInfo, Conformance, DictBridge, FieldRes, Local,
    LocalId, LocalKind, NameRes, Ordering, Recv, TryRes, ViewInfo, WitnessArg, Witnessed, is_hook_name,
};
/// Copy-on-write ([`crate::cow`]): which `var`s own their array or dictionary and which reads copy
/// it. The Kotlin backend holds an owned `var` as a `MutableList`/`MutableMap`, as the TypeScript
/// one holds a JS array, so it reads the same analysis.
pub use crate::cow::{Cow, analyze as copy_on_write};
pub use crate::extensions::{OVERLOAD, demangle, mangle, operator_name, overload_name};
pub use crate::types::{
    ClassDef, Def, DefId, DefKind, Display, FieldDef, FieldDefault, FnTy, Origin, ParamTy, RawValue,
    RequirementDef, StrSet, Ty, VariantDef,
};
/// The spec's nodes, modifiers and token sets as the checker reads them: a backend's conformance tests walk every modifier.
pub use crate::ui::{
    ParamKind, RENAMED_TOKEN_TYPES, modifier_params, param_kind, signature, swift_names, swift_token,
    token_set_by_type, token_type_name,
};
/// Whether a type's conformances name `Validatable` (`validate.rs`).
pub use crate::validate::conforms as conforms_validatable;
use crate::{Ast, Diagnostic, Options};

/// A `.bloom` file, checked: the tree as the checker saw it, and what it found.
pub struct Checked {
    /// The tree the checker checked: the parser's, with 2.0 type members lowered.
    pub lowered: Ast,
    /// The checker's side tables, keyed by the tree's expression ids.
    pub result: CheckResult,
    /// Errors (syntax, resolution, type): a backend emits nothing when there is one.
    pub diagnostics: Vec<Diagnostic>,
    pub warnings: Vec<Diagnostic>,
}

/// Parses and checks `source` as [`crate::compile`] does (the same front end,
/// `crate::check_source`), and returns the checked program instead of emitting it.
pub fn checked(source: &str, filename: &str, options: &Options) -> Checked {
    let crate::Front { file, checked, mut errors, mut warnings, .. } =
        crate::check_source(source, filename, options, true);
    crate::render_all(&mut errors, &mut warnings, source, filename);
    Checked { lowered: file, result: checked, diagnostics: errors, warnings }
}

/// Lowers `file`'s deprecated modifiers onto their replacements (`.replacesBottomBar(…)`: `deprecated_chains.rs`) exactly as the
/// checker's tree is lowered, first, so a backend emitting from the parser's tree finds the checked nodes (the same ids) and never
/// the old form.
pub fn lower_deprecated(file: &mut Ast) {
    crate::deprecated_chains::lower(file);
}

/// Lowers `file`'s property wrappers (`@Clamped(hi: 10) var level = 5`: the storage `_level`
/// and the computed `level` through its `wrappedValue`; a wrapped local's `_level`) exactly as the
/// checker lowered them, so a backend emitting from the parser's tree finds the checked nodes. A
/// wrapper on a nested type's member, or on a local inside a member, is lowered by the checker only.
pub fn lower_wrappers(file: &mut Ast) {
    crate::extensions::lower_wrappers(file);
}

/// A `.bloom` file as a native backend (Kotlin, Swift, the Bloom IR) reads it, in two trees whose
/// expressions share their ids. The lowerings are the language's only (members, wrappers,
/// lazy properties, nested types, overloads, `useMemo`/`useCallback`, protocol compositions):
/// a view's nodes stay as written (`List`, `ForEach`); what TS draws them with is the TS
/// emit's choice, in its call resolutions, never a rewrite of the tree.
pub struct NativeTree {
    /// The type members in their bodies (struct, class, enum and protocol members as written),
    /// with the language's lowerings that keep them there: nested types hoisted, property
    /// wrappers and lazy properties lowered. A backend emits a type with its members from it.
    pub file: Ast,
    /// The checker's tree, as [`checked`]'s: the members lowered to functions (setters,
    /// subscripts, mutating methods, derived `Codable`). The Bloom IR reads it.
    pub lowered: Ast,
    /// The checker's side tables, keyed by the expression ids both trees share.
    pub result: CheckResult,
    pub diagnostics: Vec<Diagnostic>,
    pub warnings: Vec<Diagnostic>,
}

/// `source` checked for a native backend ([`NativeTree`]). Give `options.platform`: its
/// `#if os(…)` branches are the platform's.
pub fn native_tree(source: &str, filename: &str, options: &Options) -> NativeTree {
    let crate::Front { file: lowered, checked, mut errors, mut warnings, .. } =
        crate::check_source(source, filename, options, true);
    crate::render_all(&mut errors, &mut warnings, source, filename);
    let file = {
        let _conditions = crate::conditions::enter(crate::build_conditions(options));
        crate::lowered_in_place(source)
    };
    NativeTree { file, lowered, result: checked, diagnostics: errors, warnings }
}

/// `ty` as Bloom writes it (`[Post]`, `LoadState`, `Int?`).
pub fn display(ty: &Ty, result: &CheckResult) -> String {
    Display { ty, defs: &result.defs }.to_string()
}
