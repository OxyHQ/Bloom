/** @jest-environment jsdom */
// The room and browser devices are synthetic. Exercise the actual PeerMedia
// capture, ICE validation, video ownership and pagehide lifecycle.
import {
  groupAllow,
  groupAvailable,
  groupCamera,
  groupCapture,
  groupClose,
  groupConnect,
  groupDeny,
  groupMuted,
  groupOpen,
  groupOutputMuted,
  type GroupSession,
} from '../group-media';

import { media, Stream, Track } from './test-streams';

const mockKey = jest.fn(async (_: string): Promise<object> => ({}));
const mockInstall = jest.fn();
const mockKeys = jest.fn(() => ({ onSetEncryptionKey: mockInstall }));
const mockSupport = jest.fn(() => true);
const mockBrowser = jest.fn(() => ({ name: 'Firefox' }));
const mockRoom = jest.fn(() => room);
const mockWorker = jest.fn(() => worker);
jest.mock('../vendor/livekit-client.min.js', () => ({
  isE2EESupported: mockSupport,
  getBrowser: mockBrowser,
  createKeyMaterialFromString: mockKey,
  BaseKeyProvider: mockKeys,
  Room: mockRoom,
}));
jest.mock('../vendor/livekit-group-worker', () => ({ makeGroupWorker: mockWorker }));

const local = 'alice:1';
const remote = 'bob:2';
const roomUrl = 'wss://group.invalid';
const servers = '[{"urls":["turn:relay.invalid"]}]';
const localKey = '1'.repeat(64);
const remoteKey = 'b'.repeat(64);
class Publication {
  trackSid: string;
  isMuted = false;
  track?: { mediaStreamTrack: Track };
  setSubscribed = jest.fn();
  constructor(
    public source: string,
    public encryption = 1,
  ) {
    this.trackSid = source;
  }
  get isEncrypted() {
    return this.encryption !== 0;
  }
}
class Person {
  trackPublications = new Map<string, Publication>();
  constructor(public identity: string) {}
  publish(source: string, encryption = 1) {
    const pub = new Publication(source, encryption);
    this.trackPublications.set(pub.trackSid, pub);
    return pub;
  }
}
class Room {
  listeners = new Map<string, (...args: unknown[]) => void>();
  remoteParticipants = new Map<string, Person>();
  localParticipant = {
    identity: local,
    publishTrack: jest.fn(
      async (_track: Track, options: { source: string }) => new Publication(options.source),
    ),
    unpublishTrack: jest.fn(async () => {}),
  };
  isE2EEEnabled = false;
  setE2EEEnabled = jest.fn(async (value: boolean) => {
    this.isE2EEEnabled = value;
  });
  connect = jest.fn(async () => {});
  disconnect = jest.fn(async () => {});
  on(event: string, handler: (...args: unknown[]) => void) {
    this.listeners.set(event, handler);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.(...args);
  }
  person(id: string) {
    const person = new Person(id);
    this.remoteParticipants.set(id, person);
    return person;
  }
  subscribe(person: Person, pub: Publication) {
    const track = new Track(pub.source === 'camera' ? 'video' : 'audio');
    pub.track = { mediaStreamTrack: track };
    this.emit('trackSubscribed', pub.track, pub, person);
    return track;
  }
}

const state = jest.fn();
const video = jest.fn();
let session: GroupSession;
let room: Room;
let worker: EventTarget & { terminate: jest.Mock };
let play: jest.SpyInstance;
const connect = () => groupConnect(session, roomUrl, 'token', local, localKey, servers, true);

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(window, {
    MediaStream: Stream,
    RTCPeerConnection: class {},
    Worker: class {},
    RTCRtpScriptTransform: class {},
  });
  Object.defineProperty(window.crypto, 'subtle', { configurable: true, value: {} });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: media },
  });
  play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  worker = Object.assign(new EventTarget(), { terminate: jest.fn() });
  room = new Room();
  session = groupOpen(state, video);
});
afterEach(() => {
  groupClose(session);
  jest.restoreAllMocks();
});

