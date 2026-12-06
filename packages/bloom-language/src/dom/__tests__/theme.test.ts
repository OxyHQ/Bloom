/** @jest-environment jsdom */
import {
  $signal,
  m$colorPreset,
  m$colorScope,
  m$colorVariant,
  m$contrast,
  m$secondarySeed,
  m$seed,
  m$tertiarySeed,
  Text,
  VStack,
} from '../index';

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

describe('the rest of a colour recipe', () => {
  const css = (view: HTMLElement) =>
    document.head.querySelector(
      `style[data-bloom-scope-style="${view.getAttribute('data-bloom-scope')}"]`,
    )!.textContent!;
  const primary = (view: HTMLElement) => /--secondary:light-dark\(([^,]+),/.exec(css(view))![1];

  it('pins the secondary accent to a colour of the brand, and another colour is another scope', () => {
    const rotated = m$seed(VStack(Text('a')), '#1d9bf0');
    const pinned = m$secondarySeed(m$seed(VStack(Text('b')), '#1d9bf0'), '#ffb300');
    expect(pinned.getAttribute('data-bloom-scope')).not.toBe(
      rotated.getAttribute('data-bloom-scope'),
    );
    expect(primary(pinned)).not.toBe(primary(rotated));
    const same = m$secondarySeed(m$seed(VStack(Text('c')), '#1d9bf0'), '#ffb300');
    expect(same.getAttribute('data-bloom-scope')).toBe(pinned.getAttribute('data-bloom-scope'));
    const third = m$tertiarySeed(m$seed(VStack(Text('d')), '#1d9bf0'), '#00a88f');
    expect(third.getAttribute('data-bloom-scope')).not.toBe(
      rotated.getAttribute('data-bloom-scope'),
    );
  });

  it('tunes a preset as well as a seed: a variant and a contrast solve the preset’s own seed again', () => {
    const preset = m$colorPreset(VStack(Text('a')), 'mint');
    const expressive = m$colorVariant(m$colorPreset(VStack(Text('b')), 'mint'), 'expressive');
    const high = m$contrast(m$colorPreset(VStack(Text('c')), 'mint'), 1);
    const scopes = [preset, expressive, high].map((v) => v.getAttribute('data-bloom-scope'));
    expect(new Set(scopes).size).toBe(3);
    // Tuning at the default recipe changes nothing the engine solves: the contrast of 0 is the preset's own roles.
    const flat = m$contrast(m$colorPreset(VStack(Text('d')), 'mint'), 0);
    expect(css(flat).match(/--primary:[^;]+/)![0]).toBe(css(preset).match(/--primary:[^;]+/)![0]);
  });

  it('tunes the colour in scope when the view names none of its own, and follows it', async () => {
    const [name, setName] = $signal<string | undefined>('lagoon');
    const app = m$colorPreset(VStack(m$contrast(VStack(Text('inside')), 1)), name);
    document.getElementById('root')!.appendChild(app);
    await settle();
    const inner = app.firstElementChild as HTMLElement;
    const lagoon = inner.getAttribute('data-bloom-scope');
    // Not the app's own scope, and not the default's: the app's colour at a contrast of 1.
    expect(lagoon).not.toBe(app.getAttribute('data-bloom-scope'));
    expect(lagoon).not.toBe(m$contrast(VStack(Text('x')), 1).getAttribute('data-bloom-scope'));
    setName('navy');
    await settle();
    expect(inner.getAttribute('data-bloom-scope')).not.toBe(lagoon);
  });

  it('is an error when a colour is not #rrggbb, a variant is not the engine’s, or a contrast is out of range', () => {
    expect(() => m$secondarySeed(VStack(Text('a')), 'orange')).toThrow(/#rrggbb/);
    expect(() => m$tertiarySeed(VStack(Text('a')), '#fff')).toThrow(/#rrggbb/);
    expect(() => m$colorVariant(VStack(Text('a')), 'pastel')).toThrow(/variant/);
    expect(() => m$contrast(VStack(Text('a')), 2)).toThrow(/-1 to 1/);
  });

  it('follows a value that changes, and none takes it back', async () => {
    const [level, setLevel] = $signal<number | undefined>(1);
    const view = m$contrast(m$colorPreset(VStack(Text('a')), 'blue'), level);
    const high = view.getAttribute('data-bloom-scope');
    setLevel(undefined);
    await settle();
    expect(view.getAttribute('data-bloom-scope')).not.toBe(high);
    expect(view.getAttribute('data-bloom-scope')).toBe(
      m$colorPreset(VStack(Text('b')), 'blue').getAttribute('data-bloom-scope'),
    );
  });
});
