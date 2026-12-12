//! Nodes, modifiers and tokens, read from the embedded language's generated
//! spec tables (`bloom_language_compiler::spec`), never a copy of them.

use rustc_hash::FxHashMap as HashMap;

use std::rc::Rc;

use bloom_language_compiler::spec::{
    CORNER_STEPS, ELEMENT_FIELDS, MODIFIERS, NODES, NONE_MODIFIERS, NUMBER_PARAMS, NodeSpec, OBJECT_FIELDS,
    OBJECTS, POINT_PARAMS, SIGNATURES, SPACE_STEPS, STEP_MODIFIERS, TOKEN_SETS,
};
use bloom_language_compiler::{Doc, Tour};

use crate::diagnostic::closest;
use crate::types::StrSet;

pub fn node_by_constructor(name: &str) -> Option<&'static NodeSpec> {
    NODES.iter().find(|node| node.constructors.contains(&name))
}

/// A constructor's positional parameters (`spec::SIGNATURES`); any number of children when unknown.
pub fn signature(constructor: &str) -> &'static [&'static str] {
    SIGNATURES.iter().find(|(name, _)| *name == constructor).map_or(&["...children"], |(_, params)| params)
}

/// Whether TS takes the modifier's value as `undefined` (`spec::NONE_MODIFIERS`): a `.bloom`
/// token argument may be `none` there, which leaves the modifier unapplied.
pub fn takes_none(modifier: &str) -> bool {
    NONE_MODIFIERS.contains(&modifier)
}

/// The fields of a modifier's object that TS types as a React element (`spec::ELEMENT_FIELDS`):
/// a Bloom view given there crosses as `toElement(view)`.
pub fn element_fields(modifier: &str) -> &'static [&'static str] {
    ELEMENT_FIELDS.iter().find(|(name, _)| *name == modifier).map_or(&[], |(_, fields)| fields)
}

pub fn node(kind: &str) -> Option<&'static NodeSpec> {
    NODES.iter().find(|node| node.kind == kind)
}

pub fn constructors() -> impl Iterator<Item = &'static str> {
    NODES.iter().flat_map(|node| node.constructors.iter().copied())
}

pub fn token_set(name: &str) -> Option<&'static [&'static str]> {
    TOKEN_SETS.iter().find(|(set, _)| *set == name).map(|(_, tokens)| *tokens)
}

/// The token sets whose Bloom type is not the set's name capitalised, because the standard library takes that name: the
/// `duration` scale (`.fast`, `"250"`) is `DurationToken`, as `Duration` is the library's time span (`.milliseconds(500)`).
pub const RENAMED_TOKEN_TYPES: &[(&str, &str)] = &[("duration", "DurationToken")];

/// A token set's name as a Bloom type (`space` is `Space`, `duration` is `DurationToken`).
pub fn token_type_name(set: &str) -> String {
    if let Some((_, name)) = RENAMED_TOKEN_TYPES.iter().find(|(s, _)| *s == set) {
        return name.to_string();
    }
    let mut chars = set.chars();
    chars.next().map(|f| f.to_uppercase().collect::<String>() + chars.as_str()).unwrap_or_default()
}

/// `Space` → the `space` set: a token set named as a Bloom type.
pub fn token_set_by_type(name: &str) -> Option<Rc<StrSet>> {
    if let Some((set, _)) = RENAMED_TOKEN_TYPES.iter().find(|(_, n)| *n == name) {
        return Some(str_set(set));
    }
    let mut chars = name.chars();
    let first = chars.next()?;
    if !first.is_ascii_uppercase() {
        return None;
    }
    let set = first.to_ascii_lowercase().to_string() + chars.as_str();
    if RENAMED_TOKEN_TYPES.iter().any(|(s, _)| *s == set) {
        return None;
    }
    token_set(&set).map(|_| str_set(&set))
}

thread_local! {
    /// Never dropped: see [`crate::ts::ThreadCache`].
    static SETS: crate::ts::ThreadCache<HashMap<String, Rc<StrSet>>> = crate::ts::thread_cache(HashMap::default());
}

/// The token set `name` as a type, one shared value per set.
/// The token sets whose TS parameter also takes a boolean: `HitTesting` is
/// `boolean | …`, `.when(condition: Condition | boolean)`, and an
/// accessibility state's `checked` is `boolean | 'mixed'`.
pub const BOOL_SETS: &[&str] = &["hitTesting", "condition", "accessibilityChecked"];

pub fn takes_bool(set: &str) -> bool {
    BOOL_SETS.contains(&set)
}

/// The token sets whose parameter also takes a whole number written out (`spec.numbers`):
/// `.supportingLines(2)` as `.supportingLines(.adaptive)`.
pub fn takes_number(set: &str) -> bool {
    NUMBER_PARAMS.contains(&set)
}

