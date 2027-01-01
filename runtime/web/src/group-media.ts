// An encrypted LiveKit room. Reuse PeerMedia's capture, permission lifetime,
// ICE policy and video sinks. Only microphones and cameras are supported.
import {
  capture,
  iceServers,
  peerAvailable,
  peerCapture,
  peerClose,
  peerMuted,
  peerOpen,
  type PeerSession,
  registerPeerVideo,
  removePeerVideo,
  show,
} from './peer-media';

// The additional surface of the same lazy 2.26.2 client used by LiveAudio.
interface Publication {
  trackSid: string;
  isEncrypted: boolean;
  encryption: number;
  isMuted: boolean;
  source: string;
  track?: Track;
  setSubscribed(enabled: boolean): void;
}
interface Participant {
  identity: string;
  trackPublications: Map<string, Publication>;
}
interface Track {
  mediaStreamTrack: MediaStreamTrack;
}
interface Room {
  isE2EEEnabled: boolean;
  remoteParticipants: Map<string, Participant>;
  localParticipant: Participant & {
    publishTrack(
      track: MediaStreamTrack,
      options: { source: string; simulcast: false },
    ): Promise<Publication>;
    unpublishTrack(track: MediaStreamTrack): Promise<unknown>;
  };
  on(event: string, handler: (...args: never[]) => void): Room;
  connect(
    url: string,
    token: string,
    options: { autoSubscribe: false; rtcConfig: RTCConfiguration },
  ): Promise<void>;
  setE2EEEnabled(enabled: boolean): Promise<void>;
  disconnect(stopTracks: boolean): Promise<void>;
}
interface KeyProvider {
  onSetEncryptionKey(key: CryptoKey, identity: string, index: number): void;
}
interface LiveKit {
  BaseKeyProvider: new (options: {
    sharedKey: false;
    ratchetWindowSize: 0;
    failureTolerance: -1;
    keySize: 128;
  }) => KeyProvider;
  Room: new (options: {
    encryption: { keyProvider: KeyProvider; worker: Worker };
    adaptiveStream: false;
    dynacast: false;
  }) => Room;
  isE2EESupported(): boolean;
  getBrowser(): { name: string; os?: string } | undefined;
  createKeyMaterialFromString(phrase: string): Promise<CryptoKey>;
}

function encodedStreams(): boolean {
  return (
    typeof RTCRtpSender !== 'undefined' &&
    'createEncodedStreams' in RTCRtpSender.prototype &&
    typeof RTCRtpReceiver !== 'undefined' &&
    'createEncodedStreams' in RTCRtpReceiver.prototype
  );
}

async function liveKit(): Promise<LiveKit> {
  const sdk = (await import('./vendor/livekit-client.min.js')) as unknown as LiveKit;
  if (!sdk.isE2EESupported()) throw new Error('encryption_unavailable');
  // The pinned client deliberately uses encoded streams on Chromium, even
  // where RTCRtpScriptTransform exists. Check both ends of that path.
  const browser = sdk.getBrowser();
  if (browser?.name === 'Chrome' && browser.os !== 'iOS' && !encodedStreams())
    throw new Error('encryption_unavailable');
  return sdk;
}

interface Sender {
  material?: CryptoKey;
}
interface Sink {
  identity: string;
  publication: Publication;
  track: MediaStreamTrack;
  audio?: HTMLAudioElement;
  video?: string;
}
export interface GroupSession {
  state: (state: string) => void;
  peer: PeerSession;
  room?: Room;
  worker?: Worker;
  keys?: KeyProvider;
  identity: string;
  senders: Map<string, Sender>;
  sinks: Map<string, Sink>;
  joined: boolean;
  closed: boolean;
  ready?: () => void;
}

export function groupAvailable(): boolean {
  return (
    peerAvailable() &&
    typeof Worker !== 'undefined' &&
    typeof crypto !== 'undefined' &&
    !!crypto.subtle &&
    (typeof RTCRtpScriptTransform !== 'undefined' || encodedStreams())
  );
}

