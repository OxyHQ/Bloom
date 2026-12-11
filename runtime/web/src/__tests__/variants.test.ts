/** @jest-environment jsdom */
// `.when(condition) { v in … }` on the DOM: a breakpoint is the stylesheet's (a class and a custom property per
// property), the app's own boolean and `web` are the element's own styles while they hold.

import { $r, $signal, m$foreground, m$frame, m$when, mount, SVGIcon, Text, VStack } from '../index';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STYLESHEET } from '../styles.generated';
import { variantModifiers } from '../tokens.generated';
import { VARIANT_PROPERTIES } from '../variant-properties';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

type Recorder = Parameters<Parameters<typeof m$when>[2]>[0];

describe('a breakpoint variant', () => {
  it('writes each property as a class and a custom property the stylesheet reads', () => {
    const { host, dispose } = mounted(() =>
      m$when(m$frame(VStack(Text('x')), { width: '260' }), 'lg', (v: Recorder) =>
        v.frame({ width: '640' }).padding('horizontal', 'lg').hidden(),
      ),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.style.width).toBe('260px');
    expect(e.classList.contains('bl-when')).toBe(true);
    expect(e.classList.contains('bl-v-lg-width')).toBe(true);
    expect(e.style.getPropertyValue('--bl-v-lg-width')).toBe('640px');
    expect(e.style.getPropertyValue('--bl-v-lg-padding-left')).toBe('');
    expect(e.style.getPropertyValue('--bl-v-lg-padding-top')).toBe('');
    expect(e.style.getPropertyValue('--bl-v-lg-display')).toBe('none');
    dispose();
  });

  it('has a rule for each property of each breakpoint, in a part a page keeps when it draws one', () => {
    for (const bp of ['sm', 'md', 'lg', 'xl', '2xl']) {
      expect(STYLESHEET).toContain(`/*needs:bl-when,${bp}*/`);
    }
    const lg = STYLESHEET.split('/*needs:bl-when,lg*/')[1]!.split('/*end*/')[0]!;
    expect(lg.startsWith('@media(min-width:1024px)')).toBe(true);
    for (const property of VARIANT_PROPERTIES) {
      expect(lg).toContain(
        `.bl-v-lg-${property}{${property}:var(--bl-v-lg-${property})!important}`,
      );
    }
  });

  it('shows a view the chain hid', () => {
    const { host, dispose } = mounted(() =>
      m$when(VStack(Text('x')), 'lg', (v: Recorder) => v.hidden(false)),
    );
    expect(
      (host.querySelector('.bl-v') as HTMLElement).style.getPropertyValue('--bl-v-lg-display'),
    ).toBe('flex');
    dispose();
  });
});

describe('a variant under the app’s own boolean', () => {
  it('is the element’s own styles while it holds, and gives them back when it stops', async () => {
    const [on, setOn] = $signal(false);
    const { host, dispose } = mounted(() =>
      m$when(
        m$frame(VStack(Text('x')), { width: '260' }),
        $r(() => on()),
        (v: Recorder) => v.frame({ width: '640' }).opacity('half'),
      ),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.style.width).toBe('260px');
    expect(e.style.opacity).toBe('');
    setOn(true);
    await Promise.resolve();
    expect(e.style.width).toBe('640px');
    expect(e.style.opacity).toBe('0.5');
    setOn(false);
    await Promise.resolve();
    expect(e.style.width).toBe('260px');
    expect(e.style.opacity).toBe('');
    dispose();
  });

  it('follows a value it reads', async () => {
    const [w, setW] = $signal('260');
    const { host, dispose } = mounted(() =>
      m$when(VStack(Text('x')), true, (v: Recorder) => v.frame({ width: w() })),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.style.width).toBe('260px');
    setW('360');
    await Promise.resolve();
    expect(e.style.width).toBe('360px');
    dispose();
  });
});

describe('a platform variant', () => {
  it('holds on the web and never on native', () => {
    const web = mounted(() => m$when(VStack(Text('x')), 'web', (v: Recorder) => v.opacity('half')));
    expect((web.host.querySelector('.bl-v') as HTMLElement).style.opacity).toBe('0.5');
    web.dispose();
    for (const platform of ['native', 'ios', 'android']) {
      const other = mounted(() =>
        m$when(VStack(Text('x')), platform, (v: Recorder) => v.opacity('half')),
      );
      expect((other.host.querySelector('.bl-v') as HTMLElement).style.opacity).toBe('');
      other.dispose();
    }
  });
});

