/** @jest-environment jsdom */
import {
  $signal,
  Group,
  m$colorPreset,
  m$colorScope,
  m$colorVariant,
  m$contrast,
  m$overlay,
  m$secondarySeed,
  m$seed,
  m$tertiarySeed,
  m$underlay,
  Text,
  VStack,
} from '../index';
import {
  colorPresetNamed,
  colorPresetNames,
  handleColorPresetNames,
  premiumColorPresetNames,
} from '../theme';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="root"></div>';
  document.documentElement.removeAttribute('data-bloom-scope');
  document.documentElement.removeAttribute('data-bloom-scheme');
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

describe('the page theme through layout wrappers', () => {
  it('follows the app inside an overlay and an underlay, including later changes', async () => {
    const [mode, setMode] = $signal<string | undefined>('dark');
    const [preset, setPreset] = $signal<string | undefined>('rose');
    const app = m$colorScope(m$colorPreset(VStack(Text('Feed'), Text('Sidebar')), preset), mode);
    const notice = m$colorScope(m$colorPreset(Text('Notice'), 'teal'), 'light');
    const background = m$colorScope(Text('Backdrop'), 'light');
    const page = document.documentElement;
    document.getElementById('root')!.append(Group(m$underlay(m$overlay(app, notice), background)));
    await settle();
    expect(page.dataset.bloomScheme).toBe('dark');
    expect(page.dataset.bloomScope).toBe(app.dataset.bloomScope);
    expect(notice.dataset.bloomScope).not.toBe(page.dataset.bloomScope);
    const initial = page.dataset.bloomScope;

    setMode('light');
    setPreset('blue');
    await settle();
    expect(page.style.colorScheme).toBe('light');
    expect(page.dataset.bloomScope).toBe(app.dataset.bloomScope);
    expect(page.dataset.bloomScope).not.toBe(initial);

    setMode(undefined);
    setPreset(undefined);
    await settle();
    expect(page.style.colorScheme).toBe('');
    expect(page.dataset.bloomScope).toBeUndefined();
  });

  it('keeps the colours of decorations and sibling panels local', async () => {
    const layer = () => m$colorScope(m$colorPreset(Text('Layer'), 'teal'), 'dark');
    const panes = VStack(layer(), Text('Other pane'));
    document.getElementById('root')!.append(m$overlay(m$underlay(panes, layer()), layer()));
    await settle();
    expect(document.documentElement.dataset.bloomScheme).toBeUndefined();
    expect(document.documentElement.dataset.bloomScope).toBeUndefined();
  });
});

describe('a seed', () => {
  it('gives the view the engine’s palette of the colour, and another colour another one', async () => {
    const [seed, setSeed] = $signal('#ff5500');
    const view = m$seed(VStack(Text('a')), seed);
    // The seed engine is loaded when a view first asks for one (`paint-engine/seed.ts`); the view is drawn in its colour once it is here.
    await settle();
    const first = view.getAttribute('data-bloom-scope')!;
    expect(
      document.head.querySelector(`style[data-bloom-scope-style="${first}"]`)!.textContent,
    ).toContain('--primary:light-dark(');
    setSeed('#0055ff');
    await settle();
    expect(view.getAttribute('data-bloom-scope')).not.toBe(first);
  });
});

