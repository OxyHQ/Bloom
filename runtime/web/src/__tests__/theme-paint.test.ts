/** @jest-environment jsdom */
import { m$colorPreset, VStack, Text } from '../index';
import { modeRules, scopedModes, ROOT } from '../paint';
import { nearestScopeWins } from '../theme';
import { STYLESHEET } from '../styles.generated';

describe('nested colour scopes', () => {
  const root = '[data-bloom-scope="scope-9"]';

  it('write the rules that reach into a scope inside @scope, so the nearest scope wins and not the one injected last', () => {
    const css = `${root}{--primary:red}\n:where(${root} .bl-surface){--bl-fill:red}\n${root} .bl-button-solid{--btn:red}\n@media (prefers-color-scheme:dark){:where(${root} .bl-surface){--x:1}}`;
    const out = nearestScopeWins(css, root);
    // The scope's own variables stay on its element.
    expect(out).toContain(`${root}{--primary:red}`);
    expect(out).toContain(`@scope (${root}){:where(:scope .bl-surface){--bl-fill:red}}`);
    expect(out).toContain(`@scope (${root}){:scope .bl-button-solid{--btn:red}}`);
    expect(out).toContain(
      `@media (prefers-color-scheme:dark){@scope (${root}){:where(:scope .bl-surface){--x:1}}}`,
    );
  });

  it('keeps the notes around a rule, and leaves a browser without @scope the rules as they were', () => {
    const css = `/*needs:bl-dialog*/:where(${root} .bl-dialog){--a:1}/*end*/`;
    expect(nearestScopeWins(css, root)).toBe(
      `/*needs:bl-dialog*/@scope (${root}){:where(:scope .bl-dialog){--a:1}}/*end*/`,
    );
    // jsdom has no CSSScopeRule: the scope's style is the plain rules.
    const view = m$colorPreset(VStack(Text('a')), 'sky');
    const style = document.head.querySelector(
      `style[data-bloom-scope-style="${view.getAttribute('data-bloom-scope')}"]`,
    )!;
    expect(style.textContent).not.toContain('@scope');
  });

  it('use @scope in a browser that has it', async () => {
    (globalThis as { CSSScopeRule?: unknown }).CSSScopeRule = class {};
    try {
      const view = m$colorPreset(VStack(Text('a')), 'cherry');
      const name = view.getAttribute('data-bloom-scope')!;
      const find = () => document.head.querySelector(`style[data-bloom-scope-style="${name}"]`);
      // Preparing a preview in a closed popover does not install a live sheet.
      expect(find()).toBeNull();
      const second = m$colorPreset(VStack(Text('b')), 'cherry');
      document.body.append(view, second);
      await Promise.resolve();
      const sheet = find();
      const css = document.head.querySelector(`style[data-bloom-scope-style="${name}"]`)!
        .textContent!;
      expect(css).toContain(`@scope ([data-bloom-scope="${name}"])`);
      expect(css).toContain(':where(:scope .bl-surface)');
      expect(css.match(/:where\(:scope \.bl-surface\)\{/g)).toHaveLength(1);
      expect(css).toContain('--bl-b-solid-accent-tone:');
      expect(css).toContain('--bl-b-solid-danger-tone:');
      expect(css).not.toContain('--bl-b-solid-neutral-tone:');
      view.remove();
      await Promise.resolve();
      expect(find()).toBe(sheet);
      second.remove();
      await Promise.resolve();
      expect(find()).toBeNull();
      document.body.append(view);
      await Promise.resolve();
      expect(find()?.textContent).toBe(css);
      view.remove();
      await Promise.resolve();
    } finally {
      delete (globalThis as { CSSScopeRule?: unknown }).CSSScopeRule;
    }
  });
});

describe('the dark forms', () => {
  it('match a scope that is the page itself as well as one inside it', () => {
    const css = scopedModes(
      `${ROOT}{--a:1}`.replace(ROOT, '%BLOOM_DARK_ROOT%'),
      '[data-bloom-scope="s"]',
    );
    expect(css).toContain(
      ':is(:root:is([data-theme=dark],[data-bloom-theme-mode=dark],.dark)[data-bloom-scope="s"],:root:is([data-theme=dark],[data-bloom-theme-mode=dark],.dark) [data-bloom-scope="s"])',
    );
    expect(scopedModes('%BLOOM_DARK_ROOT%{--a:1}', ':root')).toBe(
      ':root:is([data-theme=dark],[data-bloom-theme-mode=dark],.dark){--a:1}',
    );
  });

  it('a value that differs in more than colours follows the scheme of the nearest view that chose one', () => {
    const rules = modeRules(
      (r) => r,
      (mode) => ({ '--x': mode === 'dark' ? 'blur(1px)' : 'blur(2px)' }),
      true,
    );
    expect(rules).toContain('[data-bloom-scheme=light]{--x:blur(2px)}');
    expect(rules).toContain('[data-bloom-scheme=dark]{--x:blur(1px)}');
    // A scope's own rules never carry them: its palette does not change the material.
    expect(
      modeRules(
        (r) => `:where(${r} .a)`,
        (mode) => ({ '--x': mode }),
        true,
      ),
    ).not.toContain('data-bloom-scheme');
  });

  it('are in the page’s stylesheet for glass’s tokens, and in no scope’s', () => {
    expect(STYLESHEET).toContain('[data-bloom-scheme=dark]{--glass-body:');
    const view = m$colorPreset(VStack(Text('a')), 'plum');
    const css = document.head.querySelector(
      `style[data-bloom-scope-style="${view.getAttribute('data-bloom-scope')}"]`,
    )!.textContent!;
    expect(css).not.toContain('--glass-body');
  });
});

test('the soft wash (`.wash`) is the text colour in scope at spec.glass.wash, made again in each colour scope and scheme', () => {
  expect(STYLESHEET).toContain(
    ':root,[data-bloom-scope],[data-bloom-scheme]{--wash:color-mix(in srgb, var(--foreground) 8%, transparent)}',
  );
});
