/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createPlaybackSession, useVideoPreview, VideoPlaybackProvider } from '../video-playback';

jest.mock('../screen/use-screen-visible', () => ({ useScreenVisible: () => true }));
jest.mock('../preferences/use-media-autoplay', () => ({ useMediaAutoplay: () => true }));
jest.mock('../hooks/use-prefers-reduced-motion', () => ({ usePrefersReducedMotion: () => false }));
jest.mock('../styles/platform', () => ({ IS_WEB: true }));

const session = createPlaybackSession();
let host: HTMLDivElement;
let root: Root;
const intents = new Map<string, ReturnType<typeof useVideoPreview>>();
function Card({ id }: { id: string }) {
  const result = useVideoPreview(id);
  intents.set(id, result);
  return <span>{result.previewing ? id : ''}</span>;
}
function mount(first = 'a', autoplay = true) {
  act(() =>
    root.render(
      <VideoPlaybackProvider session={session} autoplay={autoplay}>
        <Card id={first} />
        <Card id="b" />
      </VideoPlaybackProvider>,
    ),
  );
}
function enter(id: string, pointerType = 'mouse') {
  act(() =>
    intents.get(id)?.triggerProps?.onPointerEnter?.({ nativeEvent: { pointerType } } as never),
  );
}
function advance(ms = 350) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}
beforeEach(() => {
  jest.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
  mount();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  intents.clear();
  jest.useRealTimers();
});

it('ignores touch, brief visits and a delayed callback for a recycled card', () => {
  enter('a', 'touch');
  advance();
  expect(host.textContent).toBe('');
  enter('a');
  advance(349);
  act(() => intents.get('a')?.triggerProps?.onPointerLeave?.({} as never));
  advance();
  expect(host.textContent).toBe('');
  enter('a');
  mount('reused');
  advance();
  expect(host.textContent).toBe('');
});

it('retains only the last preview, stops on window blur and honors disabled autoplay', () => {
  enter('a');
  advance();
  expect(host.textContent).toBe('a');
  enter('b');
  advance();
  expect(host.textContent).toBe('b');
  act(() => {
    window.dispatchEvent(new Event('blur'));
  });
  expect(host.textContent).toBe('');
  mount('a', false);
  expect(intents.get('a')?.triggerProps).toBeUndefined();
});

it('prioritizes explicit playback, without resurrecting an old hover on release', () => {
  enter('a');
  advance();
  const pause = jest.fn();
  const foreground = {};
  let release: () => void = () => {};
  act(() => {
    release = session.claim(foreground, pause);
  });
  expect(host.textContent).toBe('');
  enter('b');
  advance();
  expect(host.textContent).toBe('');
  expect(pause).not.toHaveBeenCalled();
  release();
  advance();
  expect(host.textContent).toBe('');
  enter('b');
  advance();
  expect(host.textContent).toBe('b');
});

it('keeps the preview while tabbing to sound and stops on leaving the card', () => {
  const link = document.createElement('a');
  const button = document.createElement('button');
  const card = document.createElement('div');
  card.append(link, button);
  document.body.append(card);
  link.tabIndex = 0;
  link.focus();
  const trigger = () => intents.get('a')?.triggerProps;
  act(() => trigger()?.onFocus?.({ target: link } as never));
  advance();
  expect(host.textContent).toBe('a');
  act(() => trigger()?.onBlur?.({ currentTarget: card, relatedTarget: button } as never));
  expect(host.textContent).toBe('a');
  act(() => trigger()?.onBlur?.({ currentTarget: card, relatedTarget: host } as never));
  expect(host.textContent).toBe('');
});
