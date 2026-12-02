/**
 * What a web page's shared boot chunk carries for the language (Mention's `__common`). Expo's tree
 * shaker drops an unused export, then a module none of whose exports is used, but it keeps an
 * import that a function it did not drop still names: the minifier removes that function later,
 * and the import's module stays. So a constructor and the renderer that draws its Bloom family
 * live in a module of their own, re-exported, and a page that draws a `TextField` carries no
 * radio, segmented control, select or checkbox (about 42 KB minified with them, core22).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(__dirname, '..');

/** The modules a source file imports at run time (type-only imports left out). */
function imports(file: string): string[] {
  const text = readFileSync(join(src, file), 'utf8');
  return [...text.matchAll(/^import (?!type )[\s\S]*?from '([^']+)';$/gm)].map((m) => m[1] ?? '');
}

describe('the input family', () => {
  it('draws each choice and the checkbox from a module of its own', () => {
    const own = imports('controls/inputs.tsx');
    for (const family of ['radio', 'segmented-control', 'select', 'checkbox'])
      expect(own).not.toContain(`@oxy.so/bloom/${family}`);
    expect(imports('controls/inputs-radio.tsx')).toContain('@oxy.so/bloom/radio');
    expect(imports('controls/inputs-segmented.tsx')).toContain('@oxy.so/bloom/segmented-control');
    expect(imports('controls/inputs-picker.tsx')).toContain('@oxy.so/bloom/select');
    expect(imports('controls/inputs-checkbox.tsx')).toContain('@oxy.so/bloom/checkbox');
    // The options' module draws nothing.
    expect(
      imports('controls/inputs-options.ts').filter((m) => m.startsWith('@oxy.so/bloom')),
    ).toEqual([]);
  });

  it('declares no renderer at its top level (each constructor declares its own)', () => {
    const text = readFileSync(join(src, 'controls/inputs.tsx'), 'utf8');
    expect(text).not.toMatch(/^defineControls\(/m);
  });
});

describe('the list family', () => {
  it('draws a VirtualList from a module of its own, with none of the rows or lists', () => {
    const virtual = imports('controls/virtual-list.tsx');
    expect(virtual).not.toContain('./list');
    const fromBloom = readFileSync(join(src, 'controls/virtual-list.tsx'), 'utf8').match(
      /^import \{([^}]*)\} from '@oxy\.so\/bloom\/list';$/m,
    );
    // Only the component reaches the bundle: a `type` specifier is erased.
    const values = fromBloom?.[1]
      ?.split(',')
      .map((name) => name.trim())
      .filter((name) => name && !name.startsWith('type '));
    expect(values).toEqual(['VirtualList as BloomVirtualList']);
    expect(imports('controls/list.tsx')).not.toContain('@oxy.so/bloom/screen');
  });

  it('declares no renderer at its top level (each constructor declares its own)', () => {
    for (const file of ['controls/list.tsx', 'controls/virtual-list.tsx'])
      expect(readFileSync(join(src, file), 'utf8')).not.toMatch(/^defineControls\(/m);
  });
});

describe('the router', () => {
  it('draws a screen with none of the navigators', () => {
    const screen = imports('router/screen-component.tsx');
    expect(screen).not.toContain('./navigators');
    expect(screen).not.toContain('./components');
    expect(imports('router/components.tsx')).toContain('./navigators');
  });

  it('draws a layout with only the navigators its constructors make', () => {
    // Each navigator's constructor declares its host (navigator-nodes.ts): `layout()` of a
    // `VStack` carries no AppShell, tab pager or bottom bar; `navigate()` (nodes.ts) none at all.
    const navigators = imports('router/navigators.tsx');
    for (const host of ['./app-layout', './stack', './tabs']) {
      expect(navigators).not.toContain(host);
      expect(imports('router/navigator-nodes.ts')).toContain(host);
      expect(imports('router/nodes.ts')).not.toContain(host);
    }
  });
});