describe('a state variant', () => {
  it('writes each property as a class and a custom property under the state’s own name', () => {
    const { host, dispose } = mounted(() =>
      m$when(VStack(Text('x')), 'hovered', (v: Recorder) =>
        v.background('popover').ring('primary', 'thick'),
      ),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.classList.contains('bl-when')).toBe(true);
    expect(e.classList.contains('bl-v-hovered-background-color')).toBe(true);
    expect(e.style.getPropertyValue('--bl-v-hovered-background-color')).toContain('popover');
    expect(e.classList.contains('bl-v-hovered-box-shadow')).toBe(true);
    expect(e.style.getPropertyValue('--bl-v-hovered-box-shadow')).toMatch(/^0 0 0 2px /);
    // The state is the stylesheet's: the element's own styles are untouched.
    expect(e.style.backgroundColor).toBe('');
    expect(e.style.boxShadow).toBe('');
    dispose();
  });

  it('has a part per state, with the state’s own selector', () => {
    const part = (state: string) =>
      // The generator ends each top-level rule on its own line (`minify`); the part is read as one run.
      STYLESHEET.split(`/*needs:bl-when,${state}*/`)[1]!.split('/*end*/')[0]!.replace(/\}\n/g, '}');
    expect(part('hovered').startsWith('@media(hover:hover)')).toBe(true);
    expect(part('hovered')).toContain(
      '.bl-v-hovered-background-color:hover{background-color:var(--bl-v-hovered-background-color)!important}',
    );
    expect(part('focused')).toContain(
      '.bl-v-focused-box-shadow:focus-visible{box-shadow:var(--bl-v-focused-box-shadow)!important}',
    );
    expect(part('pressed')).toContain('.bl-v-pressed-opacity:active{');
    // The scheme in scope, as `color-scheme` cascades: a view's own scheme (`data-bloom-scheme`) is an `@scope` that stops at the next view with one, so
    // the nearest wins; the page's forced mode, else the system's preference, holds only where no view says otherwise.
    const dark = part('dark');
    expect(dark).toContain('.bl-v-dark-color{color:var(--bl-v-dark-color)!important}');
    expect(dark).toContain(
      '@media(prefers-color-scheme:dark){@scope(:root:not([data-theme=light],',
    );
    expect(dark).toContain('[data-bloom-scheme]))to ([data-bloom-scheme]){');
    expect(dark).toMatch(
      /@scope\(:root:is\(\[data-theme=dark\][^)]*\):not\(\[data-bloom-scheme\]\)\)to \(\[data-bloom-scheme\]\)\{/,
    );
    expect(dark).toContain('@scope([data-bloom-scheme=dark])to ([data-bloom-scheme]){');
    // Every rule is inside a scope with that limit: none is keyed on the page alone, which a light-scoped view in a dark app would take.
    expect(
      dark.replace(
        /@scope\([^{]*\)to \(\[data-bloom-scheme\]\)\{(\.bl-v-dark-[\w-]+\{[^}]*\})+\}/g,
        '',
      ),
    ).toBe('@media(prefers-color-scheme:dark){}');
  });

  it('sets the scheme’s colour on an SVG mark itself, so it outranks the mark’s own colour', () => {
    const { host, dispose } = mounted(() =>
      m$when(m$foreground(SVGIcon('M0 0h1v1z', '0 0 1 1'), 'foreground'), 'dark', (v: Recorder) =>
        v.foreground('tertiary'),
      ),
    );
    const mark = host.querySelector('svg') as SVGSVGElement;
    // No wrapper: a wrapper's colour would lose to the mark's own `color`.
    expect(host.querySelector('.bl-v')).toBeNull();
    expect(mark.classList.contains('bl-when')).toBe(true);
    expect(mark.classList.contains('bl-v-dark-color')).toBe(true);
    expect(mark.style.getPropertyValue('--bl-v-dark-color')).toContain('tertiary');
    expect(mark.style.color).toContain('foreground');
    dispose();
  });
});

