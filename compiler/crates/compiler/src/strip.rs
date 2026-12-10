//! TypeScript to JavaScript by erasing its types (TS 5.8's `erasableSyntaxOnly`): what
//! `bloomc build --lib` writes beside each module's `.d.ts`, so Node and tsc consume a Bloom
//! library as any npm package. Erasure only: annotations, type-only imports and exports,
//! interfaces, type aliases, `declare`s, overload signatures and `as`/`satisfies`/`!`/`<T>`
//! wrappers go; nothing is rewritten but a parameter property (`constructor(readonly x)`), which
//! becomes `this.x = x;`. A construct with no erasure (an `enum`, a `namespace`
//! with values) is an error, which Bloom's emit never writes.

use oxc_allocator::{Allocator, TakeIn, Vec as ArenaVec};
use oxc_ast::ast::*;
use oxc_ast_visit::{VisitMut, walk_mut};
use oxc_codegen::{Codegen, CodegenOptions};
use oxc_parser::Parser;
use oxc_span::SourceType;
use oxc_syntax::scope::ScopeFlags;

/// `source` (TypeScript, named `filename`) as JavaScript, or why it cannot be erased.
pub fn strip_types(source: &str, filename: &str) -> Result<String, String> {
    strip_types_mapping(source, filename, &mut |_| None)
}

/// [`strip_types`], each module specifier (`import … from "x"`, `export … from "x"`,
/// `import("x")`) replaced by what `map` gives for it (`None` keeps it).
pub fn strip_types_mapping(
    source: &str,
    filename: &str,
    map: &mut dyn FnMut(&str) -> Option<String>,
) -> Result<String, String> {
    print(source, filename, SourceType::ts(), true, map)
}

/// [`strip_types_mapping`] with where each piece of the JavaScript came from: `[js line, js column,
/// ts line, ts column]` (0-based, UTF-16 columns, as source maps count), in the JavaScript's order.
/// `bloom dev web` reads a thrown error's stack back to the source with it.
pub fn strip_types_positions(
    source: &str,
    filename: &str,
    map: &mut dyn FnMut(&str) -> Option<String>,
) -> Result<(String, Vec<[u32; 4]>), String> {
    let mut positions = Vec::new();
    let code = print_with(source, filename, SourceType::ts(), true, map, Some(&mut positions))?;
    Ok((code, positions))
}

/// TypeScript with its module specifiers mapped, its types kept (`bloomc build --lib --emit ts`).
pub fn rewrite_typescript(
    source: &str,
    filename: &str,
    map: &mut dyn FnMut(&str) -> Option<String>,
) -> Result<String, String> {
    print(source, filename, SourceType::ts(), false, map)
}

/// A declaration file (`.d.ts`) with its module specifiers mapped, its types kept.
pub fn rewrite_declarations(
    source: &str,
    filename: &str,
    map: &mut dyn FnMut(&str) -> Option<String>,
) -> Result<String, String> {
    print(source, filename, SourceType::d_ts(), false, map)
}

fn print(
    source: &str,
    filename: &str,
    source_type: SourceType,
    erase: bool,
    map: &mut dyn FnMut(&str) -> Option<String>,
) -> Result<String, String> {
    print_with(source, filename, source_type, erase, map, None)
}

