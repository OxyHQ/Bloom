/** @jest-environment jsdom */
// `Kbd` on the DOM: a shortcut's hint, each chord on a pill, written as the platform writes it.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $r, $signal, Kbd, m$size, mount } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function setPlatform(value: string): void {
  Object.defineProperty(window.navigator, 'platform', { value, configurable: true });
  Object.defineProperty(window.navigator, 'userAgentData', { value: undefined, configurable: true });
}

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host;
}

const keys = (page: HTMLElement) => [...page.querySelectorAll('kbd')].map((key) => key.textContent);

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('Kbd', () => {
  it('writes a chord as the platform does', () => {
    setPlatform('MacIntel');
    expect(keys(draw(() => Kbd('Mod+Shift+K')))).toEqual(['⇧⌘K']);
    dispose?.();
    host.remove();
    setPlatform('Linux x86_64');
    expect(keys(draw(() => Kbd('Mod+Shift+K')))).toEqual(['Ctrl+Shift+K']);
  });

  it('draws a pill for each step of a sequence, with `then` between them', () => {
    setPlatform('Linux x86_64');
    const page = draw(() => Kbd('g h'));
    expect(keys(page)).toEqual(['G', 'H']);
    expect(page.querySelector('.bl-kbd-then')?.textContent).toBe('then');
  });

  it('draws a text that is no chord as it is', () => {
    const page = draw(() => Kbd('Page Up'));
    expect(keys(page)).toEqual(['Page Up']);
  });

  it('follows its text, and steps down a size on request', async () => {
    setPlatform('Linux x86_64');
    const [text, setText] = $signal('n');
    const page = draw(() =>
      m$size(
        Kbd($r(() => text())),
        'sm',
      ),
    );
    expect(keys(page)).toEqual(['N']);
    setText('Mod+N');
    await settle();
    expect(keys(page)).toEqual(['Ctrl+N']);
    const group = page.querySelector('.bl-kbd-group')!;
    expect(group.classList.contains('bl-kbd-sm')).toBe(true);
    expect(group.classList.contains('bl-kbd-md')).toBe(false);
  });
});
