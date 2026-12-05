/** @jest-environment jsdom */
import { $signal, m$colorPreset, m$colorScope, m$seed, Text, VStack } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="root"></div>';
  document.documentElement.removeAttribute('data-bloom-scope');
  document.documentElement.removeAttribute('style');
});

describe('a colour scheme', () => {
  it('is the view’s color-scheme, and none leaves the scope’s', () => {
    const view = m$colorScope(VStack(Text('a')), 'dark');
    expect(view.style.colorScheme).toBe('dark');
    // Its text reads the scope's foreground, not the one it inherits.
    expect(view.getAttribute('data-bloom-scheme')).toBe('dark');
    const [scope, setScope] = $signal<string | undefined>('light');
    const next = m$colorScope(VStack(Text('b')), scope);
    expect(next.style.colorScheme).toBe('light');
    setScope(undefined);
    return settle().then(() => {
      expect(next.style.colorScheme).toBe('');
      expect(next.hasAttribute('data-bloom-scheme')).toBe(false);
    });
  });
});

describe('a colour preset', () => {
  it('names the preset on the view and adds its rule once, with every variable a preset changes', () => {
    const one = m$colorPreset(VStack(Text('a')), 'gemies');
    const two = m$colorPreset(VStack(Text('b')), 'gemies');
    expect(one.getAttribute('data-bloom-scope')).toBe(two.getAttribute('data-bloom-scope'));
    const name = one.getAttribute('data-bloom-scope')!;
    const styles = document.head.querySelectorAll(`style[data-bloom-scope-style="${name}"]`);
    expect(styles).toHaveLength(1);
    const css = styles[0]!.textContent!;
    expect(css).toContain(`[data-bloom-scope="${name}"]{--`);
    expect(css).toContain('--primary:light-dark(');
    // The paints baked from the palette, not only its variables: a surface's depths and every button.
    expect(css).toContain('.bl-surface');
    expect(css).toContain('--bl-b-solid-accent');
    // Another preset is another scope, and one with a hyphen is one the engine knows.
    const other = m$colorPreset(VStack(Text('b')), 'forest-fire');
    expect(other.getAttribute('data-bloom-scope')).not.toBe(name);
  });

  it('is an error when the name is not a preset of Bloom’s', () => {
    expect(() => m$colorPreset(VStack(Text('a')), 'nowhere')).toThrow();
  });

  it('follows a value that changes, and none removes it', async () => {
    const [name, setName] = $signal<string | undefined>('teal');
    const view = m$colorPreset(VStack(Text('a')), name);
    const teal = view.getAttribute('data-bloom-scope');
    expect(teal).toMatch(/^scope-/);
    setName('rose');
    await settle();
    expect(view.getAttribute('data-bloom-scope')).not.toBe(teal);
    setName(undefined);
    await settle();
    expect(view.hasAttribute('data-bloom-scope')).toBe(false);
  });

  it('is the page’s too on the app’s root view', async () => {
    const view = m$colorPreset(VStack(Text('a')), 'gemies');
    document.getElementById('root')!.appendChild(view);
    await settle();
    expect(document.documentElement.getAttribute('data-bloom-scope')).toBe(
      view.getAttribute('data-bloom-scope'),
    );
  });
});

describe('a seed', () => {
  it('gives the view the engine’s palette of the colour, and another colour another one', async () => {
    const [seed, setSeed] = $signal('#ff5500');
    const view = m$seed(VStack(Text('a')), seed);
    const first = view.getAttribute('data-bloom-scope')!;
    expect(
      document.head.querySelector(`style[data-bloom-scope-style="${first}"]`)!.textContent,
    ).toContain('--primary:light-dark(');
    setSeed('#0055ff');
    await settle();
    expect(view.getAttribute('data-bloom-scope')).not.toBe(first);
  });
});
