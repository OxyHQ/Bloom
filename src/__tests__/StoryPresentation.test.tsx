import { act, renderHook } from '@testing-library/react-native';
import { ringTransform, storyHinge, storyRelease, storyStage } from '../chat-people/story-stage';
import { useStoryTurn } from '../chat-people/use-story-turn';

const edges = { top: 42, bottom: 24, left: 0, right: 0 };

it('keeps controls in the window safe area and leaves room for both desktop arrows', () => {
  expect(storyStage(390, 844, edges)).toMatchObject({
    x: 0,
    y: 42,
    width: 390,
    height: 778,
    compact: true,
  });
  const desktop = storyStage(1280, 850, edges);
  expect(desktop.compact).toBe(false);
  expect(desktop.x).toBeGreaterThan(60);
  expect(desktop.width).toBeLessThanOrEqual(480);
  expect(desktop.y).toBeGreaterThanOrEqual(62);
  const short = storyStage(844, 336, { ...edges, left: 52, right: 18 });
  expect(short.height).toBeLessThanOrEqual(336 - edges.top - edges.bottom);
  expect(short.x + short.width / 2).toBeCloseTo((844 + 52 - 18) / 2);
});

it.each([
  [390, 844],
  [740, 260],
])('opens from the measured circle even on a %i × %i window', (width, height) => {
  const stage = storyStage(width, height, edges);
  const from = ringTransform(stage, { x: 30, y: 64, width: 80, height: 80 });
  expect(from.x + stage.x + stage.width / 2).toBe(70);
  expect(from.y + stage.y + stage.height / 2).toBe(104);
  expect((stage.width - 2 * from.cutX) * from.scale).toBeCloseTo(80);
  expect((stage.height - 2 * from.cutY) * from.scale).toBeCloseTo(80);
  expect(ringTransform(stage, { x: NaN, y: 0, width: 0, height: 0 })).toEqual(ringTransform(stage));
});

it.each([-1, 1] as const)('keeps adjacent faces on one hinge in direction %i', (direction) => {
  const from = storyHinge(360, direction * 0.25, 0);
  const to = storyHinge(360, direction * 0.25, direction);
  expect(from.pivot).toBe(to.pivot);
  expect(from.center).toBe(-to.center);
  expect(Math.abs(from.angle - to.angle)).toBe(90);
  expect(to.visible).toBe(true);
  expect(storyHinge(360, -direction * 0.25, direction).visible).toBe(false);
  expect(storyHinge(360, direction, direction)).toMatchObject({
    angle: expect.any(Number),
    shade: 0,
  });
});

it('settles by distance or flick without turning on a tap, cancellation or reversal', () => {
  expect(storyRelease(6, 2000, 360, true)).toBe(0);
  expect(storyRelease(23, 1100, 360, true)).toBe(1);
  expect(storyRelease(136, -1200, 360, true)).toBe(0);
  expect(storyRelease(-180, -800, 360, false)).toBe(0);
  expect(storyRelease(-156, 0, 360, true)).toBe(-1);
});

const drag = (translationX: number, translationY = 0) => ({
  translationX,
  translationY,
  velocityX: 0,
  velocityY: 0,
});
type Sample = ReturnType<typeof drag>;
type Pan = {
  __handlers: {
    onStart: (e: Sample) => void;
    onUpdate: (e: Sample) => void;
    onFinalize: (e: Sample, success: boolean) => void;
  };
};

function setup({ rtl = false, reduced = false, hasPrevious = true } = {}) {
  const close = jest.fn();
  const onTurn = jest.fn();
  const { result, rerender, unmount } = renderHook(
    (groupId: string) =>
      useStoryTurn({
        groupId,
        width: 360,
        height: 680,
        rtl,
        reduced,
        close,
        onTurn,
        hasPrevious,
        hasNext: true,
      }),
    { initialProps: 'one' },
  );
  const handler = () => (result.current.pan as unknown as Pan).__handlers;
  const move = (x: number, y = 0) =>
    act(() => {
      const pan = handler();
      // Browsers discard the initial slop and report zero on start.
      pan.onStart(drag(0));
      pan.onUpdate(drag(0));
      pan.onUpdate(drag(x, y));
    });
  const finish = (x: number, y = 0, commit = true) =>
    act(() => handler().onFinalize(drag(x, y), commit));
  return { close, onTurn, move, finish, result, rerender, unmount };
}

it('tracks real travel before release, including a zero start, without committing a cancelled turn', () => {
  const { move, finish, result, onTurn, close } = setup();
  move(-144);
  expect(result.current.held).toBe(true);
  expect(result.current.value.value).toBeCloseTo(0.4);
  expect(onTurn).not.toHaveBeenCalled();
  finish(-180, 0, false);
  expect(result.current.held).toBe(false);
  expect(result.current.value.value).toBe(0);
  expect(onTurn).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

it.each([false, true])(
  'keeps the old media paused until the new group is mounted, reduced=%s',
  (reduced) => {
    const { move, finish, result, onTurn, rerender } = setup({ reduced, rtl: true });
    move(150);
    if (reduced) expect(result.current.value.value).toBe(0);
    finish(180);
    expect(onTurn.mock.calls).toEqual([[1]]);
    expect(result.current.held).toBe(true);
    act(() => result.current.turn(1));
    expect(onTurn).toHaveBeenCalledTimes(1);
    rerender('two');
    expect(result.current.held).toBe(false);
    expect(result.current.value.value).toBe(0);
  },
);

it('does not step through an edge, and only closes after a committed downward pull', () => {
  const { move, finish, result, onTurn, close } = setup({ hasPrevious: false });
  move(168);
  finish(182);
  expect(result.current.value.value).toBe(0);
  move(5, 220);
  expect(result.current.down.value).toBe(220);
  finish(180, 236, false);
  expect(close).not.toHaveBeenCalled();
  expect(result.current.down.value).toBe(0);
  move(0, 152);
  finish(185, 184);
  expect(onTurn).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
});
