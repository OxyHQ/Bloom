/** @jest-environment jsdom */
// `WebContent` on the DOM (`stdlib/Bloom/web-content.ts`): a sandboxed frame of an `https:` page only, its features for the
// page's origin only, posts held until the page loads and sent at its origin (never `*`), and only the frame's own messages
// from an allowed origin heard, and only when the program listens.

jest.mock('@oxy.so/bloom-language/dom', () => ({ $effect: () => {} }), { virtual: true });

import {
  allowOf,
  contentOrigin,
  sandboxOf,
  webContentChannel,
  webContentPost,
  webContentSurface,
} from '../../../../stdlib/Bloom/web-content';

afterEach(() => {
  document.body.innerHTML = '';
});

function mount(
  url: string,
  options: {
    origins?: string[];
    permissions?: string[];
    listens?: boolean;
    appPage?: boolean;
  } = {},
) {
  const channel = webContentChannel();
  const heard: [string, string][] = [];
  let loads = 0;
  const box = webContentSurface(
    channel,
    url,
    options.origins ?? [],
    options.permissions ?? [],
    'Card details',
    options.listens ?? true,
    options.appPage ?? false,
    '',
    (origin, json) => heard.push([origin, json]),
    () => {
      loads += 1;
    },
  ) as HTMLElement;
  document.body.appendChild(box);
  const frame = box.querySelector('iframe') as HTMLIFrameElement | null;
  return { channel, box, frame, heard, loads: () => loads };
}

function message(source: Window | null, origin: string, data: unknown) {
  window.dispatchEvent(new MessageEvent('message', { source, origin, data }));
}

test('only https (and this machine over http) is loaded', () => {
  expect(contentOrigin('https://js.provider.com/fields?x=1')).toBe('https://js.provider.com');
  expect(contentOrigin('http://localhost:5173/x')).toBe('http://localhost:5173');
  expect(contentOrigin('http://provider.com/')).toBeUndefined();
  expect(contentOrigin('javascript:alert(1)')).toBeUndefined();
  expect(contentOrigin('data:text/html,<p>x</p>')).toBeUndefined();
  expect(mount('http://provider.com/').frame).toBeNull();
});

test('the frame is sandboxed, its features scoped to the page, its title read aloud', () => {
  const { frame } = mount('https://js.provider.com/fields', {
    permissions: ['payment', 'top-navigation'],
  });
  expect(frame).not.toBeNull();
  const sandbox = (frame?.getAttribute('sandbox') ?? '').split(' ');
  expect(sandbox).toEqual(
    expect.arrayContaining([
      'allow-scripts',
      'allow-forms',
      'allow-same-origin',
      'allow-top-navigation-by-user-activation',
    ]),
  );
  expect(sandbox).not.toContain('allow-top-navigation');
  expect(frame?.getAttribute('allow')).toBe('payment https://js.provider.com');
  expect(frame?.title).toBe('Card details');
  expect(frame?.getAttribute('src')).toBe('https://js.provider.com/fields');
  expect(frame?.hasAttribute('srcdoc')).toBe(false);
});

test('the box grows into the view’s frame, and the frame fills the box', () => {
  const { box, frame } = mount('https://js.provider.com/fields');
  expect(box.style.flex).toBe('1 1 auto');
  expect(box.style.alignSelf).toBe('stretch');
  expect(frame?.style.flex).toBe('1 1 auto');
  expect(frame?.style.height).toBe('100%');
});

test('a frame of the app’s own origin never keeps it (scripts could lift the sandbox)', () => {
  expect(sandboxOf('https://app.example', 'https://app.example', [])).not.toContain(
    'allow-same-origin',
  );
  expect(sandboxOf('https://js.provider.com', 'https://app.example', [])).toContain(
    'allow-same-origin',
  );
  expect(sandboxOf('https://js.provider.com', 'https://app.example', [])).not.toContain(
    'allow-top-navigation',
  );
  expect(allowOf('https://p.com', ['payment', 'top-navigation', 'camera'])).toBe(
    'payment https://p.com',
  );
  expect(allowOf('https://p.com', ['autoplay', 'encrypted-media', 'picture-in-picture'])).toBe(
    'autoplay https://p.com; encrypted-media https://p.com; picture-in-picture https://p.com',
  );
});

test('a page the app says is its own keeps the app’s origin, and only that one', () => {
  expect(sandboxOf('https://app.example', 'https://app.example', [], true)).toContain(
    'allow-same-origin',
  );
  expect(sandboxOf('https://app.example', 'https://app.example', [], true)).not.toContain(
    'allow-top-navigation',
  );
  // jsdom's page is http://localhost: its own page is framed with that origin, and its messages are heard from it.
  const { frame, heard } = mount('http://localhost/card-fields/', { appPage: true });
  expect((frame?.getAttribute('sandbox') ?? '').split(' ')).toContain('allow-same-origin');
  message(frame?.contentWindow ?? null, 'http://localhost', { type: 'hello' });
  expect(heard).toEqual([['http://localhost', '{"type":"hello"}']]);
  const opaque = mount('http://localhost/card-fields/');
  expect((opaque.frame?.getAttribute('sandbox') ?? '').split(' ')).not.toContain(
    'allow-same-origin',
  );
});

test('a post waits for the page and is sent at its origin only', () => {
  const { channel, frame, loads } = mount('https://js.provider.com/fields');
  const target = frame?.contentWindow as Window;
  const posted: [unknown, string][] = [];
  target.postMessage = ((data: unknown, origin: string) =>
    posted.push([data, origin])) as typeof target.postMessage;
  expect(webContentPost(channel, '{"type":"confirm"}')).toBe(true);
  expect(posted).toEqual([]);
  frame?.dispatchEvent(new Event('load'));
  expect(loads()).toBe(1);
  // The line's own `connect` (a page written for Android's port, where there is a `MessageChannel`), then what waited.
  const own = posted.filter(([data]) => data !== '{"bloom":"connect"}');
  expect(posted.every(([, origin]) => origin === 'https://js.provider.com')).toBe(true);
  expect(own).toEqual([[{ type: 'confirm' }, 'https://js.provider.com']]);
  webContentPost(channel, '{"type":"again"}');
  expect(posted[posted.length - 1]).toEqual([{ type: 'again' }, 'https://js.provider.com']);
});

test('only the frame’s own messages from an allowed origin are heard', () => {
  const { frame, heard } = mount('https://js.provider.com/fields');
  message(frame?.contentWindow ?? null, 'https://js.provider.com', { type: 'resize', height: 240 });
  message(frame?.contentWindow ?? null, 'https://evil.example', { type: 'resize', height: 1 });
  message(window, 'https://js.provider.com', { type: 'resize', height: 2 });
  expect(heard).toEqual([['https://js.provider.com', '{"type":"resize","height":240}']]);
});

test('another origin is heard once allowed, and nothing is heard when the program does not listen', () => {
  const allowed = mount('https://checkout.example/fields', {
    origins: ['https://js.provider.com'],
  });
  message(allowed.frame?.contentWindow ?? null, 'https://js.provider.com', 'ready');
  message(allowed.frame?.contentWindow ?? null, 'https://checkout.example', 'own');
  expect(allowed.heard).toEqual([['https://js.provider.com', '"ready"']]);
  const deaf = mount('https://js.provider.com/fields', { listens: false });
  message(deaf.frame?.contentWindow ?? null, 'https://js.provider.com', 'hello');
  expect(deaf.heard).toEqual([]);
});