test('the local worker must confirm encryption before either capture track can publish', async () => {
  await groupCapture(session, true);
  await groupAllow(session, remote, remoteKey);
  room.setE2EEEnabled.mockImplementationOnce(async () => {});
  const joining = connect();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(room.localParticipant.publishTrack).not.toHaveBeenCalled();
  expect(mockKeys).toHaveBeenCalledWith({
    sharedKey: false,
    ratchetWindowSize: 0,
    failureTolerance: -1,
    keySize: 128,
  });
  expect(mockRoom).toHaveBeenCalledWith(
    expect.objectContaining({ encryption: { keyProvider: expect.anything(), worker } }),
  );
  expect(mockKey).toHaveBeenCalledWith(localKey);
  expect(mockKey).toHaveBeenCalledWith(remoteKey);
  expect(mockInstall).toHaveBeenCalledWith(expect.anything(), local, 0);
  expect(mockInstall).toHaveBeenCalledWith(expect.anything(), remote, 0);
  expect(room.connect).toHaveBeenCalledWith(roomUrl, 'token', {
    autoSubscribe: false,
    rtcConfig: { iceServers: JSON.parse(servers), iceTransportPolicy: 'relay' },
  });
  room.isE2EEEnabled = true;
  room.emit('participantEncryptionStatusChanged', true, room.localParticipant);
  await joining;
  expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(2);
  expect(state.mock.calls).toEqual([['connecting'], ['connected']]);
  worker.dispatchEvent(new Event('error'));
  expect(state).toHaveBeenLastCalledWith('failed');
  expect(worker.terminate).toHaveBeenCalledTimes(1);
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  expect(video).toHaveBeenLastCalledWith('local', '');
  expect(session.peer.local?.getTracks()).toHaveLength(2);
  for (const track of session.peer.local?.getTracks() ?? [])
    expect(track.stop).toHaveBeenCalledTimes(1);
});

test('only current exact identities and encrypted microphone or camera publications reach sinks', async () => {
  const friend = room.person(remote);
  const audio = friend.publish('microphone');
  const camera = friend.publish('camera');
  await groupCapture(session, false);
  await connect();
  expect(audio.setSubscribed).toHaveBeenLastCalledWith(false);
  await groupAllow(session, remote, remoteKey);
  expect(audio.setSubscribed).toHaveBeenLastCalledWith(true);
  for (const person of [room.person('bob'), room.person('bob:3'), new Person(remote)]) {
    expect(room.subscribe(person, person.publish('microphone')).enabled).toBe(false);
  }
  expect(room.subscribe(friend, new Publication('microphone')).enabled).toBe(false);
  expect(room.subscribe(friend, friend.publish('screen_share')).enabled).toBe(false);
  for (const encryption of [0, 2]) {
    const other = room.person(`other:${encryption}`);
    await groupAllow(session, other.identity, remoteKey);
    expect(room.subscribe(other, other.publish('microphone', encryption)).enabled).toBe(false);
    expect(room.subscribe(other, other.publish('camera', encryption)).enabled).toBe(false);
  }
  expect(play).not.toHaveBeenCalled();
  expect(video).not.toHaveBeenCalled();
  groupOutputMuted(session, true);
  const sound = room.subscribe(friend, audio);
  const image = room.subscribe(friend, camera);
  expect(play).toHaveBeenCalledTimes(1);
  expect(play.mock.contexts[0].muted).toBe(true);
  groupOutputMuted(session, false);
  expect(play.mock.contexts[0].muted).toBe(false);
  expect(video).toHaveBeenLastCalledWith(remote, expect.any(String));
  groupDeny(session, remote);
  expect(sound.enabled).toBe(false);
  expect(image.enabled).toBe(false);
  expect(play.mock.contexts[0].srcObject).toBeNull();
  expect(audio.setSubscribed).toHaveBeenLastCalledWith(false);
  expect(video).toHaveBeenLastCalledWith(remote, '');
  room.subscribe(friend, audio);
  expect(play).toHaveBeenCalledTimes(1);
});