export function groupOpen(state: GroupSession['state'], video: PeerSession['video']): GroupSession {
  const peer = peerOpen(
    (value) => finish(session, value === 'closed' ? 'closed' : 'failed'),
    video,
  );
  const session: GroupSession = {
    state,
    peer,
    identity: '',
    senders: new Map(),
    sinks: new Map(),
    joined: false,
    closed: false,
  };
  return session;
}

function check(session: GroupSession): void {
  if (session.closed) throw new Error('call_closed');
}

function validate(identity: string, key: string): void {
  if (!identity.trim() || identity === 'local' || key.length !== 64 || !/^[0-9a-f]+$/.test(key))
    throw new Error('invalid_sender');
}

export async function groupCapture(session: GroupSession, video: boolean): Promise<void> {
  check(session);
  try {
    if (!groupAvailable()) throw new Error('encryption_unavailable');
    await liveKit();
    await peerCapture(session.peer, video);
  } catch {
    finish(session, 'failed');
    throw new Error('capture_unavailable');
  }
}

function stop(session: GroupSession, id: string, track?: MediaStreamTrack): void {
  const sink = session.sinks.get(id);
  if (!sink || (track && track !== sink.track)) return;
  session.sinks.delete(id);
  sink.track.enabled = false;
  if (sink.audio) {
    sink.audio.pause();
    sink.audio.srcObject = null;
  }
  if (sink.video) {
    removePeerVideo(sink.video);
    session.peer.video(sink.identity, '');
  }
}

function stopParticipant(session: GroupSession, identity: string): void {
  stop(session, `audio:${identity}`);
  stop(session, `video:${identity}`);
}

function finish(session: GroupSession, state: 'failed' | 'closed'): void {
  if (session.closed) return;
  session.closed = true;
  session.joined = false;
  session.ready?.();
  session.senders.clear();
  for (const id of session.sinks.keys()) stop(session, id);
  peerClose(session.peer);
  const { room, worker } = session;
  session.room = undefined;
  session.keys = undefined;
  session.worker = undefined;
  if (room) void room.disconnect(false).catch(() => undefined);
  worker?.terminate();
  session.state(state);
}

function encrypted(pub: Publication): boolean {
  // Encryption.Type.GCM, not NONE or a custom transform.
  return pub.isEncrypted && pub.encryption === 1;
}

function approved(session: GroupSession, pub: Publication, participant: Participant): boolean {
  const room = session.room;
  return !!(
    session.joined &&
    room?.isE2EEEnabled &&
    room.localParticipant.identity === session.identity &&
    session.senders.get(participant.identity)?.material &&
    encrypted(pub) &&
    room.remoteParticipants.get(participant.identity) === participant &&
    participant.trackPublications.get(pub.trackSid) === pub &&
    (pub.source === 'microphone' || pub.source === 'camera')
  );
}

function receive(
  session: GroupSession,
  publication: Publication,
  participant: Participant,
  received?: Track,
): void {
  const allowed = approved(session, publication, participant);
  const track = received?.mediaStreamTrack;
  if (session.closed || (track && publication.track && publication.track !== received)) {
    if (track) track.enabled = false;
    return;
  }
  if (!track) {
    publication.setSubscribed(allowed);
    return;
  }
  const identity = participant.identity;
  const id = `${track.kind}:${identity}`;
  const audio = track.kind === 'audio';
  const expected = audio
    ? publication.source === 'microphone'
    : track.kind === 'video' && publication.source === 'camera';
  if (!allowed || !expected || publication.isMuted) {
    stop(session, id, track);
    track.enabled = false;
    if (!allowed || !expected) publication.setSubscribed(false);
    return;
  }
  if (session.sinks.get(id)?.track === track) return;
  stop(session, id);
  if (session.closed || !session.senders.has(identity)) {
    track.enabled = false;
    return;
  }
  track.enabled = true;
  const sink: Sink = { identity, publication, track };
  session.sinks.set(id, sink);
  if (audio) {
    const element = document.createElement('audio');
    sink.audio = element;
    element.muted = session.peer.silent;
    element.srcObject = new MediaStream([track]);
    void element.play().catch(() => {
      if (session.sinks.get(id) === sink) finish(session, 'failed');
    });
  } else {
    sink.video = registerPeerVideo(track, false);
    session.peer.video(identity, sink.video);
  }
}

