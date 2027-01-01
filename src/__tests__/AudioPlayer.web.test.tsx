/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { MiniPlayer } from '../audio-player';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const buttons = () => Array.from(container.querySelectorAll<HTMLElement>('button,[role="button"]'));
const labels = () => buttons().map((element) => element.getAttribute('aria-label'));

it('separates the expandable title, playback and optional next actions', () => {
  const expand = jest.fn();
  const toggle = jest.fn();
  const next = jest.fn();
  act(() =>
    root.render(
      <BloomThemeProvider mode="dark">
        <MiniPlayer
          title="Item"
          subtitle="Artist"
          artwork="cover.png"
          playing
          onExpand={expand}
          onPlayPause={toggle}
          onNext={next}
          nextLabel="Siguiente"
        />
      </BloomThemeProvider>,
    ),
  );
  expect(labels()).toEqual(['Item, Artist', 'Pause Item', 'Siguiente']);
  for (const button of buttons()) act(() => button.click());
  for (const fn of [expand, toggle, next]) expect(fn).toHaveBeenCalledTimes(1);
  act(() =>
    root.render(
      <BloomThemeProvider mode="light">
        <MiniPlayer title="Item" playing={false} onPlayPause={toggle} />
      </BloomThemeProvider>,
    ),
  );
  expect(labels()).toEqual(['Play Item']);
});

it('exposes one busy, cancellable preview control and honors custom labels', () => {
  const toggle = jest.fn();
  act(() =>
    root.render(
      <BloomThemeProvider mode="light">
        <MiniPlayer
          layout="inline"
          title="Item"
          subtitle="Artist"
          playing={false}
          loading
          pauseLabel="Pausar"
          onPlayPause={toggle}
        />
      </BloomThemeProvider>,
    ),
  );
  expect(labels()).toEqual(['Pausar Item, Artist']);
  const [control] = buttons();
  if (!control) throw new Error('Missing preview button');
  expect(control.getAttribute('aria-busy')).toBe('true');
  expect(control.querySelector('button,[role="button"]')).toBeNull();
  act(() => control.click());
  expect(toggle).toHaveBeenCalledTimes(1);
});