test('revocation beats a sender installation that is still in flight', async () => {
  await groupCapture(session, false);
  await connect();
  const friend = room.person(remote);
  const audio = friend.publish('microphone');
  let release: () => void = () => {};
  const pending = new Promise<object>((resolve) => {
    release = () => resolve({});
  });
  mockKey.mockReturnValueOnce(pending);
  const installing = groupAllow(session, remote, remoteKey);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(mockKey).toHaveBeenLastCalledWith(remoteKey);
  groupDeny(session, remote);
  release();
  await installing;
  expect(mockInstall).not.toHaveBeenCalledWith(expect.anything(), remote, 0);
  expect(room.subscribe(friend, audio).enabled).toBe(false);
  expect(play).not.toHaveBeenCalled();
});

test('a late room event after close cannot attach media or resubscribe', async () => {
  const person = room.person(remote);
  const mic = person.publish('microphone');
  await groupCapture(session, false);
  await groupAllow(session, remote, remoteKey);
  await connect();
  groupClose(session);
  mic.setSubscribed.mockClear();
  expect(room.subscribe(person, mic).enabled).toBe(false);
  expect(play).not.toHaveBeenCalled();
  expect(mic.setSubscribed).not.toHaveBeenCalled();
  expect(state).toHaveBeenLastCalledWith('closed');
});

test('a remote departure requires a new authorization for the same identity', async () => {
  const friend = room.person(remote);
  const camera = friend.publish('camera');
  await groupCapture(session, false);
  await groupAllow(session, remote, remoteKey);
  await connect();
  room.subscribe(friend, camera);
  room.remoteParticipants.delete(remote);
  room.emit('participantDisconnected', friend);
  expect(video).toHaveBeenLastCalledWith(remote, '');
  const replacement = room.person(remote);
  expect(room.subscribe(replacement, replacement.publish('camera')).enabled).toBe(false);
  expect(session.sinks.size).toBe(0);
});

test('a reconnect restores authorized tracks, mute removes a tile and stale events cannot remove its replacement', async () => {
  const friend = room.person(remote);
  const camera = friend.publish('camera');
  await groupCapture(session, false);
  await groupAllow(session, remote, remoteKey);
  await connect();
  room.subscribe(friend, camera);
  const first = camera.track;
  room.emit('reconnecting');
  expect(video).toHaveBeenLastCalledWith(remote, '');
  room.emit('reconnected');
  expect(video).toHaveBeenLastCalledWith(remote, expect.stringMatching(/^video-/));
  camera.isMuted = true;
  room.emit('trackMuted', camera, friend);
  expect(video).toHaveBeenLastCalledWith(remote, '');
  camera.isMuted = false;
  room.emit('trackUnmuted', camera, friend);
  room.subscribe(friend, camera);
  room.emit('trackUnsubscribed', first, camera, friend);
  expect(video).toHaveBeenLastCalledWith(remote, expect.stringMatching(/^video-/));
  room.emit('participantEncryptionStatusChanged', false, friend);
  expect(video).toHaveBeenLastCalledWith(remote, '');
  expect(camera.setSubscribed).toHaveBeenLastCalledWith(false);
});

test('the same session owns microphone, camera and cleanup even across pagehide', async () => {
  groupMuted(session, true);
  await groupCapture(session, false);
  const mic = session.peer.local?.getAudioTracks()[0];
  if (!mic) throw new Error('missing microphone');
  expect(mic.enabled).toBe(false);
  groupMuted(session, false);
  expect(mic.enabled).toBe(true);
  await connect();
  await groupCamera(session, true);
  expect(video).toHaveBeenCalledWith('local', expect.stringMatching(/^video-/));
  await groupCamera(session, false);
  expect(video).toHaveBeenLastCalledWith('local', '');
  expect(room.localParticipant.unpublishTrack).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('pagehide'));
  groupClose(session);
  expect(state).toHaveBeenLastCalledWith('closed');
  expect(mic.stop).toHaveBeenCalledTimes(1);
  expect(room.disconnect).toHaveBeenCalledTimes(1);
});

