//! An alias of an app's token table (`public let liveRoomTokens = liveTokens`) on Kotlin. A table is nested objects, which
//! Kotlin reaches through the object's name only: `val alias = table; alias.color.live` does not compile ("Function invocation
//! 'color()' expected"), so Mention's one live red could not be shared by its modules. The alias is an object of its own whose
//! scales are the table's, read as the table's are.

mod scratch;

#[test]
fn an_alias_of_a_token_table_is_an_object_of_its_scales() {
    let dir = scratch::fixture("token-alias");
    let program = match bloom_native::load(&dir) {
        Ok(program) => program,
        Err(problems) => {
            panic!("{}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n"))
        }
    };
    let files = match bloom_native::emit(&program, bloom_native::Target::KotlinCompose) {
        Ok(files) => files,
        Err(problems) => {
            panic!("{}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n"))
        }
    };
    let kt: String = files.iter().map(|f| format!("// {}\n{}", f.path.display(), f.text)).collect();
    assert!(
        kt.contains(
            "object aliasTokens {\n  val color = baseTokens.color\n  val space = baseTokens.space\n}"
        ),
        "{kt}"
    );
    assert!(!kt.contains("val aliasTokens = baseTokens"), "{kt}");
    assert!(kt.contains("aliasTokens.color.live"), "{kt}");
}
