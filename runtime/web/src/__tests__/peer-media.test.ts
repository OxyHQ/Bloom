/** @jest-environment jsdom */
import {
  PeerVideo,
  peerOpen,
  peerClose,
  peerOffer,
  peerCapture,
  peerConnect,
  peerAnswer,
  peerAccept,
  peerMuted,
  peerOutputMuted,
  peerCamera,
  type PeerSession,
} from '../peer-media';
import { root } from '../reactive';
import { media, Stream, Track } from './test-streams';

const servers = '[{"urls":["turn:relay.invalid"]}]';
const sdp =
  'v=0\r\na=fingerprint:sha-256 AA:BB\r\na=candidate:1 1 udp 100 127.0.0.1 6719 typ host\r\n';
const state = jest.fn();
const video = jest.fn();
class Connection extends EventTarget {
  iceGatheringState = 'complete';
  localDescription?: RTCSessionDescriptionInit;
  setRemoteDescription = jest.fn();
  setLocalDescription = jest.fn(async (value: RTCSessionDescriptionInit) => {
    this.localDescription = value;
  });
  createOffer = async () => ({ sdp, type: 'offer' });
  createAnswer = async () => ({ sdp, type: 'answer' });
  replaceTrack = jest.fn();
  addTrack = () => ({ replaceTrack: this.replaceTrack });
  close = jest.fn();
  constructor(readonly configuration: RTCConfiguration) {
    super();
  }
}
let session: PeerSession;
const pc = () => session.pc as unknown as Connection;
const start = async () => {
  await peerCapture(session, true);
  await peerConnect(session, servers, true);
};
beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(window, { MediaStream: Stream, RTCPeerConnection: Connection });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: media },
  });
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  session = peerOpen(state, video);
});
afterEach(() => {
  peerClose(session);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('no hardware on open and relay-only calls fail closed without TURN', async () => {
  expect(media).not.toHaveBeenCalled();
  await expect(peerConnect(session, '[]', true)).rejects.toThrow('invalid_media_state');
  await peerCapture(session, false);
  await expect(peerConnect(session, '[{"urls":["https://invalid"]}]', false)).rejects.toThrow(
    'invalid_servers',
  );
  await expect(peerConnect(session, '[{"urls":["stun:example.invalid"]}]', true)).rejects.toThrow(
    'relay_unavailable',
  );
  expect(session.pc).toBeUndefined();
  await peerConnect(session, servers, true);
  expect(pc().configuration.iceTransportPolicy).toBe('relay');
  expect(video).not.toHaveBeenCalled();
});

test('a late permission grant cannot resurrect a closed call', async () => {
  const source = new Track('audio');
  media.mockResolvedValueOnce(new Stream([source]));
  const opening = peerCapture(session, false);
  peerClose(session);
  await expect(opening).rejects.toThrow();
  expect(source.stop).toHaveBeenCalledTimes(1);
  expect(session.local).toBeUndefined();
  expect(state).toHaveBeenCalledTimes(1);
});

test('no duplicate capture and no partially granted video call', async () => {
  const source = new Track('audio');
  media.mockResolvedValueOnce(new Stream([source]));
  const opening = peerCapture(session, true);
  await expect(peerCapture(session, true)).rejects.toThrow('capture_unavailable');
  await expect(opening).rejects.toThrow('capture_unavailable');
  expect(source.stop).toHaveBeenCalledTimes(1);
  expect(session.capturing).toBe(false);
  expect(session.local).toBeUndefined();
});

test('a local tile can be remounted without capture and detaches on camera off', async () => {
  peerMuted(session, true);
  await start();
  expect(session.local?.getAudioTracks()[0]?.enabled).toBe(false);
  peerMuted(session, false);
  expect(session.local?.getAudioTracks()[0]?.enabled).toBe(true);
  const token = session.showing.local!;
  const mount = () => root((dispose) => ({ tile: PeerVideo(token) as HTMLVideoElement, dispose }));
  const first = mount();
  expect(first.tile.srcObject).toBeTruthy();
  expect(first.tile.muted).toBe(true);
  expect(first.tile.style.transform).toBe('scaleX(-1)');
  first.dispose();
  expect(first.tile.srcObject).toBeNull();
  const next = mount();
  expect(next.tile.srcObject).toBeTruthy();
  expect(media).toHaveBeenCalledTimes(1);
  const camera = session.local?.getVideoTracks()[0];
  await peerCamera(session, false);
  expect(next.tile.srcObject).toBeNull();
  expect(camera?.stop).toHaveBeenCalledTimes(1);
  expect(pc().replaceTrack).toHaveBeenCalledWith(null);
  await peerCamera(session, true);
  expect(session.showing.local).not.toBe(token);
  expect(media).toHaveBeenCalledTimes(2);
  expect(session.local?.getVideoTracks()).toHaveLength(1);
  next.dispose();
});

test('after closing, pending camera replacement stops its new track', async () => {
  await start();
  await peerCamera(session, false);
  const camera = new Track('video');
  media.mockResolvedValueOnce(new Stream([camera]));
  pc().replaceTrack.mockImplementationOnce(() => peerClose(session));
  await expect(peerCamera(session, true)).rejects.toThrow('call_closed');
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(session.showing.local).toBeUndefined();
});

test('remote descriptions require the authenticated WebRTC fingerprint', async () => {
  await start();
  await expect(peerAnswer(session, 'v=0')).rejects.toThrow('invalid_description');
  await expect(peerAccept(session, sdp.repeat(2000))).rejects.toThrow('invalid_description');
  expect(pc().setRemoteDescription).not.toHaveBeenCalled();
  expect(await peerOffer(session)).toBe(sdp);
  expect(await peerAnswer(session, sdp)).toBe(sdp);
  await peerAccept(session, sdp);
  expect(pc().setRemoteDescription.mock.calls).toEqual([
    [{ type: 'offer', sdp }],
    [{ type: 'answer', sdp }],
  ]);
});

test('a late route can complete an initially empty offer without leaving a timer', async () => {
  jest.useFakeTimers();
  await start();
  pc().createOffer = async () => ({ type: 'offer', sdp: sdp.split('a=candidate:')[0]! });
  const result = peerOffer(session);
  const completed = jest.fn();
  const settled = result.then(completed, completed);
  await jest.advanceTimersByTimeAsync(60);
  expect(completed).not.toHaveBeenCalled();
  pc().localDescription = { type: 'offer', sdp };
  pc().dispatchEvent(new Event('icecandidate'));
  await settled;
  expect(completed).toHaveBeenCalledWith(sdp);
  expect(jest.getTimerCount()).toBe(0);
});

test('gathering requires candidates before the deadline and close interrupts the wait', async () => {
  jest.useFakeTimers();
  await start();
  pc().createOffer = async () => ({ type: 'offer', sdp: sdp.split('a=candidate:')[0]! });
  const rejected = expect(peerOffer(session)).rejects.toThrow('no_candidates');
  await jest.advanceTimersByTimeAsync(8500);
  await rejected;
  pc().iceGatheringState = 'gathering';
  const offer = peerOffer(session);
  await Promise.resolve();
  await Promise.resolve();
  const close = pc().close;
  window.dispatchEvent(new Event('pagehide'));
  await expect(offer).rejects.toThrow('call_closed');
  peerClose(session);
  expect(close).toHaveBeenCalledTimes(1);
  expect(state).toHaveBeenCalledTimes(1);
});

test('remote audio belongs to the session, independent of how many tiles are visible', async () => {
  await start();
  peerOutputMuted(session, true);
  const remote = new Track('audio');
  const fire = (track: Track) =>
    session.pc?.ontrack?.call(session.pc, { track } as unknown as RTCTrackEvent);
  fire(remote);
  fire(remote);
  expect(session.audio?.muted).toBe(true);
  expect(session.audio?.play).toHaveBeenCalledTimes(1);
  peerOutputMuted(session, false);
  expect(session.audio?.muted).toBe(false);
  const camera = new Track('video');
  fire(camera);
  expect(session.showing.remote).toBeTruthy();
  peerClose(session);
  expect(session.audio?.srcObject).toBeNull();
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(remote.stop).toHaveBeenCalledTimes(1);
  expect(session.showing).toEqual({});
});
