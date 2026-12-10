/** @jest-environment jsdom */
// A callback the compiler hands as a getter of it (`$r(() => props.onEnd)`: a handler that reads state) is called through: the node
// calls the function the getter gives, never the getter alone (which only returned the function, so a list never loaded its next page).

import {
  $r,
  $signal,
  Dialog,
  m$onEndReached,
  m$onLinkPress,
  m$onSubmit,
  m$presented,
  m$scrollable,
  mount,
  InlineMarkdown,
  Text,
  TextField,
  VirtualList,
  VStack,
} from '../index';
import { callback } from '../reactive';

const flush = () => Promise.resolve();

describe('callback()', () => {
  it('calls the function a getter gives when it is called, and keeps a plain function or none as it is', () => {
    const seen: string[] = [];
    const [which, setWhich] = $signal<(text: string) => void>((t) => seen.push(`a:${t}`));
    const run = callback($r(() => which()) as unknown as (text: string) => void);
    run?.('1');
    setWhich((t) => seen.push(`b:${t}`));
    run?.('2');
    expect(seen).toEqual(['a:1', 'b:2']);
    const plain = (t: string) => seen.push(t);
    expect(callback(plain)).toBe(plain);
    expect(callback(undefined)).toBeUndefined();
    expect(callback(null)).toBeUndefined();
  });
});

describe('a callback given as a getter', () => {
  it('loads the next page of a VirtualList (`.onEndReached`)', async () => {
    const [items, setItems] = $signal(['a', 'b']);
    const more = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$onEndReached(
          VirtualList(items, ({ item }) => Text(item)),
          $r(() => more) as unknown as () => unknown,
        )) as never,
      host,
    );
    await flush();
    // jsdom lays nothing out: the list is at its end at once.
    expect(more).toHaveBeenCalledTimes(1);
    setItems(['a', 'b', 'c']);
    await flush();
    document.dispatchEvent(new Event('scroll'));
    expect(more).toHaveBeenCalledTimes(2);
    dispose();
    host.remove();
  });

  it('submits a text field (`.onSubmit`)', () => {
    const submit = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const [text, setText] = $signal('hello');
    const dispose = mount(
      (() =>
        m$onSubmit(
          TextField('Say', [text, setText]),
          $r(() => submit) as unknown as () => unknown,
        )) as never,
      host,
    );
    const input = host.querySelector('input') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(submit).toHaveBeenCalledTimes(1);
    dispose();
    host.remove();
  });

  it('opens a markdown link (`.onLinkPress`)', () => {
    const open = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$onLinkPress(
          InlineMarkdown('see [docs](https://oxy.so/docs)'),
          $r(() => open) as unknown as (url: string) => unknown,
        )) as never,
      host,
    );
    const link = host.querySelector('a') as HTMLAnchorElement;
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(open).toHaveBeenCalledWith('https://oxy.so/docs');
    dispose();
    host.remove();
  });
});

describe('Dialog .scrollable()', () => {
  it('is the dialog’s own: its body scrolls what is taller than it, and `false` cuts it at the edge', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const [open, setOpen] = $signal(true);
    const [scrolls, setScrolls] = $signal(true);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$presented(
          m$scrollable(
            Dialog(VStack(Text('Sign in'))),
            $r(() => scrolls()),
          ),
          [open, (v: boolean) => setOpen(v)] as const,
        )) as never,
      host,
    );
    await flush();
    const body = document.querySelector<HTMLElement>('.bl-dialog-body')!;
    expect(body.style.overflowY).toBe('');
    setScrolls(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(body.style.overflowY).toBe('hidden');
    expect(warn.mock.calls.some(([message]) => String(message).includes('.scrollable()'))).toBe(
      false,
    );
    warn.mockRestore();
    dispose();
    host.remove();
  });
});