describe('a screen’s colour', () => {
  // A claim lives as long as the owner that builds its screen; a test has no owner, so each one gets the runtime afresh, with no claim of another on the page's element.
  let api: typeof import('../index');
  beforeEach(() => {
    jest.resetModules();
    api = require('../index');
  });
  const div = (cls: string, ...kids: HTMLElement[]) => {
    const e = document.createElement('div');
    e.className = cls;
    e.append(...kids);
    return e;
  };
  /** A screen as the navigator draws it: its view in a viewport in a screen host, in a panel, under the app's root view that has a colour of its own. */
  const shell = (panelClass: string) => {
    const screen = api.m$colorPreset(api.VStack(api.Text('profile')), 'orange');
    const host = div('bl-top-toolbar-screen', div('bl-top-toolbar-viewport', screen));
    const panel = div(panelClass, host);
    const app = api.m$colorPreset(api.VStack(api.Text('app')), 'blue');
    const sidebar = div('side');
    app.append(sidebar, panel);
    document.getElementById('root')!.appendChild(app);
    return { screen, host, panel, app };
  };
  const scope = (e: Element) => e.getAttribute('data-bloom-scope');
  const scheme = (e: Element) => e.closest<HTMLElement>('[data-bloom-scheme]')?.dataset.bloomScheme;

  it('shares a screen scheme with its panel, top and bottom chrome, but not adjacent panels', async () => {
    const [mode, setMode] = api.$signal<string | undefined>('dark');
    const list = api.m$colorScope(api.m$colorPreset(api.ScrollView(), 'mono'), mode);
    const toolbar = api.TopToolbar('Watch');
    const reply = api.Text('Reply');
    const screen = api.m$bottomToolbar(api.m$topToolbar(list, toolbar), reply);
    const panel = div('bl-card-panel', screen);
    const other = div('bl-card-panel');
    const app = api.m$colorScope(api.VStack(panel, other), 'light');
    document.getElementById('root')!.append(app);
    await settle();
    expect(scheme(toolbar)).toBe('dark');
    expect(scheme(reply)).toBe('dark');
    expect(panel.style.colorScheme).toBe('dark');
    expect(scheme(other)).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(scope(panel)).toBe(scope(list));
    setMode('light');
    await settle();
    expect(panel.style.colorScheme).toBe('light');
    setMode(undefined);
    await settle();
    expect(panel.hasAttribute('data-bloom-scheme')).toBe(false);
    expect(scope(panel)).toBe(scope(list));
    expect(scheme(toolbar)).toBe('light');
  });

  it('keeps a panel’s own palette and restores its scheme on cover, reparent and removal', async () => {
    const { coveredChanged } = require('../marks');
    const toolbar = api.TopToolbar('Film');
    const host = api.m$topToolbar(api.m$colorScope(api.ScrollView(), 'dark'), toolbar);
    const panel = api.m$colorScope(
      api.m$colorPreset(div('bl-deck-panel', host), 'orange'),
      'light',
    );
    const other = div('bl-deck-panel');
    document.body.append(panel, other);
    const orange = scope(panel);
    await settle();
    expect(scope(panel)).toBe(orange);
    expect(scheme(toolbar)).toBe('dark');
    expect(scheme(other)).toBeUndefined();
    host.setAttribute('data-bl-covered', '');
    coveredChanged();
    expect(scheme(panel)).toBe('light');
    host.removeAttribute('data-bl-covered');
    coveredChanged();
    expect(scheme(panel)).toBe('dark');
    other.append(host);
    await settle();
    expect(scheme(panel)).toBe('light');
    expect(scope(panel)).toBe(orange);
    expect(scheme(other)).toBe('dark');
    host.remove();
    await settle();
    expect(scheme(other)).toBeUndefined();
  });

  it('limits a local content scheme to its own subtree and leaves toolbar controls local', async () => {
    const item = api.m$colorScope(api.Text('Poster'), 'dark');
    const bar = api.m$colorScope(api.TopToolbar('Media'), 'dark');
    const host = api.m$topToolbar(api.VStack(item), bar);
    const panel = api.m$colorScope(div('bl-card-panel', host), 'light');
    document.body.append(panel);
    await settle();
    expect(scheme(item)).toBe('dark');
    expect(scheme(host)).toBe('light');
    expect(scheme(panel)).toBe('light');
  });

  it('shares the scheme with standalone chrome and surfaces opened from it', async () => {
    const { mountSurface } = require('../overlay');
    const toolbar = api.TopToolbar('Watch');
    const host = api.m$topToolbar(api.m$colorScope(api.ScrollView(), 'dark'), toolbar);
    document.body.append(host);
    await settle();
    const menu = div('menu');
    mountSurface(menu, toolbar);
    expect(scheme(menu)).toBe('dark');
    expect(host.contains(menu)).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('');
  });

  it('is the whole shell’s outside a Deck: the page, and the app’s own root view that would hide it, give the sidebar the screen’s colour', async () => {
    const { screen, panel, app } = shell('bl-card-panel');
    await settle();
    const orange = scope(screen);
    expect(orange).toMatch(/^scope-/);
    expect(scope(panel)).toBe(orange);
    expect(scope(app)).toBe(orange);
    expect(scope(document.documentElement)).toBe(orange);
  });

  it('is its panel’s alone in a Deck: the page and the app keep their colour', async () => {
    const { screen, panel, app } = shell('bl-deck-panel');
    await settle();
    expect(scope(panel)).toBe(scope(screen));
    expect(scope(app)).not.toBe(scope(screen));
    expect(scope(document.documentElement)).not.toBe(scope(screen));
  });

  it('follows its stack when it is moved to another layout, and gives everything back when the screen leaves', async () => {
    const { screen, host, panel, app } = shell('bl-card-panel');
    await settle();
    const orange = scope(screen);
    const blue = scope(app) === orange ? null : scope(app);
    expect(blue).toBeNull();
    // The stack goes into a Deck's panel: the shell lets go of the colour, the panel keeps it.
    const deck = div('bl-deck-panel');
    app.append(deck);
    deck.append(host);
    await settle();
    expect(scope(deck)).toBe(orange);
    expect(scope(panel)).not.toBe(orange);
    expect(scope(app)).not.toBe(orange);
    expect(scope(document.documentElement)).not.toBe(orange);
    // The screen is gone (its view is taken out of the page): its colour is nowhere.
    host.remove();
    await settle();
    expect(scope(deck)).not.toBe(orange);
  });
});

describe('the presets by name', () => {
  it("are the theme's registry, with who may wear which", () => {
    const names = colorPresetNames();
    expect(names.slice(0, 3)).toEqual(['teal', 'blue', 'green']);
    expect(names).toContain('forest-fire');
    expect(handleColorPresetNames()).toEqual(['oxy', 'faircoin', 'gemies']);
    expect(premiumColorPresetNames()).toEqual(['mono']);
    // The lists are the registry's own names: a gated preset is one of them.
    for (const gated of [...handleColorPresetNames(), ...premiumColorPresetNames()])
      expect(names).toContain(gated);
  });

  it('turn a persisted name into the preset, and a name no preset has into none', () => {
    expect(colorPresetNamed('forest-fire')).toBe('forest-fire');
    expect(colorPresetNamed('blue')).toBe('blue');
    expect(colorPresetNamed('constructor')).toBeUndefined();
    expect(colorPresetNamed('no-such-colour')).toBeUndefined();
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
