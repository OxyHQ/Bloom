import { act, fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { StoryStickerEditor } from '../chat-people';
import { dragSticker, stickerPoint, storyTurn } from '../chat-people/story-sticker-placement';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

// The common mock records callbacks for pinch. Rotation has the same host
// behaviour, with a different event payload supplied by these tests.
jest.mock('react-native-gesture-handler', () => {
  const handler = jest.requireActual('../../__mocks__/react-native-gesture-handler');
  return { ...handler, useRotationGesture: handler.usePinchGesture };
});

type Recognizer = {
  __handlers: Record<
    'onBegin' | 'onActivate' | 'onUpdate' | 'onDeactivate',
    (e: Record<string, unknown>) => void
  >;
};
function fixture(canRemove = true) {
  const change = jest.fn(),
    remove = jest.fn(),
    state = jest.fn(),
    press = jest.fn();
  const element = (disabled = false) => (
    <BloomThemeProvider mode="dark">
      <StoryStickerEditor
        testID="layer"
        accessibilityLabel="@Ada"
        onPress={press}
        onChange={change}
        onRemove={canRemove ? remove : undefined}
        onGestureChange={state}
        frame={{ width: 360, height: 640 }}
        layer={{ x: 0.5, y: 0.5, rotation: 0 }}
        disabled={disabled}
      >
        <Text>@Ada</Text>
      </StoryStickerEditor>
    </BloomThemeProvider>
  );
  const tree = render(element());
  const participants: [Recognizer, Recognizer, Recognizer] =
    tree.UNSAFE_getByType(GestureDetector).props.gesture.__members;
  const [pan, pinch, rotation] = participants;
  const disable = () => tree.rerender(element(true));
  return {
    change,
    remove,
    state,
    press,
    pan: pan.__handlers,
    pinch: pinch.__handlers,
    rotation: rotation.__handlers,
    tree,
    disable,
  };
}

it('moves, scales and rotates together with only one commit after the last finger', () => {
  const { pan, pinch, rotation, change, remove, state } = fixture();
  act(() => {
    pan.onBegin({ x: 0, y: 0 });
    pan.onActivate({});
    pan.onUpdate({ translationX: 3, translationY: 64 });
    pinch.onActivate({});
    rotation.onActivate({});
    pinch.onUpdate({ scale: 9 });
    rotation.onUpdate({ rotation: Math.PI * 0.49 });
    pan.onDeactivate({ canceled: false });
    rotation.onDeactivate({ canceled: false });
  });
  expect(change).not.toHaveBeenCalled();
  expect(state).toHaveBeenLastCalledWith(
    expect.objectContaining({ active: true, guideX: true, guideY: false }),
  );
  act(() => pinch.onDeactivate({ canceled: false }));
  expect(change.mock.calls).toEqual([[{ x: 0.5, y: 0.6, scale: 5, rotation: 90 }]]);
  expect(remove).not.toHaveBeenCalled();
  expect(state).toHaveBeenLastCalledWith(expect.objectContaining({ active: false }));
});

it.each([true, false])(
  'checks the actual fingertip before deletion and honours cancellation (%s)',
  (canceled) => {
    const { pan, change, remove, state } = fixture();
    act(() => {
      pan.onBegin({ x: 0, y: 0 });
      pan.onActivate({});
      pan.onUpdate({ translationX: 0, translationY: 266 });
    });
    expect(state).toHaveBeenLastCalledWith(
      expect.objectContaining({ active: true, overTrash: true }),
    );
    expect(remove).not.toHaveBeenCalled();
    act(() => pan.onDeactivate({ canceled }));
    expect(remove).toHaveBeenCalledTimes(canceled ? 0 : 1);
    expect(change).not.toHaveBeenCalled();
    expect(state).toHaveBeenLastCalledWith(
      expect.objectContaining({ active: false, overTrash: false }),
    );
  },
);

it('does not delete on a second finger cancellation or a late release after disabling', () => {
  const { pan, pinch, change, remove, disable } = fixture();
  act(() => {
    pan.onBegin({ x: 0, y: 0 });
    pan.onActivate({});
    pan.onUpdate({ translationX: 0, translationY: 266 });
    pinch.onActivate({});
    pinch.onDeactivate({ canceled: true });
    pan.onDeactivate({ canceled: false });
    pan.onActivate({});
    pan.onUpdate({ translationX: 30, translationY: 0 });
  });
  disable();
  act(() => pan.onDeactivate({ canceled: false }));
  expect(change).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it('can place a protected layer near the bottom, but never offers removal', () => {
  const { pan, change, remove, state, tree } = fixture(false);
  act(() => {
    pan.onBegin({ x: 0, y: 0 });
    pan.onActivate({});
    pan.onUpdate({ translationX: 0, translationY: 288 });
    pan.onDeactivate({ canceled: false });
  });
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ y: 0.95 }));
  expect(remove).not.toHaveBeenCalled();
  expect(state.mock.calls.some(([g]) => g.overTrash)).toBe(false);
  expect(tree.getByTestId('layer').props.accessibilityActions).not.toContainEqual(
    expect.objectContaining({ name: 'remove' }),
  );
});

