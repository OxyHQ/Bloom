/** @jest-environment jsdom */
import {
  cameraRelease,
  cameraSession,
  cameraSurface,
} from '../../../../stdlib/Bloom/camera-surface';

const cleanups: (() => void)[] = [];
jest.mock(
  '@oxy.so/bloom-language/dom',
  () => ({
    $effect: (attach: () => () => void) => cleanups.push(attach()),
  }),
  { virtual: true },
);

const request = jest.fn<Promise<MediaStream>, [MediaStreamConstraints]>();
const media = (value: unknown) =>
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value });
const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
beforeEach(() => {
  request.mockReset();
  media({ getUserMedia: request });
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => {
  for (const dispose of cleanups.splice(0)) dispose();
  if (original) Object.defineProperty(navigator, 'mediaDevices', original);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
  jest.restoreAllMocks();
});

function stream() {
  const track = Object.assign(new EventTarget(), { stop: jest.fn(), readyState: 'live' });
  const feed = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { track, feed };
}
const show = (
  session: ReturnType<typeof cameraSession>,
  state: (value: string) => void,
  facing = 'back',
) => cameraSurface(session, facing, 'off', false, 1, state) as HTMLElement;
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a late stream cannot revive the viewfinder after dismissal', async () => {
  const session = cameraSession();
  const state = jest.fn();
  const { feed, track } = stream();
  request.mockResolvedValue(feed);
  show(session, state);
  cameraRelease(session);
  await settled();
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(state).not.toHaveBeenCalled();
  expect(session.video).toBeUndefined();
  expect(session.stream).toBeUndefined();
});

test('replacing the lens releases the old track without releasing the new owner', async () => {
  const session = cameraSession();
  const first = stream();
  const second = stream();
  request.mockResolvedValueOnce(first.feed).mockResolvedValueOnce(second.feed);
  show(session, jest.fn());
  await settled();
  const state = jest.fn();
  const box = show(session, state, 'front');
  cleanups.shift()?.();
  await settled();
  first.track.dispatchEvent(new Event('ended'));
  expect(first.track.stop).toHaveBeenCalledTimes(1);
  expect(second.track.stop).not.toHaveBeenCalled();
  expect(request).toHaveBeenLastCalledWith({ video: { facingMode: 'user' }, audio: false });
  expect(session.video).toBe(box.querySelector('video.bl-camera-mirrored[data-playing]'));
  expect(session.stream).toBe(second.feed);
  expect(state.mock.calls).toEqual([['starting'], ['ready']]);
  cameraRelease(session);
  expect(second.track.stop).toHaveBeenCalledTimes(1);
  expect(box.querySelector('video')?.srcObject).toBeNull();
  expect(box.querySelector('[data-playing]')).toBeNull();
});

test('loss of a live lens clears the preview and disables capture', async () => {
  const session = cameraSession();
  const state = jest.fn();
  const { feed, track } = stream();
  request.mockResolvedValue(feed);
  const box = show(session, state);
  await settled();
  expect(state).toHaveBeenLastCalledWith('ready');
  track.dispatchEvent(new Event('ended'));
  expect(state).toHaveBeenLastCalledWith('unavailable');
  expect(session.stream).toBeUndefined();
  expect(box.querySelector('video')?.srcObject).toBeNull();
  expect(box.querySelector('[data-playing]')).toBeNull();
  expect(track.stop).toHaveBeenCalledTimes(1);
});

test('an ended track cannot enable capture when play resolves late', async () => {
  const session = cameraSession();
  const state = jest.fn();
  const { feed, track } = stream();
  request.mockResolvedValue(feed);
  let resume!: () => void;
  jest.mocked(HTMLMediaElement.prototype.play).mockReturnValue(
    new Promise<void>((resolve) => {
      resume = resolve;
    }),
  );
  show(session, state);
  await settled();
  track.dispatchEvent(new Event('ended'));
  resume();
  await settled();
  expect(state.mock.calls).toEqual([['starting'], ['unavailable']]);
  expect(session.video).toBeUndefined();
});

test('an already ended track never starts playback', async () => {
  const session = cameraSession();
  const state = jest.fn();
  const { feed, track } = stream();
  track.readyState = 'ended';
  request.mockResolvedValue(feed);
  show(session, state);
  await settled();
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  expect(state.mock.calls).toEqual([['starting'], ['unavailable']]);
  expect(track.stop).toHaveBeenCalledTimes(1);
});

test('a rejected play releases the device and never enables capture', async () => {
  const session = cameraSession();
  const { feed, track } = stream();
  const state = jest.fn();
  request.mockResolvedValue(feed);
  jest.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new Error('Playback failed'));
  const box = show(session, state);
  await settled();
  expect(state.mock.calls).toEqual([['starting'], ['unavailable']]);
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(box.querySelector('[data-playing]')).toBeNull();
  expect(session.stream).toBeUndefined();
});

test('permission and capability failures only report to the mounted surface', async () => {
  const session = cameraSession();
  const state = jest.fn();
  media({});
  show(session, state);
  cleanups.shift()?.();
  await settled();
  expect(state).not.toHaveBeenCalled();
  show(session, state);
  await settled();
  expect(state).toHaveBeenLastCalledWith('unavailable');
  media({ getUserMedia: request });
  request.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  show(session, state);
  await settled();
  expect(state).toHaveBeenLastCalledWith('needsPermission');
});