function subscribe(session: GroupSession, participant: Participant): void {
  for (const pub of participant.trackPublications.values()) {
    if (pub.track && approved(session, pub, participant)) pub.setSubscribed(true);
    receive(session, pub, participant, pub.track);
  }
}

export function groupDeny(session: GroupSession, identity: string): void {
  session.senders.delete(identity);
  stopParticipant(session, identity);
  const participant = session.room?.remoteParticipants.get(identity);
  if (participant) subscribe(session, participant);
}

export async function groupAllow(
  session: GroupSession,
  identity: string,
  key: string,
): Promise<void> {
  check(session);
  try {
    validate(identity, key);
    if (identity === session.identity) throw new Error('invalid_sender');
    if (session.senders.has(identity)) groupDeny(session, identity);
    const sender: Sender = {};
    session.senders.set(identity, sender);
    const sdk = await liveKit();
    if (session.senders.get(identity) !== sender) return;
    const material = await sdk.createKeyMaterialFromString(key);
    check(session);
    // A revocation or newer key installation wins across every suspension.
    if (session.senders.get(identity) !== sender) return;
    session.keys?.onSetEncryptionKey(material, identity, 0);
    sender.material = material;
    const participant = session.room?.remoteParticipants.get(identity);
    if (participant && session.joined) subscribe(session, participant);
  } catch {
    finish(session, 'failed');
    throw new Error('group_key_unavailable');
  }
}

function listen(session: GroupSession, room: Room): void {
  const fail = () => finish(session, 'failed');
  const reconnecting = () => {
    if (!session.joined) return;
    session.joined = false;
    for (const id of session.sinks.keys()) stop(session, id);
    session.state('disconnected');
  };
  const refresh = (pub: Publication, participant: Participant) => {
    if (participant === room.localParticipant) {
      if (!encrypted(pub)) fail();
    } else receive(session, pub, participant, pub.track);
  };
  room
    .on('disconnected', fail)
    .on('encryptionError', fail)
    .on('participantEncryptionStatusChanged', (enabled: boolean, person: Participant) => {
      if (session.closed) return;
      if (person === room.localParticipant) {
        if (enabled) session.ready?.();
        else fail();
      } else if (!enabled && room.remoteParticipants.get(person.identity) === person) {
        groupDeny(session, person.identity);
      }
    })
    .on('reconnecting', reconnecting)
    .on('signalReconnecting', reconnecting)
    .on('reconnected', () => {
      if (session.closed) return;
      if (!room.isE2EEEnabled || room.localParticipant.identity !== session.identity) return fail();
      session.joined = true;
      for (const person of room.remoteParticipants.values()) subscribe(session, person);
      session.state('connected');
    })
    .on('participantDisconnected', (person: Participant) => {
      const current = room.remoteParticipants.get(person.identity);
      if (!current || current === person) groupDeny(session, person.identity);
    })
    .on('trackPublished', refresh)
    .on('trackMuted', refresh)
    .on('trackUnmuted', refresh)
    .on('trackUnpublished', (pub: Publication) => {
      for (const [id, sink] of session.sinks) if (sink.publication === pub) stop(session, id);
    })
    .on('localTrackPublished', (pub: Publication) => {
      if (!encrypted(pub)) fail();
    })
    .on('trackSubscribed', (received: Track, pub: Publication, participant: Participant) => {
      receive(session, pub, participant, received);
    })
    .on('trackUnsubscribed', (received: Track, _pub: Publication, person: Participant) => {
      const track = received.mediaStreamTrack;
      stop(session, `${track.kind}:${person.identity}`, track);
    });
}

async function publish(session: GroupSession, track: MediaStreamTrack): Promise<void> {
  const room = session.room;
  if (session.closed || !room?.isE2EEEnabled || room.localParticipant.identity !== session.identity)
    throw new Error('encryption_unavailable');
  const pub = await room.localParticipant.publishTrack(track, {
    source: track.kind === 'audio' ? 'microphone' : 'camera',
    simulcast: false,
  });
  check(session);
  if (!encrypted(pub) || !room.isE2EEEnabled) throw new Error('encryption_unavailable');
}

