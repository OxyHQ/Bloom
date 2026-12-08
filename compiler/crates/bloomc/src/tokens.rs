//! What a token is on the web, for an editor: a scale token's value (`.md` of `space` is 12 px)
//! and a colour role's colour in the light and the dark scheme (`.primary`), read from the DOM
//! runtime the compiler embeds (`tokens.generated.ts`, `structure.generated.ts`: the runtime's
//! scales and its fallback palette, generated from the language's spec).

use std::collections::BTreeMap;
use std::sync::OnceLock;

use crate::json::{self, Value};

/// A colour: red, green, blue in 0..=255 and alpha in 0..=1.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rgba(pub f64, pub f64, pub f64, pub f64);

impl Rgba {
    pub fn hex(self) -> String {
        let Rgba(r, g, b, a) = self;
        let byte = |v: f64| v.round().clamp(0.0, 255.0) as u8;
        if a >= 1.0 {
            format!("#{:02x}{:02x}{:02x}", byte(r), byte(g), byte(b))
        } else {
            format!("#{:02x}{:02x}{:02x}{:02x}", byte(r), byte(g), byte(b), byte(a * 255.0))
        }
    }
}

struct Tables {
    /// Each scale by name (`space`, `corner`, `fontSize`…): token → value.
    scales: BTreeMap<String, BTreeMap<String, String>>,
    /// Each colour role (`primary`, `muted`) → its CSS variable (`primary`, `muted-foreground`).
    roles: BTreeMap<String, String>,
    /// Each CSS variable of the fallback palette → (light, dark).
    palette: BTreeMap<String, (Rgba, Rgba)>,
}

fn source(name: &str) -> &'static str {
    bloom_lang::dom_runtime::SOURCES.iter().find(|(file, _)| *file == name).map_or("", |(_, text)| text)
}

fn tables() -> &'static Tables {
    static TABLES: OnceLock<Tables> = OnceLock::new();
    TABLES.get_or_init(|| {
        let tokens = source("tokens.generated.ts");
        let mut scales = BTreeMap::new();
        let mut roles = BTreeMap::new();
        for line in tokens.lines() {
            let Some(rest) = line.strip_prefix("export const ") else { continue };
            let Some((name, _)) = rest.split_once(':') else { continue };
            let Some(object) = rest.split_once(" = ").map(|(_, o)| o.trim_end_matches(';')) else { continue };
            let Ok(Value::Object(entries)) = json::parse(object) else { continue };
            let entries: BTreeMap<String, String> = entries
                .into_iter()
                .filter_map(|(k, v)| match v {
                    Value::String(s) => Some((k, s)),
                    Value::Number(n) => Some((k, format_number(n))),
                    _ => None,
                })
                .collect();
            if name == "colors" {
                for (role, value) in entries {
                    if let Some(var) = value.strip_prefix("var(--").and_then(|v| v.strip_suffix(')')) {
                        roles.insert(role, var.to_string());
                    }
                }
            } else {
                scales.insert(name.to_string(), entries);
            }
        }
        let structure = source("structure.generated.ts");
        let css = structure
            .lines()
            .find_map(|line| line.strip_prefix("export const FALLBACK_TOKENS = "))
            .and_then(|literal| json::parse(literal.trim_end_matches(';')).ok())
            .and_then(|value| value.as_str().map(str::to_string))
            .unwrap_or_default();
        let mut palette = BTreeMap::new();
        for declaration in css.split([';', '{', '}']) {
            let Some((var, value)) = declaration.trim().strip_prefix("--").and_then(|d| d.split_once(':'))
            else {
                continue;
            };
            if palette.contains_key(var) {
                continue;
            }
            if let Some(colours) = light_dark(value) {
                palette.insert(var.to_string(), colours);
            }
        }
        Tables { scales, roles, palette }
    })
}

fn format_number(n: f64) -> String {
    if n.fract() == 0.0 { format!("{}", n as i64) } else { format!("{n}") }
}

/// `light-dark(rgb(1 2 3),rgb(4 5 6))`, or one colour for both.
fn light_dark(value: &str) -> Option<(Rgba, Rgba)> {
    let value = value.trim();
    if let Some(inner) = value.strip_prefix("light-dark(").and_then(|v| v.strip_suffix(')')) {
        let split = inner.find("),").map(|i| i + 1)?;
        return Some((rgb(&inner[..split])?, rgb(&inner[split + 1..])?));
    }
    let colour = rgb(value)?;
    Some((colour, colour))
}

