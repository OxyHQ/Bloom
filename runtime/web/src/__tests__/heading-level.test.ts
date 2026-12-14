/** @jest-environment jsdom */
// `.headingLevel(n)` on any view is a heading for assistive technology and nothing it draws, and a modifier a node does not
// take warns once for its kind, never once a build: a view built again and again cannot flood the console.

import {
  $provide,
  $r,
  $signal,
  defineEnvironment,
  m$count,
  m$headingLevel,
  mount,
  Text,
  TopToolbar,
  VStack,
} from '../index';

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

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('.headingLevel', () => {
  it('makes a text a heading of that level, with nothing drawn differently', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { host, dispose } = mounted(() => m$headingLevel(Text('Clips'), 2));
    const text = host.querySelector('.bl-text') as HTMLElement;
    expect(text.getAttribute('role')).toBe('heading');
    expect(text.getAttribute('aria-level')).toBe('2');
    expect(text.getAttribute('style') ?? '').toBe('');
    // A role alone, unless the app asks for the page's own elements (below).
    expect(text.innerHTML).toBe('Clips');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    dispose();
  });

  it("draws the page's own element too under headingElements, and keeps it as its words and level change", async () => {
    const [words, setWords] = $signal('Home');
    const [level, setLevel] = $signal<number | undefined>(1);
    const { host, dispose } = mounted(() =>
      $provide([[defineEnvironment('headingElements', false), true]], () =>
        m$headingLevel(Text($r(words)), $r(level)),
      ),
    );
    const text = host.querySelector('.bl-text') as HTMLElement;
    setWords('Inicio');
    await flush();
    expect(text.innerHTML).toBe('<h1 class="bl-text-heading" role="presentation">Inicio</h1>');
    setLevel(undefined);
    await flush();
    expect(text.innerHTML).toBe('Inicio');
    dispose();
  });

  it('follows a level that changes, and none takes it off', async () => {
    const [level, setLevel] = $signal<number | undefined>(3);
    const { host, dispose } = mounted(() => m$headingLevel(VStack(Text('Section')), $r(level)));
    const stack = host.firstElementChild as HTMLElement;
    expect(stack.getAttribute('aria-level')).toBe('3');
    setLevel(1);
    await flush();
    expect(stack.getAttribute('aria-level')).toBe('1');
    setLevel(undefined);
    await flush();
    expect(stack.hasAttribute('aria-level')).toBe(false);
    expect(stack.hasAttribute('role')).toBe(false);
    dispose();
  });

  it("is a top toolbar's title's own level, as before", () => {
    const { host, dispose } = mounted(() => m$headingLevel(TopToolbar('Conversation'), 2));
    const toolbar = host.querySelector('.bl-top-toolbar') as HTMLElement;
    expect(toolbar.getAttribute('role')).not.toBe('heading');
    expect(toolbar.querySelector('[aria-level="2"]')).not.toBeNull();
    dispose();
  });
});

describe('a modifier a node does not take', () => {
  it('warns once for its kind, however often the view is built again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const [tick, setTick] = $signal(0);
    // A region built again on each tick, as a list's header built from what it reads.
    const { dispose } = mounted(() => VStack($r(() => m$count(Text(`built ${tick()}`), 1))));
    for (let i = 1; i <= 20; i++) {
      setTick(i);
      await flush();
    }
    const calls = warn.mock.calls.filter(([message]) =>
      String(message).includes('.count() does nothing'),
    );
    expect(calls).toHaveLength(1);
    warn.mockRestore();
    dispose();
  });
});