fn print_with(
    source: &str,
    filename: &str,
    source_type: SourceType,
    erase: bool,
    map: &mut dyn FnMut(&str) -> Option<String>,
    positions: Option<&mut Vec<[u32; 4]>>,
) -> Result<String, String> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if let Some(error) = parsed.diagnostics.errors().next() {
        return Err(format!("{filename}: {error}"));
    }
    let mut program = parsed.program;
    if erase {
        let mut eraser = Eraser { allocator: &allocator, errors: Vec::new() };
        eraser.visit_program(&mut program);
        if let Some(error) = eraser.errors.first() {
            return Err(format!("{filename}: {error}"));
        }
    }
    let mut specifiers = Specifiers { allocator: &allocator, map };
    specifiers.visit_program(&mut program);
    let Some(positions) = positions else {
        return Ok(Codegen::new().with_options(CodegenOptions::default()).build(&program).code);
    };
    let options = CodegenOptions {
        source_map_path: Some(std::path::PathBuf::from(filename)),
        ..CodegenOptions::default()
    };
    let printed = Codegen::new().with_options(options).build(&program);
    if let Some(source_map) = &printed.map {
        positions.extend(
            source_map
                .get_tokens()
                .filter(|t| t.get_source_id().is_some())
                .map(|t| [t.get_dst_line(), t.get_dst_col(), t.get_src_line(), t.get_src_col()]),
        );
    }
    Ok(printed.code)
}

/// Replaces each module specifier by what its map gives.
struct Specifiers<'a, 'm> {
    allocator: &'a Allocator,
    map: &'m mut dyn FnMut(&str) -> Option<String>,
}

impl<'a> Specifiers<'a, '_> {
    fn replace(&mut self, literal: &mut StringLiteral<'a>) {
        // A specifier with lone surrogates (no UTF-8 form) names no file: kept.
        let Some(value) = literal.value.as_str() else { return };
        if let Some(new) = (self.map)(value) {
            let new: &str = self.allocator.alloc_str(&new);
            literal.value = new.into();
            literal.raw = None;
        }
    }
}

impl<'a> VisitMut<'a> for Specifiers<'a, '_> {
    fn visit_import_declaration(&mut self, it: &mut ImportDeclaration<'a>) {
        self.replace(&mut it.source);
    }

    fn visit_export_all_declaration(&mut self, it: &mut ExportAllDeclaration<'a>) {
        self.replace(&mut it.source);
    }

    fn visit_export_from_declaration(&mut self, it: &mut ExportFromDeclaration<'a>) {
        self.replace(&mut it.source);
    }

    fn visit_import_expression(&mut self, it: &mut ImportExpression<'a>) {
        if let Expression::StringLiteral(literal) = &mut it.source {
            self.replace(literal);
        }
        walk_mut::walk_import_expression(self, it);
    }

    fn visit_ts_import_type(&mut self, it: &mut TSImportType<'a>) {
        self.replace(&mut it.source);
        walk_mut::walk_ts_import_type(self, it);
    }
}

struct Eraser<'a> {
    allocator: &'a Allocator,
    errors: Vec<String>,
}

impl<'a> Eraser<'a> {
    /// `constructor(readonly x: T) {}` as `constructor(x) { this.x = x; }`: a parameter property is
    /// the one TypeScript construct that is not erasure, and a runtime class may use it. The
    /// assignments come first, after a `super(…)` call when the constructor starts with one.
    fn lower_parameter_properties(&mut self, function: &mut Function<'a>) {
        let mut names = Vec::new();
        for param in function.params.items.iter_mut() {
            if param.accessibility.is_none() && !param.readonly && !param.r#override {
                continue;
            }
            let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                self.errors.push("a parameter property that is a pattern has no erasure".into());
                continue;
            };
            names.push(id.name);
            param.accessibility = None;
            param.readonly = false;
            param.r#override = false;
        }
        let Some(body) = &mut function.body else { return };
        let at = usize::from(matches!(
            body.statements.first(),
            Some(Statement::ExpressionStatement(e))
                if matches!(&e.expression, Expression::CallExpression(c) if matches!(c.callee, Expression::Super(_)))
        ));
        // The assignments are parsed from their text, into the same arena.
        let text: String = names.iter().map(|name| format!("this.{name} = {name};")).collect();
        let text: &str = self.allocator.alloc_str(&text);
        let parsed = Parser::new(self.allocator, text, SourceType::ts()).parse();
        for (i, statement) in parsed.program.body.into_iter().enumerate() {
            body.statements.insert(at + i, statement);
        }
    }
}