/// `rgb(1 2 3)`, `rgba(1, 2, 3, 0.5)`, `#a0b1c2`.
fn rgb(value: &str) -> Option<Rgba> {
    let value = value.trim();
    if let Some(hex) = value.strip_prefix('#') {
        let channel = |i: usize| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok().map(f64::from);
        return match hex.len() {
            6 => Some(Rgba(channel(0)?, channel(2)?, channel(4)?, 1.0)),
            8 => Some(Rgba(channel(0)?, channel(2)?, channel(4)?, channel(6)? / 255.0)),
            _ => None,
        };
    }
    let inner = value.strip_prefix("rgba(").or_else(|| value.strip_prefix("rgb("))?.strip_suffix(')')?;
    let parts: Vec<f64> = inner
        .split([' ', ',', '/'])
        .filter(|p| !p.is_empty())
        .map(|p| p.parse().ok())
        .collect::<Option<_>>()?;
    match parts[..] {
        [r, g, b] => Some(Rgba(r, g, b, 1.0)),
        [r, g, b, a] => Some(Rgba(r, g, b, a)),
        _ => None,
    }
}

/// The colour of role `role` (`primary`, `muted`, `white`) in the light and the dark scheme of the
/// runtime's fallback palette (an app's own preset paints its own).
pub fn colour(role: &str) -> Option<(Rgba, Rgba)> {
    let t = tables();
    match t.roles.get(role) {
        Some(var) => t.palette.get(var).copied(),
        None => light_dark(&t.scales.get("colors").and_then(|c| c.get(role).cloned()).unwrap_or_default())
            .or_else(|| match role {
                "white" => Some((Rgba(255.0, 255.0, 255.0, 1.0), Rgba(255.0, 255.0, 255.0, 1.0))),
                "black" => Some((Rgba(0.0, 0.0, 0.0, 1.0), Rgba(0.0, 0.0, 0.0, 1.0))),
                "transparent" => Some((Rgba(0.0, 0.0, 0.0, 0.0), Rgba(0.0, 0.0, 0.0, 0.0))),
                _ => None,
            }),
    }
}

/// Whether token set `set` holds colour roles.
pub fn is_colour_set(set: &str) -> bool {
    matches!(set, "color" | "colorRole" | "borderColor" | "ringColor" | "scrimColor")
}

/// A scale token's value (`md` of `space` → `12`), the scale found from the token set: the space
/// sets (`space`, `padding`, `margin`, `edgeDistance`) read `space` (a `-md` is `-12`), `corner`
/// `corner`, `font` `fontSize`, and a set named as a scale reads it.
pub fn value(set: &str, token: &str) -> Option<String> {
    let scale = match set {
        "space" | "padding" | "margin" | "edgeDistance" => "space",
        "font" => "fontSize",
        other => other,
    };
    let entries = tables().scales.get(scale)?;
    if let Some(found) = entries.get(token) {
        return Some(found.clone());
    }
    let positive = token.strip_prefix('-')?;
    entries.get(positive).map(|v| format!("-{v}"))
}

/// The unit a scale's numbers are in, as an editor shows them.
pub fn unit(set: &str) -> &'static str {
    match set {
        "space" | "padding" | "margin" | "edgeDistance" | "corner" | "font" | "iconSize" | "avatarSize"
        | "borderWidth" => " px",
        "duration" => " ms",
        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scales_and_colours_come_from_the_runtime() {
        assert_eq!(value("space", "md").as_deref(), Some("12"));
        assert_eq!(value("padding", "-md").as_deref(), Some("-12"));
        assert_eq!(value("corner", "full").as_deref(), Some("9999"));
        assert_eq!(value("font", "headline"), None);
        let (light, dark) = colour("primary").expect("primary");
        assert!(light != dark, "{light:?} {dark:?}");
        assert_eq!(colour("white").unwrap().0.hex(), "#ffffff");
        assert_eq!(rgb("rgba(213, 86, 255, 0.13)"), Some(Rgba(213.0, 86.0, 255.0, 0.13)));
        assert_eq!(
            light_dark("light-dark(rgb(1 2 3),rgb(4 5 6))"),
            Some((Rgba(1.0, 2.0, 3.0, 1.0), Rgba(4.0, 5.0, 6.0, 1.0)))
        );
    }
}
