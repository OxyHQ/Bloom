/**
 * `catch let e as T` on the web catches only a `T`, as Swift's does: a struct by its fields, a class by `instanceof`, and
 * any other error goes on to the next catch (or out of the `do`). It caught every error as a `T` before.
 */
import ts from 'typescript';

const { compileBloomModule } = require('../js/compile') as {
  compileBloomModule: (source: string, filename: string) => { code: string };
};

const SOURCE = `
public struct Missing: Error {
  public let id: String
  public let note: String?
}

public struct Busy: Error {
  public let seconds: Int
}

public final class Gone: Error {
  public let why: String
  public init(why: String) { self.why = why }
}

public enum Failure: Error {
  case denied
}

func load(_ n: Int) throws -> Int {
  if n == 1 { throw Missing(id: "a", note: none) }
  if n == 2 { throw Gone(why: "b") }
  if n == 3 { throw Busy(seconds: 4) }
  if n == 4 { throw Failure.denied }
  return n
}

public func only(_ n: Int) throws -> String {
  do {
    return "\\(try load(n))"
  } catch let e as Missing {
    return "missing \\(e.id)"
  }
}

public func each(_ n: Int) -> String {
  do {
    return "\\(try load(n))"
  } catch let e as Missing {
    return "missing \\(e.id)"
  } catch let g as Gone {
    return "gone \\(g.why)"
  } catch let b as Busy {
    return "busy \\(b.seconds)"
  } catch {
    return "other"
  }
}
`;

type Module = { only: (n: number) => string; each: (n: number) => string };

function load(): Module {
  const { code } = compileBloomModule(SOURCE, 'catch-as-type.bloom');
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} as Module };
  new Function('module', 'exports', 'require', js)(module, module.exports, require);
  return module.exports;
}

it('catches only the type it names, and throws any other error on', () => {
  const { only } = load();
  expect(only(0)).toBe('0');
  expect(only(1)).toBe('missing a');
  expect(() => only(2)).toThrow();
  expect(() => only(3)).toThrow();
  expect(() => only(4)).toThrow();
});

it('tries each typed catch in turn, then the catch of every error', () => {
  const { each } = load();
  expect(each(1)).toBe('missing a');
  expect(each(2)).toBe('gone b');
  expect(each(3)).toBe('busy 4');
  expect(each(4)).toBe('other');
});