/// The scale a modifier takes a step of and nothing in between (`spec.steps`): `padding` and a stack's
/// spacing a step of `space`, `corner` one of `corner`.
pub fn step_scale(modifier: &str) -> Option<&'static str> {
    STEP_MODIFIERS.iter().find(|(name, _)| *name == modifier).map(|(_, scale)| *scale)
}

/// The step of `scale` nearest `points` and its points; halfway between two, the larger.
pub fn nearest_step(scale: &str, points: f64) -> (&'static str, f64) {
    let steps = if scale == "corner" { CORNER_STEPS } else { SPACE_STEPS };
    let mut best = steps[0];
    for &(name, value) in steps {
        if (value - points).abs() <= (best.1 - points).abs() {
            best = (name, value);
        }
    }
    best
}

pub fn str_set(name: &str) -> Rc<StrSet> {
    SETS.with(|sets| {
        sets.borrow_mut()
            .entry(name.to_string())
            .or_insert_with(|| {
                Rc::new(StrSet {
                    name: name.to_string(),
                    values: token_set(name).unwrap_or(&[]).iter().map(|t| t.to_string()).collect(),
                    token: true,
                })
            })
            .clone()
    })
}

/// A node's densities as a set of its own.
pub fn density_set(spec: &NodeSpec) -> Rc<StrSet> {
    Rc::new(StrSet {
        name: format!("{}Density", spec.kind),
        values: spec.densities.iter().map(|d| d.to_string()).collect(),
        token: true,
    })
}

/// The parameters of `modifier` on `spec`: the node's own when it takes them
/// narrower, else the modifier's. `None` when the node does not take it.
pub fn modifier_params(spec: &NodeSpec, modifier: &str) -> Option<&'static [&'static str]> {
    if !spec.modifiers.contains(&modifier) {
        return None;
    }
    Some(
        spec.params
            .iter()
            .chain(MODIFIERS)
            .find(|(name, _)| *name == modifier)
            .map_or(&[][..], |(_, params)| params),
    )
}

/// What a modifier parameter takes, for checking a `.bloom` argument.
#[derive(Debug, Clone)]
pub enum ParamKind {
    Token(Rc<StrSet>),
    /// Points as a computed number, or a token (`frame`, `padding`, …).
    TokenOrPoints(Rc<StrSet>),
    /// An object (`.frame(width: "full")`): its name, its keys and the set each value is in.
    Object {
        name: &'static str,
        keys: &'static [&'static str],
        set: Option<Rc<StrSet>>,
        points: bool,
    },
    /// `[dialogButton]`: a list of a typed object.
    ObjectList(&'static str),
    Bool,
    View,
    Children,
    /// Anything: TypeScript checks it on the emitted code.
    Any,
}

pub fn param_kind(spec: &NodeSpec, param: &str) -> ParamKind {
    let own = |set: Option<&str>| set.map_or(ParamKind::Any, |set| ParamKind::Token(str_set(set)));
    match param {
        "children" => ParamKind::Children,
        "boolean" => ParamKind::Bool,
        "view" => ParamKind::View,
        "size" => own(spec.size),
        "tint" => own(spec.tint),
        "style" => own(spec.style),
        "shape" => own(spec.shape),
        "blend" => ParamKind::Token(str_set(spec.blend.unwrap_or("blend"))),
        "density" => ParamKind::Token(density_set(spec)),
        param => {
            if let Some((name, keys, set, _)) = OBJECTS.iter().find(|(name, _, _, _)| *name == param) {
                let set = token_set(set).map(|_| str_set(set));
                return ParamKind::Object { name, keys, set, points: POINT_PARAMS.contains(&param) };
            }
            if let Some(listed) = param.strip_prefix('[').and_then(|p| p.strip_suffix(']'))
                && let Some((name, _)) = OBJECT_FIELDS.iter().find(|(name, _)| *name == listed)
            {
                return ParamKind::ObjectList(name);
            }
            match token_set(param) {
                Some(_) if POINT_PARAMS.contains(&param) => ParamKind::TokenOrPoints(str_set(param)),
                Some(_) => ParamKind::Token(str_set(param)),
                None => ParamKind::Any,
            }
        }
    }
}

/// The type of each field of an object parameter, `?` when it may be left out: a typed object's
/// own (`dialogButton`), or, for an object whose values are free (`accessibilityValue`), each key
/// an optional `value`. `None` for an object whose values are tokens (`frame`), checked per key.
pub fn object_fields(name: &str) -> Option<Vec<(&'static str, &'static str)>> {
    if let Some((_, fields)) = OBJECT_FIELDS.iter().find(|(n, _)| *n == name) {
        return Some(fields.to_vec());
    }
    let (_, keys, set, _) = OBJECTS.iter().find(|(n, _, _, _)| *n == name)?;
    (*set == "value").then(|| keys.iter().map(|key| (*key, "value?")).collect())
}