describe('the recorder', () => {
  // A call of each modifier of the spec's list as the compiler writes it in a variant (`v.font("48")`).
  const SAMPLES: Record<string, unknown[]> = {
    padding: ['horizontal', 'lg'],
    frame: [{ width: '260', maxHeight: '384' }],
    background: ['popover'],
    border: ['border', 'thin', 'top'],
    ring: ['primary', 'thick'],
    corner: ['lg'],
    opacity: ['half'],
    shadow: ['m'],
    foreground: ['muted'],
    font: ['48'],
    weight: ['semibold'],
    leading: ['48px'],
    spacing: ['md'],
    horizontalSpacing: ['md'],
    verticalSpacing: ['md'],
    childSpacing: ['horizontal', 'md'],
    align: ['center'],
    justify: ['between'],
    wrap: [true],
    axis: ['vertical'],
    grow: [],
    shrink: ['never'],
    alignSelf: ['center'],
    position: [{ top: 'md', leading: 'md' }],
    zIndex: ['raised'],
    hidden: [],
    basis: ['1/2'],
    flex: ['1'],
    margin: ['top', 'md'],
    allowsHitTesting: [false],
    scale: ['swell'],
    offset: [{ x: 'xs', y: 'xs' }],
    rotation: ['quarter'],
    when: [true, (w: Recorder) => w.opacity('half')],
  };
  // The DOM draws neither on a chain: the compiler refuses them in a web build (B0960).
  const NOT_DRAWN = ['childSpacing', 'shadow'];

  it('is made from the spec’s list', () => {
    const spec = JSON.parse(
      readFileSync(join(__dirname, '../../../../compiler/spec/language.json'), 'utf8'),
    );
    expect([...variantModifiers]).toEqual(spec.variants.modifiers);
    expect(Object.keys(SAMPLES).sort()).toEqual([...variantModifiers].sort());
  });

  it('records every modifier of the list, each property one the stylesheet has a rule for', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    for (const name of variantModifiers) {
      let css: Record<string, string | undefined> = {};
      const { dispose } = mounted(() =>
        m$when(VStack(Text('x')), true, (v: Recorder) => {
          const method = v[name] as (...args: unknown[]) => Recorder;
          expect(typeof method).toBe('function');
          const out = method.apply(v, SAMPLES[name]!);
          expect(out).toBe(v);
          css = v.css;
        }),
      );
      dispose();
      const written = Object.keys(css);
      if (NOT_DRAWN.includes(name)) {
        expect(written).toEqual([]);
        continue;
      }
      expect({ name, written: written.length > 0 }).toEqual({ name, written: true });
      for (const property of written)
        expect({ name, property, ruled: VARIANT_PROPERTIES.includes(property) }).toEqual({
          name,
          property,
          ruled: true,
        });
    }
    warn.mockRestore();
  });

  it('records a size, its line height and its texts’ under a breakpoint (WelcomeHome’s headline)', () => {
    const { host, dispose } = mounted(() =>
      m$when(Text('Hi'), 'md', (v: Recorder) => v.font('48').leading('48px')),
    );
    const e = host.querySelector('.bl-when') as HTMLElement;
    expect(e.classList.contains('bl-v-md-font-size')).toBe(true);
    expect(e.style.getPropertyValue('--bl-v-md-font-size')).toBe('48px');
    expect(e.style.getPropertyValue('--bl-v-md---bl-text-size')).toBe('48px');
    expect(e.style.getPropertyValue('--bl-v-md-line-height')).toBe('48px');
    const md = STYLESHEET.split('/*needs:bl-when,md*/')[1]!.split('/*end*/')[0]!;
    expect(md).toContain('.bl-v-md-font-size{font-size:var(--bl-v-md-font-size)!important}');
    expect(md).toContain(
      '.bl-v-md---bl-text-size{--bl-text-size:var(--bl-v-md---bl-text-size)!important}',
    );
    dispose();
  });

  it('holds a variant inside a variant while both do, and warns for a live one it cannot draw', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { host, dispose } = mounted(() =>
      m$when(VStack(Text('x')), 'lg', (v: Recorder) =>
        v
          .when(true, (w: Recorder) => w.opacity('half'))
          .when(false, (w: Recorder) => w.hidden())
          .when('hovered', (w: Recorder) => w.background('popover')),
      ),
    );
    const e = host.querySelector('.bl-v') as HTMLElement;
    expect(e.style.getPropertyValue('--bl-v-lg-opacity')).toBe('0.5');
    expect(e.style.getPropertyValue('--bl-v-lg-display')).toBe('');
    expect(e.style.getPropertyValue('--bl-v-lg-background-color')).toBe('');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('.when(.hovered) inside a variant'));
    warn.mockRestore();
    dispose();
  });
});