/// Whether a statement is a type's alone, erased whole.
fn type_only(statement: &Statement<'_>) -> bool {
    match statement {
        Statement::TSTypeAliasDeclaration(_)
        | Statement::TSInterfaceDeclaration(_)
        | Statement::TSGlobalDeclaration(_)
        | Statement::TSExternalModuleDeclaration(_) => true,
        Statement::TSNamespaceDeclaration(n) => n.declare,
        Statement::VariableDeclaration(v) => v.declare,
        Statement::FunctionDeclaration(f) => f.declare || f.body.is_none(),
        Statement::ClassDeclaration(c) => c.declare,
        Statement::TSEnumDeclaration(e) => e.declare,
        Statement::ImportDeclaration(i) => i.import_kind.is_type(),
        Statement::ExportNamedDeclaration(e) => e.export_kind.is_type(),
        Statement::ExportFromDeclaration(e) => e.export_kind.is_type(),
        Statement::ExportAllDeclaration(e) => e.export_kind.is_type(),
        Statement::ExportDeclaration(e) => declaration_type_only(&e.declaration),
        Statement::ExportDefaultDeclaration(e) => match &e.declaration {
            ExportDefaultDeclarationKind::TSInterfaceDeclaration(_) => true,
            ExportDefaultDeclarationKind::FunctionDeclaration(f) => f.declare || f.body.is_none(),
            _ => false,
        },
        Statement::TSExportAssignment(_) | Statement::TSNamespaceExportDeclaration(_) => false,
        _ => false,
    }
}

fn declaration_type_only(declaration: &Declaration<'_>) -> bool {
    match declaration {
        Declaration::TSTypeAliasDeclaration(_)
        | Declaration::TSInterfaceDeclaration(_)
        | Declaration::TSGlobalDeclaration(_)
        | Declaration::TSExternalModuleDeclaration(_) => true,
        Declaration::TSNamespaceDeclaration(n) => n.declare,
        Declaration::VariableDeclaration(v) => v.declare,
        Declaration::FunctionDeclaration(f) => f.declare || f.body.is_none(),
        Declaration::ClassDeclaration(c) => c.declare,
        Declaration::TSEnumDeclaration(e) => e.declare,
        Declaration::TSImportEqualsDeclaration(i) => i.import_kind.is_type(),
    }
}