/// Each argument index with its parameter: optional parameters take the
/// arguments beyond the required ones, in order (as the embedded checker pairs them).
pub fn paired(params: &[&'static str], count: usize) -> Vec<(usize, &'static str)> {
    let required = params.iter().filter(|p| !p.ends_with('?')).count();
    let mut optional = count.saturating_sub(required);
    let mut pairs = Vec::new();
    let mut index = 0;
    for param in params {
        let param = match param.strip_suffix('?') {
            Some(param) if optional > 0 => {
                optional -= 1;
                param
            }
            Some(_) => continue,
            None => param,
        };
        if index >= count {
            break;
        }
        // `children` takes every argument from here on (`.toolbar(a, b)`), each a child.
        if param == "children" {
            pairs.extend((index..count).map(|at| (at, param)));
            return pairs;
        }
        pairs.push((index, param));
        index += 1;
    }
    pairs
}

/// The arity `params` take: (required, total); `None` total when children take any number
/// (none included: `.modifier(m)` is `m(view)`, with no further arguments).
pub fn arity(params: &[&str]) -> (usize, Option<usize>) {
    let required = params.iter().filter(|p| !p.ends_with('?') && **p != "children").count();
    let total = (!params.contains(&"children")).then_some(params.len());
    (required, total)
}

/// Whether `token` is in `set`; a colour role may carry an opacity (`primary/10`), and a length may be
/// any percentage of the parent (`"48%"`).
pub fn token_ok(set: &StrSet, token: &str) -> bool {
    let known = match set.token.then(|| spec_set(&set.name)).flatten() {
        Some(tokens) => tokens.contains(token),
        None => set.values.iter().any(|t| t == token),
    };
    if known {
        return true;
    }
    if set.token && set.name == "length" && bloom_language_compiler::length_percent(token) {
        return true;
    }
    if set.token
        && (set.name == "color" || set.name == "ring")
        && let Some((role, opacity)) = token.split_once('/')
    {
        return token_set("color").is_some_and(|roles| roles.contains(&role))
            && token_set("opacity").is_some_and(|opacities| opacities.contains(&opacity));
    }
    false
}

/// A spec token set, hashed: a colour set is long, and every token argument is looked up.
fn spec_set(name: &str) -> Option<&'static rustc_hash::FxHashSet<&'static str>> {
    static SETS: std::sync::OnceLock<HashMap<&'static str, rustc_hash::FxHashSet<&'static str>>> =
        std::sync::OnceLock::new();
    SETS.get_or_init(|| {
        TOKEN_SETS.iter().map(|(name, tokens)| (*name, tokens.iter().copied().collect())).collect()
    })
    .get(name)
}

/// The closest valid token, for `did you mean`.
pub fn closest_token<'s>(set: &'s StrSet, token: &str) -> Option<&'s str> {
    closest(token, set.values.iter().map(String::as_str))
}

/// The docs page of a token set, else of the tokens tour.
pub fn token_docs(set: &StrSet) -> String {
    Doc::tokens(&set.name).unwrap_or(Doc::Tour(Tour::Tokens)).url()
}

pub fn modifier_docs(modifier: &str) -> String {
    Doc::modifier(modifier).url()
}

pub fn node_docs(kind: &'static str) -> String {
    Doc::Node(kind).url()
}

/// The constructors of the nodes that take `modifier`, for a help line.
pub fn takers(modifier: &str) -> Vec<&'static str> {
    NODES
        .iter()
        .filter(|node| node.modifiers.contains(&modifier))
        .flat_map(|node| node.constructors.iter().copied())
        .collect()
}

/// A token by its Swift name in `set` (`.xxl` → `"2xl"`), from the generated table.
pub fn swift_token(set: &str, swift: &str) -> Option<&'static str> {
    match crate::swift_tokens::SWIFT_TOKENS.iter().find(|(name, _)| *name == set) {
        Some((_, pairs)) => pairs.iter().find(|(name, _)| *name == swift).map(|(_, token)| *token),
        None => node_densities(set).iter().find(|density| **density == swift).copied(),
    }
}

/// The Swift names of `set`'s tokens, for `did you mean`.
pub fn swift_names(set: &str) -> impl Iterator<Item = &'static str> {
    let generated = crate::swift_tokens::SWIFT_TOKENS.iter().find(|(name, _)| *name == set);
    let densities = if generated.is_some() { &[][..] } else { node_densities(set) };
    generated
        .into_iter()
        .flat_map(|(_, pairs)| pairs.iter().map(|(name, _)| *name))
        .chain(densities.iter().copied())
}

/// A node's own densities when `set` is one ([`density_set`]'s `listItemDensity`): no spec token
/// set, so the generated Swift names miss them, and each one is its own Swift name (`.compact`).
fn node_densities(set: &str) -> &'static [&'static str] {
    set.strip_suffix("Density")
        .and_then(|kind| NODES.iter().find(|node| node.kind == kind))
        .map_or(&[], |node| node.densities)
}