test('an unsupported client never asks for hardware', async () => {
  expect(groupAvailable()).toBe(true);
  mockSupport.mockReturnValueOnce(false);
  await expect(groupCapture(session, true)).rejects.toThrow('capture_unavailable');
  expect(media).not.toHaveBeenCalled();
  expect(mockWorker).not.toHaveBeenCalled();
});

test('declining video keeps voice connected, a publication failure does not', async () => {
  await groupCapture(session, false);
  await connect();
  media.mockRejectedValueOnce(new Error('permission denied'));
  await expect(groupCamera(session, true)).rejects.toThrow('camera_unavailable');
  expect(room.disconnect).not.toHaveBeenCalled();
  expect(session.peer.local?.getAudioTracks()[0]?.enabled).toBe(true);
  room.localParticipant.publishTrack.mockResolvedValueOnce(new Publication('camera', 0));
  await expect(groupCamera(session, true)).rejects.toThrow('camera_unavailable');
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  expect(state).toHaveBeenLastCalledWith('failed');
});

test('a Chromium host missing the client’s actual frame API aborts before capture', async () => {
  mockBrowser.mockReturnValueOnce({ name: 'Chrome' });
  await expect(groupCapture(session, false)).rejects.toThrow('capture_unavailable');
  expect(media).not.toHaveBeenCalled();
});

test('a local publication without a confirmed GCM header ends the room before the next track', async () => {
  await groupCapture(session, true);
  room.localParticipant.publishTrack.mockResolvedValueOnce(new Publication('microphone', 0));
  await expect(connect()).rejects.toThrow('group_connection_failed');
  expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(1);
  expect(worker.terminate).toHaveBeenCalledTimes(1);
  expect(state).toHaveBeenLastCalledWith('failed');
});

test('a close while waiting for the worker cannot resurrect a room', async () => {
  await groupCapture(session, true);
  room.setE2EEEnabled.mockImplementationOnce(async () => {});
  const joining = connect();
  await new Promise((resolve) => setTimeout(resolve, 0));
  groupClose(session);
  room.isE2EEEnabled = true;
  room.emit('participantEncryptionStatusChanged', true, room.localParticipant);
  await expect(joining).rejects.toThrow('group_connection_failed');
  expect(room.localParticipant.publishTrack).not.toHaveBeenCalled();
  expect(state.mock.calls).toEqual([['connecting'], ['closed']]);
  expect(room.disconnect).toHaveBeenCalledTimes(1);
});

test.each([
  'token identity mismatch',
  'encryption error',
  'missing worker',
  'invalid key',
  'missing relay',
])('rejects %s without publishing or leaking credentials', async (scenario) => {
  await groupCapture(session, false);
  if (scenario === 'token identity mismatch') room.localParticipant.identity = 'different';
  if (scenario === 'missing worker')
    mockWorker.mockImplementationOnce(() => {
      throw new Error('token');
    });
  if (scenario === 'encryption error')
    room.connect.mockImplementationOnce(async () => {
      room.emit('encryptionError', new Error('token'));
    });
  const result = groupConnect(
    session,
    roomUrl,
    'token',
    local,
    scenario === 'invalid key' ? 'zz'.repeat(32) : localKey,
    scenario === 'missing relay' ? '[]' : servers,
    true,
  );
  await expect(result).rejects.toThrow(/^group_connection_failed$/);
  expect(room.localParticipant.publishTrack).not.toHaveBeenCalled();
  expect(state).toHaveBeenLastCalledWith('failed');
  expect(session.peer.local?.getAudioTracks()[0]?.stop).toHaveBeenCalledTimes(1);
});
