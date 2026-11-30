// The `expo-video` shim of a Bloom Android build (crates/bloomc/src/android/shims/expo-video.js)
// over a stand-in for Bloom's native player module: `useVideoPlayer` under Strict Mode.
import * as React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const live = new Set<number>();
const native = {
  create: (id: number) => live.add(id),
  release: (id: number) => live.delete(id),
  play: jest.fn(),
  pause: jest.fn(),
  onStatus: () => {},
  onPlaying: () => {},
  onTime: () => {},
  onEnd: () => {},
  onSource: () => {},
};

jest.mock('react-native', () => ({
  Image: { resolveAssetSource: () => null },
  TurboModuleRegistry: { get: () => native },
}));

const { useVideoPlayer } = require('../crates/bloomc/src/android/shims/expo-video.js') as {
  useVideoPlayer(source: string): { _id: number; _released: boolean; play(): void };
};

/** The players each render returned, latest last. */
const seen: { _id: number; _released: boolean }[] = [];

function Screen({ uri }: { uri: string }) {
  seen.push(useVideoPlayer(uri));
  return null;
}

beforeEach(() => {
  live.clear();
  seen.length = 0;
});

test('the player Strict Mode mounts twice is a live one, and the only one', () => {
  let root: TestRenderer.ReactTestRenderer | undefined;
  act(() => {
    root = TestRenderer.create(
      <React.StrictMode>
        <Screen uri="https://example.com/a.mp4" />
      </React.StrictMode>,
    );
  });
  const shown = seen[seen.length - 1];
  expect(shown?._released).toBe(false);
  expect([...live]).toEqual([shown?._id]);
  act(() => root?.unmount());
  expect(live.size).toBe(0);
});

test('a new source makes a new player and releases the old one', () => {
  let root: TestRenderer.ReactTestRenderer | undefined;
  act(() => {
    root = TestRenderer.create(<Screen uri="https://example.com/a.mp4" />);
  });
  const first = seen[seen.length - 1]?._id;
  act(() => root?.update(<Screen uri="https://example.com/b.mp4" />));
  const second = seen[seen.length - 1]?._id;
  expect(second).not.toBe(first);
  expect([...live]).toEqual([second]);
  act(() => root?.unmount());
  expect(live.size).toBe(0);
});
