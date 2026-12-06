/** @jest-environment jsdom */
// `.when(condition) { v in … }` on the DOM: a breakpoint is the stylesheet's (a class and a custom property per
// property), the app's own boolean and `web` are the element's own styles while they hold.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $r, $signal, m$frame, m$when, mount, Text, VStack } from '../index';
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
