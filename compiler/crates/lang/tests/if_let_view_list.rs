//! `if let a = x, let b = y` of two `View?`: each is read once into a temp, and every temp is declared where the arm can read it. The
//! second one was declared inside the function its clause is evaluated in, so the arm's `$t1` was out of scope: Allo's
//! `alloChannelsToolbar` threw `$t1 is not defined` on mention.org.

use bloom_lang::{Options, Platform, compile};

const SOURCE: &str = r#"import Bloom

func channelsToolbar(_ title: String, leading: View?, trailing: View?) -> View {
  if let lead = leading, let end = trailing {
    return TopToolbar(title).toolbarLeading(lead).toolbar(end)
  }
  if let end = trailing {
    return TopToolbar(title).toolbar(end)
  }
  return TopToolbar(title)
}
"#;

#[test]
fn a_later_view_binding_of_a_condition_list_is_declared_beside_the_chain() {
    let out =
        compile(SOURCE, "Probe.bloom", &Options { platform: Some(Platform::Web), ..Options::default() });
    assert!(
        out.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
        "{}",
        out.diagnostics.iter().map(|d| d.rendered.clone()).collect::<String>()
    );
    let code = out.code;
    let body = &code[code.find("function channelsToolbar").expect("the function")..];
    let chain = body.find("if ((").expect("the condition list");
    // Both temps are the function's own, declared before the chain; none inside a clause's function.
    for temp in ["$t0", "$t1"] {
        let decl = body.find(&format!("let {temp}")).unwrap_or_else(|| panic!("{temp} declared\n{body}"));
        assert!(decl < chain, "{temp} is declared before the chain\n{body}");
    }
    assert!(
        !body[..body.find("return").unwrap()].contains("=> {"),
        "no clause in a function of its own\n{body}"
    );
    // The arm reads the temps the chain set.
    assert!(body.contains("$t0") && body.contains(", $t1)"), "{body}");
}
