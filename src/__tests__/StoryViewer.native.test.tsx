import type { ReactNode } from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { StoryGestureContext, useStoryGestures } from '../chat-people/story-gestures';
import { STORY_SLOP } from '../chat-people/story-stage';
import { StoryViewer, useStoryViewerInsets } from '../chat-people';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

function Insets() {
  const { top, bottom } = useStoryViewerInsets();
  return <Text>{`${top}:${bottom}`}</Text>;
}

function viewer(paused = false) {
  const pause = jest.fn();
  const next = jest.fn();
  const ui = render(
    <BloomThemeProvider mode="dark">
      <Insets />
      <StoryViewer
        testID="story"
        stories={[{ id: 'one' }]}
        index={0}
        name="Ada"
        time="2 min"
        overlay={<Insets />}
        paused={paused}
        onPauseChange={pause}
        onNext={next}
        progress={0.4}
        onLike={() => {}}
      />
    </BloomThemeProvider>,
  );
  return { pause, next, ui };
}

it('publishes the measured header and composer only to the active story', () => {
  const { ui } = viewer();
  fireEvent(ui.getByTestId('story-free-area'), 'layout', {
    nativeEvent: { layout: { y: 84, width: 320, height: 450 } },
  });
  const viewport = ui.getByTestId('story-composer-scroll');
  fireEvent(viewport, 'layout', { nativeEvent: { layout: { height: 74, width: 320 } } });
  expect(ui.getByText('84:74')).toBeTruthy();
  expect(ui.getByText('0:0')).toBeTruthy();
  fireEvent(viewport, 'layout', { nativeEvent: { layout: { height: 126, width: 320 } } });
  expect(ui.getByText('84:126')).toBeTruthy();
});

it.each([true, false])('leaves a pre-existing pause alone after a hold (paused = %s)', (paused) => {
  const { ui, pause, next } = viewer(paused);
  const button = ui.getByTestId('story-next');
  fireEvent(button, 'longPress');
  fireEvent(button, 'pressOut');
  expect(pause.mock.calls).toEqual(paused ? [] : [[true], [false]]);
  expect(next).not.toHaveBeenCalled();
});

function session(paused = false) {
  const changes = jest.fn();
  const pan = Gesture.Pan();
  const { result, rerender } = renderHook(
    (current: boolean) => useStoryGestures(current, changes),
    {
      initialProps: paused,
      wrapper: ({ children }: { children: ReactNode }) => (
        <StoryGestureContext.Provider value={pan}>{children}</StoryGestureContext.Provider>
      ),
    },
  );
  expect(result.current.hold).toBeUndefined();
  const race = result.current.gesture as unknown as {
    __members: [
      typeof pan,
      { __config: Record<string, unknown>; __handlers: { onStart(): void; onFinalize(): void } },
    ];
  };
  const [drag, hold] = race.__members;
  expect(drag).toBe(pan);
  expect(hold.__config).toMatchObject({ minDuration: 200, maxDistance: STORY_SLOP });
  return { result, changes, rerender, gesture: hold.__handlers };
}

it('leaves the story playing when Android takes the pointer for Back before a hold', () => {
  const { result, gesture, changes } = session();
  act(() => gesture.onFinalize());
  expect(changes).not.toHaveBeenCalled();
  expect(result.current.holding).toBe(false);
});

it('restores controls when a hold is interrupted and releases only the pause it owns', () => {
  const { result, gesture, changes, rerender } = session();
  act(() => gesture.onStart());
  expect(result.current.holding).toBe(true);
  const active = result.current.gesture;
  rerender(true);
  expect(result.current.gesture).toBe(active);
  act(() => gesture.onFinalize());
  expect(result.current.holding).toBe(false);
  expect(changes.mock.calls).toEqual([[true], [false]]);
  act(() => {
    gesture.onStart();
    gesture.onFinalize();
  });
  expect(changes).toHaveBeenCalledTimes(2);
});

it('handles a hold and release delivered together before React commits', () => {
  const { result, gesture, changes } = session();
  act(() => {
    gesture.onStart();
    gesture.onFinalize();
  });
  expect(result.current.holding).toBe(false);
  expect(changes.mock.calls).toEqual([[true], [false]]);
});