it('offers named alternatives to moving, rotating, scaling and dragging to the bin', () => {
  const { tree, change, press, remove } = fixture();
  const button = tree.getByRole('button', { name: '@Ada' });
  fireEvent.press(button);
  expect(press).toHaveBeenCalledTimes(1);
  for (const actionName of ['left', 'down', 'larger', 'turnLeft', 'remove']) {
    fireEvent(button, 'accessibilityAction', { nativeEvent: { actionName } });
  }
  expect(change).toHaveBeenNthCalledWith(1, expect.objectContaining({ x: 0.45 }));
  expect(change).toHaveBeenNthCalledWith(2, expect.objectContaining({ y: 0.55 }));
  expect(change).toHaveBeenNthCalledWith(3, expect.objectContaining({ scale: 1.1 }));
  expect(change).toHaveBeenNthCalledWith(4, expect.objectContaining({ rotation: 345 }));
  expect(remove).toHaveBeenCalledTimes(1);
});

it('keeps leading anchors in RTL and snaps physical edges and square turns', () => {
  const p = { x: 0.25, y: 0.5, scale: 2, rotation: 90 };
  expect(stickerPoint(p, 360, 640, 100, 80, 75, 40, true, 2)).toEqual({ x: 270, y: 320 });
  expect(stickerPoint(p, 360, 640, 100, 80, 75, 50, true, 2)).toEqual({ x: 250, y: 320 });
  const edge = dragSticker(
    { ...p, rotation: 0 },
    -188,
    -197,
    360,
    640,
    80,
    80,
    true,
    1,
    100,
    100,
    true,
  );
  expect(edge.gesture).toMatchObject({ guideLeft: true, guideTop: true });
  expect((1 - edge.x) * 280).toBeCloseTo(360 * 0.06);
  expect(edge.y * 560).toBeCloseTo(640 * 0.13);
  expect(storyTurn(-3)).toBe(0);
  expect(storyTurn(364)).toBe(0);
  expect(storyTurn(-12)).toBe(348);
});

it('consumes the compatibility click after a dragged sticker lands but allows the next tap', () => {
  const { pan, tree, change, press } = fixture();
  const target = tree.getByTestId('layer');
  act(() => {
    pan.onBegin({ x: 0, y: 0, absoluteX: 200, absoluteY: 360 });
    pan.onActivate({});
    pan.onUpdate({
      absoluteX: 236,
      absoluteY: 424,
      numberOfPointers: 1,
      translationX: 24,
      translationY: 42,
    });
    pan.onDeactivate({ canceled: false });
  });
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ x: 0.6, y: 0.6 }));
  fireEvent.press(target);
  expect(press).not.toHaveBeenCalled();
  fireEvent(target, 'pressIn');
  fireEvent.press(target);
  expect(press).toHaveBeenCalledTimes(1);
});

it('keeps a wide card under the finger while preserving the saved scale and rotation', () => {
  const p = { x: 0.5, y: 0.5, rotation: 0, scale: 1 };
  const move = dragSticker(p, 30, 60, 360, 640, 240, 160, false, 1, 210, 380, true);
  expect(move.x).toBeCloseTo(0.75);
  expect(move.y).toBeCloseTo(0.625);
  const turned = { ...p, rotation: 16 };
  const next = dragSticker(turned, 17, 23, 360, 640, 177, 50, false, 1, 180, 320, true);
  const point = stickerPoint({ ...turned, ...next }, 360, 640, 177, 50, 88.5, 25, false, 1);
  expect(point.x).toBeCloseTo(197);
  expect(point.y).toBeCloseTo(343);
});