export async function groupConnect(
  session: GroupSession,
  url: string,
  token: string,
  identity: string,
  key: string,
  servers: string,
  relayOnly: boolean,
): Promise<void> {
  check(session);
  if (session.identity || !session.peer.local) throw new Error('capture_unavailable');
  try {
    validate(identity, key);
    if (session.senders.has(identity) || !token.trim() || new URL(url).protocol !== 'wss:')
      throw new Error('invalid_room');
    session.identity = identity;
    session.state('connecting');
    const rtcConfig: RTCConfiguration = {
      iceServers: iceServers(servers, relayOnly),
      iceTransportPolicy: relayOnly ? 'relay' : 'all',
    };
    const [sdk, { makeGroupWorker }] = await Promise.all([
      liveKit(),
      import('./vendor/livekit-group-worker'),
    ]);
    const localKey = await sdk.createKeyMaterialFromString(key);
    check(session);
    const keys = new sdk.BaseKeyProvider({
      sharedKey: false,
      ratchetWindowSize: 0,
      failureTolerance: -1,
      keySize: 128,
    });
    keys.onSetEncryptionKey(localKey, identity, 0);
    for (const [sender, grant] of session.senders) {
      if (grant.material) keys.onSetEncryptionKey(grant.material, sender, 0);
    }
    session.keys = keys;
    const worker = makeGroupWorker();
    session.worker = worker;
    worker.addEventListener('error', () => finish(session, 'failed'));
    worker.addEventListener('messageerror', () => finish(session, 'failed'));
    const room = new sdk.Room({
      encryption: { keyProvider: keys, worker },
      adaptiveStream: false,
      dynacast: false,
    });
    session.room = room;
    listen(session, room);
    await room.setE2EEEnabled(true);
    check(session);
    await room.connect(url, token, { autoSubscribe: false, rtcConfig });
    // The local cryptor's worker acknowledgement can arrive after the signal
    // connection. Never publish until the SDK has actually confirmed it.
    if (!session.closed && !room.isE2EEEnabled) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => finish(session, 'failed'), 5000);
        session.ready = () => {
          clearTimeout(timer);
          session.ready = undefined;
          resolve();
        };
      });
    }
    check(session);
    for (const track of session.peer.local.getTracks()) await publish(session, track);
    check(session);
    session.joined = true;
    for (const person of room.remoteParticipants.values()) subscribe(session, person);
    session.state('connected');
  } catch {
    finish(session, 'failed');
    throw new Error('group_connection_failed');
  }
}

export function groupMuted(session: GroupSession, muted: boolean): void {
  peerMuted(session.peer, muted);
}

export function groupOutputMuted(session: GroupSession, muted: boolean): void {
  session.peer.silent = muted;
  for (const sink of session.sinks.values()) if (sink.audio) sink.audio.muted = muted;
}

export async function groupCamera(session: GroupSession, enabled: boolean): Promise<void> {
  check(session);
  const { peer, room } = session;
  const local = peer.local;
  if (!local || !room || !session.joined || peer.changing) throw new Error('camera_unavailable');
  const previous = local.getVideoTracks()[0];
  if (!!previous === enabled) return;
  peer.changing = true;
  let publishing = false;
  try {
    if (previous) {
      publishing = true;
      local.removeTrack(previous);
      previous.stop();
      show(peer, 'local');
      await room.localParticipant.unpublishTrack(previous);
    } else {
      const video = await capture(peer, false, true);
      const next = video.getVideoTracks()[0];
      if (!next) throw new Error('camera_unavailable');
      if (session.closed || !session.joined) {
        next.stop();
        throw new Error('camera_unavailable');
      }
      publishing = true;
      local.addTrack(next);
      await publish(session, next);
      show(peer, 'local', next);
    }
  } catch {
    // Refusing a new camera prompt must not end an existing voice call.
    // Once a publication starts, failure is terminal.
    if (publishing) finish(session, 'failed');
    throw new Error('camera_unavailable');
  } finally {
    peer.changing = false;
  }
}

export function groupSpeaker(_session: GroupSession, _enabled: boolean): boolean {
  return false;
}

export function groupClose(session: GroupSession): void {
  finish(session, 'closed');
}
