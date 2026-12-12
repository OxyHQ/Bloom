//! The arguments the native backends read as they are written (B0424): a node's options record, a list of buttons or countries.
//!
//! On the web such an argument may be any value of its type. Compose and SwiftUI build their own types from the literal's fields
//! (`AiChatShell(content, { sidebar: …, labels: … })` becomes the runtime's parameters one by one), so a value there is a construct
//! they cannot draw. That once surfaced only in an app's Android build. For a package that builds for Android or iOS, the checker
//! refuses it on every platform it checks, the web's too (`Options::native_targets`), so the push that would break the app is
//! stopped by `bloom check` wherever it runs. The table is the native backends' own requirement, one entry per place they read a
//! literal; `tests/literal_args.rs` holds each entry to the written form checking and the value form refused.

use crate::ast::{Call, Expr, ExprKind};

/// Where in a call the argument is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Place {
    /// The `n`th unlabelled argument of the node's constructor.
    Positional(usize),
    /// The constructor's argument of that label.
    Labeled(&'static str),
    /// The first argument of the node's modifier of that name.
    Modifier(&'static str),
}

/// What it must be written as.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Written {
    /// A record literal (`{ … }`).
    Record,
    /// A list literal (`[ … ]`).
    List,
    /// A list literal of record literals (`[{ … }, { … }]`).
    ListOfRecords,
}

/// Each node constructor and the place it reads as written, with what the argument is.
pub const LITERAL_ARGUMENTS: &[(&str, Place, Written, &str)] = &[
    ("AiChatShell", Place::Positional(1), Written::Record, "AiChatShell's options"),
    ("AmbientField", Place::Positional(0), Written::Record, "an ambient field's options"),
    ("AiChatUserMessage", Place::Positional(1), Written::Record, "a chat message's options"),
    ("AiChatAssistantMessage", Place::Positional(1), Written::Record, "a chat message's options"),
    ("ComposerBanner", Place::Positional(2), Written::Record, "a composer banner's options"),
    ("SuggestionList", Place::Positional(2), Written::Record, "a suggestion list's options"),
    ("ChatEmptyState", Place::Positional(0), Written::Record, "a chat empty state's options"),
    ("SubscriptionPlans", Place::Positional(1), Written::Record, "subscription plans' options"),
    ("AgentAvatar", Place::Positional(0), Written::Record, "an agent avatar's character"),
    ("AgentAvatarSelection", Place::Positional(0), Written::Record, "an agent avatar's character"),
    ("AgentAvatar", Place::Positional(1), Written::Record, "an agent avatar's options"),
    ("Sparkline", Place::Positional(1), Written::Record, "a sparkline's options"),
    ("SuggestionStack", Place::Positional(1), Written::Record, "a suggestion stack's options"),
    ("Dialog", Place::Modifier("buttons"), Written::ListOfRecords, "a dialog's buttons"),
    ("DatePicker", Place::Modifier("labels"), Written::Record, "a date picker's labels"),
    ("Video", Place::Modifier("labels"), Written::Record, "a video's labels"),
    ("PhoneInput", Place::Modifier("countries"), Written::ListOfRecords, "a phone input's countries"),
];

/// Whether `e` is written as `written` asks (in parentheses too).
pub fn is_written(e: &Expr, written: Written) -> bool {
    match (&e.kind, written) {
        (ExprKind::Paren(inner), _) => is_written(inner, written),
        (ExprKind::Record(_), Written::Record) => true,
        (ExprKind::List(_), Written::List) => true,
        (ExprKind::List(items), Written::ListOfRecords) => {
            items.iter().all(|i| is_written(i, Written::Record))
        }
        _ => false,
    }
}

/// The arguments of a constructor call `ctor` the table names, each with what it must be written as and what it is.
pub fn constructor_arguments<'c>(ctor: &str, call: &'c Call) -> Vec<(&'c Expr, Written, &'static str)> {
    let mut out = Vec::new();
    for (node, place, written, what) in LITERAL_ARGUMENTS {
        if *node != ctor {
            continue;
        }
        let arg = match place {
            Place::Positional(n) => call.args.iter().filter(|a| a.label.is_none()).nth(*n),
            Place::Labeled(label) => {
                call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == *label))
            }
            Place::Modifier(_) => None,
        };
        if let Some(arg) = arg {
            out.push((&arg.value, *written, *what));
        }
    }
    out
}

/// The argument of a modifier `modifier` of a node built by `ctor` the table names.
pub fn modifier_argument<'c>(
    ctor: &str,
    modifier: &str,
    call: &'c Call,
) -> Option<(&'c Expr, Written, &'static str)> {
    LITERAL_ARGUMENTS.iter().find_map(|(node, place, written, what)| match place {
        Place::Modifier(m) if *node == ctor && *m == modifier => {
            call.args.first().map(|a| (&a.value, *written, *what))
        }
        _ => None,
    })
}
