/** @jest-environment jsdom */
// `@Environment(\.colorScheme)` on the DOM (`environment.ts`' `$colorScheme`): the scheme of the nearest `.colorScope(…)` that names
// one (the compiler provides it as `environmentValues.colorScheme`), else the page's `prefers-color-scheme`, a getter that follows both.
// A scope of none keeps the scheme above it.

import {
  $colorScheme,
  type Child,
  $provide,
  $r,
  $signal,
  environmentValues,
  mount,
  Text,
  VStack,
} from '../index';

type Listener = (event: { matches: boolean }) => void;

const listeners: Listener[] = [];
const query = {
  matches: false,
  addEventListener: (_: string, listener: Listener) => listeners.push(listener),
};
const asked: string[] = [];
window.matchMedia = ((q: string) => {
  asked.push(q);
  return query;
}) as never;

const flush = () => new Promise((r) => setTimeout(r, 0));

/** What `$colorScheme()` reads where `build` draws, through a text that shows it. */
function drawn(build: (text: () => Child) => unknown): {
  host: HTMLElement;
  dispose: () => void;
} {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount((() => build(() => Text($colorScheme()))) as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

test('with no scope the scheme is the system’s, and follows it', async () => {
  const { host, dispose } = drawn((text) => text());
  expect(host.textContent).toBe('light');
  for (const listener of listeners) listener({ matches: true });
  await flush();
  expect(host.textContent).toBe('dark');
  for (const listener of listeners) listener({ matches: false });
  await flush();
  expect(host.textContent).toBe('light');
  // One query for the page.
  expect(asked).toEqual(['(prefers-color-scheme: dark)']);
  dispose();
});

test('the nearest scope that names a scheme wins, and none keeps the one above', async () => {
  const [chosen, setChosen] = $signal<'light' | 'dark' | undefined>(undefined);
  const scheme = environmentValues.colorScheme;
  const { host, dispose } = drawn((text) =>
    $provide([[scheme, $r(chosen)]], () =>
      VStack(
        text(),
        $provide([[scheme, 'dark']], () => text()),
        $provide([[scheme, undefined]], () => text()),
      ),
    ),
  );
  const shown = () => Array.from(host.querySelectorAll('.bl-text'), (t) => t.textContent);
  // The app's root names none (the person chose the system's): the system's, light.
  expect(shown()).toEqual(['light', 'dark', 'light']);
  setChosen('dark');
  await flush();
  expect(shown()).toEqual(['dark', 'dark', 'dark']);
  setChosen('light');
  await flush();
  expect(shown()).toEqual(['light', 'dark', 'light']);
  dispose();
});