impl<'a> VisitMut<'a> for Eraser<'a> {
    fn visit_statements(&mut self, statements: &mut ArenaVec<'a, Statement<'a>>) {
        statements.retain(|s| !type_only(s));
        for statement in statements.iter_mut() {
            match statement {
                // `import { a, type B } from "x"`: its type specifiers go; an import left with
                // none that had some is a type's alone.
                Statement::ImportDeclaration(import) => {
                    if let Some(specifiers) = &mut import.specifiers {
                        let had = !specifiers.is_empty();
                        specifiers.retain(|s| match s {
                            ImportDeclarationSpecifier::ImportSpecifier(s) => !s.import_kind.is_type(),
                            _ => true,
                        });
                        if had && specifiers.is_empty() {
                            import.import_kind = ImportOrExportKind::Type;
                        }
                    }
                }
                Statement::ExportNamedDeclaration(export) => {
                    let had = !export.specifiers.is_empty();
                    export.specifiers.retain(|s| !s.export_kind.is_type());
                    if had && export.specifiers.is_empty() {
                        export.export_kind = ImportOrExportKind::Type;
                    }
                }
                Statement::ExportFromDeclaration(export) => {
                    let had = !export.specifiers.is_empty();
                    export.specifiers.retain(|s| !s.export_kind.is_type());
                    if had && export.specifiers.is_empty() {
                        export.export_kind = ImportOrExportKind::Type;
                    }
                }
                Statement::TSEnumDeclaration(_) => {
                    self.errors.push("a TS `enum` has no erasure (Bloom writes none)".into())
                }
                Statement::TSNamespaceDeclaration(_) => {
                    self.errors.push("a TS `namespace` with values has no erasure".into())
                }
                _ => {}
            }
        }
        statements.retain(|s| !type_only(s));
        walk_mut::walk_statements(self, statements);
    }

    fn visit_expression(&mut self, expression: &mut Expression<'a>) {
        // `x as T`, `x satisfies T`, `x!`, `<T>x`, `f<T>`: the value alone.
        loop {
            let inner = match expression {
                Expression::TSAsExpression(e) => e.expression.take_in(&self.allocator),
                Expression::TSSatisfiesExpression(e) => e.expression.take_in(&self.allocator),
                Expression::TSNonNullExpression(e) => e.expression.take_in(&self.allocator),
                Expression::TSTypeAssertion(e) => e.expression.take_in(&self.allocator),
                Expression::TSInstantiationExpression(e) => e.expression.take_in(&self.allocator),
                _ => break,
            };
            *expression = inner;
        }
        walk_mut::walk_expression(self, expression);
    }

    /// `a?.id!` (a chain narrowed present, `a?.id! === b`): the `!` closes the chain, so it is the chain's own element, never an
    /// `Expression` the loop above sees; left there it was printed as written, and a browser stops at the `!`.
    fn visit_chain_element(&mut self, element: &mut ChainElement<'a>) {
        while let ChainElement::TSNonNullExpression(e) = element {
            let inner = e.expression.take_in(&self.allocator);
            *element = match inner {
                Expression::CallExpression(call) => ChainElement::CallExpression(call),
                Expression::StaticMemberExpression(m) => ChainElement::StaticMemberExpression(m),
                Expression::ComputedMemberExpression(m) => ChainElement::ComputedMemberExpression(m),
                Expression::PrivateFieldExpression(m) => ChainElement::PrivateFieldExpression(m),
                Expression::TSNonNullExpression(n) => ChainElement::TSNonNullExpression(n),
                _ => {
                    self.errors.push("a `!` on a chain that is no member or call".into());
                    return;
                }
            };
        }
        walk_mut::walk_chain_element(self, element);
    }

    fn visit_simple_assignment_target(&mut self, target: &mut SimpleAssignmentTarget<'a>) {
        loop {
            let inner = match target {
                SimpleAssignmentTarget::TSAsExpression(e) => e.expression.take_in(&self.allocator),
                SimpleAssignmentTarget::TSSatisfiesExpression(e) => e.expression.take_in(&self.allocator),
                SimpleAssignmentTarget::TSNonNullExpression(e) => e.expression.take_in(&self.allocator),
                SimpleAssignmentTarget::TSTypeAssertion(e) => e.expression.take_in(&self.allocator),
                _ => break,
            };
            *target = match inner {
                Expression::Identifier(id) => SimpleAssignmentTarget::AssignmentTargetIdentifier(id),
                Expression::StaticMemberExpression(m) => SimpleAssignmentTarget::StaticMemberExpression(m),
                Expression::ComputedMemberExpression(m) => {
                    SimpleAssignmentTarget::ComputedMemberExpression(m)
                }
                Expression::PrivateFieldExpression(m) => SimpleAssignmentTarget::PrivateFieldExpression(m),
                Expression::TSAsExpression(e) => SimpleAssignmentTarget::TSAsExpression(e),
                Expression::TSSatisfiesExpression(e) => SimpleAssignmentTarget::TSSatisfiesExpression(e),
                Expression::TSNonNullExpression(e) => SimpleAssignmentTarget::TSNonNullExpression(e),
                Expression::TSTypeAssertion(e) => SimpleAssignmentTarget::TSTypeAssertion(e),
                _ => {
                    self.errors.push("an assignment to a cast that is no plain target".into());
                    return;
                }
            };
        }
        walk_mut::walk_simple_assignment_target(self, target);
    }

    fn visit_variable_declarator(&mut self, it: &mut VariableDeclarator<'a>) {
        it.type_annotation = None;
        it.definite = false;
        walk_mut::walk_variable_declarator(self, it);
    }

    fn visit_formal_parameter(&mut self, it: &mut FormalParameter<'a>) {
        if it.accessibility.is_some() || it.readonly || it.r#override {
            self.errors.push("a parameter property (`constructor(private x)`) has no erasure".into());
        }
        it.type_annotation = None;
        it.optional = false;
        walk_mut::walk_formal_parameter(self, it);
    }

    fn visit_formal_parameter_rest(&mut self, it: &mut FormalParameterRest<'a>) {
        // A variadic parameter's annotation is held apart from the ordinary ones'
        // (`...xs: readonly number[]`).
        it.type_annotation = None;
        walk_mut::walk_formal_parameter_rest(self, it);
    }

    fn visit_catch_parameter(&mut self, it: &mut CatchParameter<'a>) {
        it.type_annotation = None;
        walk_mut::walk_catch_parameter(self, it);
    }

    fn visit_function(&mut self, it: &mut Function<'a>, flags: ScopeFlags) {
        it.type_parameters = None;
        it.return_type = None;
        it.this_param = None;
        walk_mut::walk_function(self, it, flags);
    }

    fn visit_arrow_function_expression(&mut self, it: &mut ArrowFunctionExpression<'a>) {
        it.type_parameters = None;
        it.return_type = None;
        walk_mut::walk_arrow_function_expression(self, it);
    }

    fn visit_class(&mut self, it: &mut Class<'a>) {
        it.type_parameters = None;
        it.implements.clear();
        it.r#abstract = false;
        if let Some(heritage) = &mut it.heritage {
            heritage.type_arguments = None;
        }
        walk_mut::walk_class(self, it);
    }

    fn visit_class_elements(&mut self, elements: &mut ArenaVec<'a, ClassElement<'a>>) {
        elements.retain(|e| match e {
            ClassElement::TSIndexSignature(_) => false,
            ClassElement::PropertyDefinition(p) => !p.declare && !p.r#type.is_abstract(),
            ClassElement::MethodDefinition(m) => m.value.body.is_some() && !m.r#type.is_abstract(),
            ClassElement::AccessorProperty(a) => !a.r#type.is_abstract(),
            ClassElement::StaticBlock(_) => true,
        });
        for element in elements.iter_mut() {
            match element {
                ClassElement::PropertyDefinition(p) => {
                    p.type_annotation = None;
                    p.accessibility = None;
                    p.definite = false;
                    p.optional = false;
                    p.readonly = false;
                    p.r#override = false;
                }
                ClassElement::MethodDefinition(m) => {
                    m.accessibility = None;
                    m.optional = false;
                    m.r#override = false;
                    if m.kind == MethodDefinitionKind::Constructor {
                        self.lower_parameter_properties(&mut m.value);
                    }
                }
                ClassElement::AccessorProperty(a) => {
                    a.type_annotation = None;
                    a.accessibility = None;
                    a.definite = false;
                    a.r#override = false;
                }
                _ => {}
            }
        }
        walk_mut::walk_class_elements(self, elements);
    }

    fn visit_call_expression(&mut self, it: &mut CallExpression<'a>) {
        it.type_arguments = None;
        walk_mut::walk_call_expression(self, it);
    }

    fn visit_new_expression(&mut self, it: &mut NewExpression<'a>) {
        it.type_arguments = None;
        walk_mut::walk_new_expression(self, it);
    }

    fn visit_tagged_template_expression(&mut self, it: &mut TaggedTemplateExpression<'a>) {
        it.type_arguments = None;
        walk_mut::walk_tagged_template_expression(self, it);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn types_are_erased_and_values_kept() {
        let ts = "import type { A } from './a';\nimport { b, type C } from './b.bloom';\nexport interface P { x: number }\nexport type Q = P | null;\ndeclare const __DEV__: boolean;\nexport function f<T>(x: T, y?: number): T { return (x as unknown as T)!; }\nexport class K implements P { x: number = 1; declare z: string; m(): void {} }\nexport const v = f<number>(1) satisfies number;\n";
        let js = strip_types(ts, "x.ts").unwrap();
        for gone in [
            "interface",
            "type Q",
            "import type",
            "type C",
            "declare",
            ": number",
            "<T>",
            " as ",
            "satisfies",
            "implements",
            "!;",
        ] {
            assert!(!js.contains(gone), "{gone} in {js}");
        }
        assert!(js.contains("import { b } from \"./b.bloom\""), "{js}");
        assert!(js.contains("export function f(x, y)"), "{js}");
        assert!(js.contains("x = 1"), "{js}");
    }

    #[test]
    fn a_variadic_parameter_loses_its_annotation() {
        // Bloom's variadics emit (`variadics.ts.snap`): a function's and an arrow's rest.
        let ts = "export function sum(...xs: readonly number[]): number { return xs.length; }\nexport const all = (first: string, ...rest: string[]): string[] => [first, ...rest];\n";
        let js = strip_types(ts, "x.ts").unwrap();
        assert!(!js.contains("number[]") && !js.contains("string[]"), "{js}");
        assert!(js.contains("sum(...xs)") && js.contains("(first, ...rest)"), "{js}");
    }

    #[test]
    fn a_bang_that_closes_an_optional_chain_is_erased() {
        // What Bloom writes for a chain narrowed present (`if a?.id != none { … a?.id == b … }`), compared on either side,
        // with `==` and `!=`, a chain of two links, a call and an index.
        let ts = "export const x = (a?.id! === b) && (a?.id! !== b) && (b === a?.id!) && (b !== a?.id!) && (a?.b?.c! === b) && (a?.f()! === b) && (a?.[0]! === b) && (a?.b!.c === b);\n";
        let js = strip_types(ts, "x.ts").unwrap();
        assert!(!js.replace("!==", "").contains('!'), "{js}");
        for kept in [
            "a?.id === b",
            "a?.id !== b",
            "b === a?.id",
            "b !== a?.id",
            "a?.b?.c === b",
            "a?.f() === b",
            "a?.[0] === b",
        ] {
            assert!(js.contains(kept), "{kept} in {js}");
        }
    }

    #[test]
    fn a_construct_with_no_erasure_is_an_error() {
        assert!(strip_types("enum E { A }\n", "x.ts").is_err());
    }

    #[test]
    fn a_parameter_property_is_lowered_to_an_assignment() {
        let js = strip_types(
            "class K { constructor(readonly x: number, private y = 2) { this.z = 1; } }\n",
            "x.ts",
        )
        .unwrap();
        assert!(js.contains("constructor(x, y = 2)"), "{js}");
        assert!(js.contains("this.x = x;") && js.contains("this.y = y;"), "{js}");
        assert!(js.find("this.x = x;").unwrap() < js.find("this.z = 1;").unwrap(), "{js}");
        // After the `super(…)` call of a subclass.
        let js = strip_types("class K extends B { constructor(readonly x: number) { super(); } }\n", "x.ts")
            .unwrap();
        assert!(js.find("super()").unwrap() < js.find("this.x = x;").unwrap(), "{js}");
        // A pattern has no name to assign.
        assert!(strip_types("class K { constructor(private { a }: T) {} }\n", "x.ts").is_err());
    }

    #[test]
    fn specifiers_are_mapped() {
        let mut map = |s: &str| s.strip_suffix(".bloom").map(|base| format!("{base}.js"));
        let js = strip_types_mapping(
            "import { a } from './a.bloom';\nexport * from './b.bloom';\nconst m = import('./c.bloom');\n",
            "x.ts",
            &mut map,
        )
        .unwrap();
        assert!(js.contains("\"./a.js\"") && js.contains("\"./b.js\"") && js.contains("\"./c.js\""), "{js}");
    }
}
