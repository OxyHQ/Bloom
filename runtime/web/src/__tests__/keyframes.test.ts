/** @jest-environment jsdom */
// `.keyframes(track, trigger)` on the DOM: one Web Animations track whose keyframes sit at their share of the whole, each
// segment on its own curve, played each time the trigger turns truthy (Ask Alia's halo: 0, .55 at 17 %, .22 at 68 %, 0).
import { $r, $signal, keyframesOf, m$keyframes, mount, Text } from '../index';

const linear = (value: number, duration: number) => ({ value, duration, curve: [0, 0, 1, 1] });
const halo = {
  property: 'opacity',
  from: 0,
  keyframes: [linear(0.55, 770 * 0.17), linear(0.22, 770 * 0.51), linear(0, 770 * 0.32)],
};

test('a track is one set of keyframes at their share of its length', () => {
  const { frames, duration } = keyframesOf(halo);
  expect(duration).toBeCloseTo(770);
  expect(frames.map((f) => f.opacity)).toEqual(['0', '0.55', '0.22', '0']);
  expect(frames.map((f) => Number(f.offset).toFixed(2))).toEqual(['0.00', '0.17', '0.68', '1.00']);
  expect(frames[0]!.easing).toBe('cubic-bezier(0, 0, 1, 1)');
  const sweep = keyframesOf({
    property: 'maskX',
    from: 100,
    keyframes: [{ value: 0, duration: 770, curve: [0.3, 0, 0.38, 1] }],
  });
  expect(sweep.frames[0]).toMatchObject({
    maskPosition: '100% 50%',
    easing: 'cubic-bezier(0.3, 0, 0.38, 1)',
  });
  expect(sweep.frames[1]).toMatchObject({ maskPosition: '0% 50%', offset: 1 });
});

test('plays each time the trigger turns truthy, and not for a falsy one', async () => {
  const [fire, setFire] = $signal(0);
  const host = document.body.appendChild(document.createElement('div'));
  const played: [Keyframe[], KeyframeAnimationOptions][] = [];
  const original = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = function (frames: Keyframe[], options: KeyframeAnimationOptions) {
    played.push([frames, options]);
    return { cancel() {} } as Animation;
  } as never;
  try {
    const dispose = mount(
      (() =>
        m$keyframes(
          Text('Ask Alia'),
          halo,
          $r(() => fire()),
        )) as never,
      host,
    );
    expect(played).toHaveLength(0);
    setFire(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(played).toHaveLength(1);
    expect(played[0]![1].duration).toBeCloseTo(770);
    setFire(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(played).toHaveLength(2);
    dispose();
  } finally {
    HTMLElement.prototype.animate = original;
    host.remove();
  }
});
