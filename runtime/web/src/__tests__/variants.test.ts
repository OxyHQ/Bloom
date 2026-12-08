/** @jest-environment jsdom */
// `.when(condition) { v in … }` on the DOM: a breakpoint is the stylesheet's (a class and a custom property per
// property), the app's own boolean and `web` are the element's own styles while they hold.

import { $r, $signal, m$foreground, m$frame, m$when, mount, SVGIcon, Text, VStack } from '../index';
import { STYLESHEET } from '../styles.generated';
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
      STYLESHEET.split(`/*needs:bl-when,${state}*/`)[1]!.split('/*end*/')[0]!;
    expect(part('hovered').startsWith('@media(hover:hover)')).toBe(true);
    expect(part('hovered')).toContain(
      '.bl-v-hovered-background-color:hover{background-color:var(--bl-v-hovered-background-color)!important}',
    );
    expect(part('focused')).toContain(
      '.bl-v-focused-box-shadow:focus-visible{box-shadow:var(--bl-v-focused-box-shadow)!important}',
    );
    expect(part('pressed')).toContain('.bl-v-pressed-opacity:active{');
    // The scheme: the system's preference unless a mode is forced, as the theme's paints are.
    expect(part('dark')).toContain('@media(prefers-color-scheme:dark)');
    expect(part('dark')).toContain('.bl-v-dark-color{color:var(--bl-v-dark-color)!important}');
    expect(part('dark')).toContain('[data-theme=dark]');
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
