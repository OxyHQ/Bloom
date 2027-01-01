// PeerMedia.bloom. One owner holds capture, playback and the WebRTC connection.
// A view is only a sink: minimising a call must not reopen a camera or a microphone.
import { bind, el } from './core';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

type Side = 'local' | 'remote';
interface Feed {
  stream: MediaStream;
  mirror: boolean;
  views: Set<HTMLVideoElement>;
}
const feeds = new Map<string, Feed>();
let nextTrack = 0;

export function PeerVideo(token: Value<string>): BloomElement {
  const view = el('video', 'bl-peer-video');
  view.autoplay = true;
  view.playsInline = true;
  view.muted = true; // Audio belongs to the session, never to a video tile.
  view.setAttribute('aria-hidden', 'true');
  view.style.objectFit = 'cover';
  view.style.display = 'block';
  view.style.width = '100%';
  view.style.height = '100%';
  let current: Feed | undefined;
  const release = () => {
    current?.views.delete(view);
    view.srcObject = null;
    current = undefined;
  };
  bind(token, (id) => {
    release();
    current = feeds.get(id);
    if (!current) return;
    current.views.add(view);
    view.style.transform = current.mirror ? 'scaleX(-1)' : '';
    view.srcObject = current.stream;
  });
  onCleanup(release);
  return view;
}

export interface PeerSession {
  state: (value: string) => void;
  video: (side: string, id: string) => void;
  local?: MediaStream;
  remote?: MediaStream;
  audio?: HTMLAudioElement;
  pc?: RTCPeerConnection;
  sender?: RTCRtpSender;
  showing: Partial<Record<Side, string>>;
  closing: AbortController;
  capturing: boolean;
  changing: boolean;
  muted: boolean;
  silent: boolean;
}

export function peerAvailable(): boolean {
  return (
    typeof RTCPeerConnection !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  );
}

export function peerOpen(state: PeerSession['state'], video: PeerSession['video']): PeerSession {
  const session: PeerSession = {
    state,
    video,
    showing: {},
    closing: new AbortController(),
    capturing: false,
    changing: false,
    muted: false,
    silent: false,
  };
  // pagehide also fires before a document enters the back-forward cache.
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => peerClose(session), {
      once: true,
      signal: session.closing.signal,
    });
  }
  return session;
}

function check(session: PeerSession): void {
  if (session.closing.signal.aborted) throw new Error('call_closed');
}

export function registerPeerVideo(track: MediaStreamTrack, mirror: boolean): string {
  const id = `video-${++nextTrack}`;
  feeds.set(id, { stream: new MediaStream([track]), mirror, views: new Set() });
  return id;
}

export function removePeerVideo(id: string): void {
  const feed = feeds.get(id);
  if (!feed) return;
  for (const view of feed.views) view.srcObject = null;
  feed.views.clear();
  feeds.delete(id);
}

export function show(session: PeerSession, side: Side, track?: MediaStreamTrack): void {
  const previous = session.showing[side];
  if (previous) {
    removePeerVideo(previous);
    delete session.showing[side];
  }
  if (track && !session.closing.signal.aborted) {
    const id = registerPeerVideo(track, side === 'local');
    session.showing[side] = id;
    session.video(side, id);
  } else if (previous) session.video(side, '');
}

function stop(stream?: MediaStream): void {
  if (stream) for (const track of stream.getTracks()) track.stop();
}

export async function capture(
  session: PeerSession,
  audio: boolean,
  video: boolean,
): Promise<MediaStream> {
  check(session);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: audio ? { echoCancellation: true, noiseSuppression: true } : false,
    video: video ? { facingMode: 'user', width: { ideal: 720 }, frameRate: { ideal: 30 } } : false,
  });
  if (
    session.closing.signal.aborted ||
    (audio && !stream.getAudioTracks().length) ||
    (video && !stream.getVideoTracks().length)
  ) {
    stop(stream);
    throw new Error('capture_unavailable');
  }
  for (const track of stream.getTracks()) {
    track.onended = () => {
      if (!session.closing.signal.aborted && session.local?.getTracks().includes(track))
        session.state('failed');
    };
  }
  return stream;
}

export async function peerCapture(session: PeerSession, video: boolean): Promise<void> {
  check(session);
  if (session.capturing || session.local || !peerAvailable())
    throw new Error('capture_unavailable');
  session.capturing = true;
  try {
    const stream = await capture(session, true, video);
    if (session.closing.signal.aborted) stop(stream);
    check(session);
    session.local = stream;
    for (const audio of stream.getAudioTracks()) audio.enabled = !session.muted;
    show(session, 'local', stream.getVideoTracks()[0]);
  } finally {
    session.capturing = false;
  }
}

export function iceServers(json: string, relayOnly: boolean): RTCIceServer[] {
  const servers: RTCIceServer[] = JSON.parse(json);
  if (
    !Array.isArray(servers) ||
    servers.length > 8 ||
    !servers.every(
      (server) =>
        Array.isArray(server?.urls) &&
        server.urls.length > 0 &&
        server.urls.length <= 8 &&
        server.urls.every(
          (url) => typeof url === 'string' && /^(?:stun|turn)s?:[^\s]+$/i.test(url),
        ),
    )
  ) {
    throw new Error('invalid_servers');
  }
  if (
    relayOnly &&
    !servers.some((s) => Array.isArray(s.urls) && s.urls.some((url) => /^turns?:/i.test(url)))
  ) {
    throw new Error('relay_unavailable');
  }
  return servers;
}

function playRemote(session: PeerSession, track: MediaStreamTrack): void {
  if (session.closing.signal.aborted) return;
  const remote = session.remote ?? new MediaStream();
  session.remote = remote;
  if (remote.getTracks().includes(track)) return;
  remote.addTrack(track);
  if (track.kind === 'video') {
    const update = () => {
      if (!session.closing.signal.aborted)
        show(session, 'remote', track.muted || track.readyState === 'ended' ? undefined : track);
    };
    track.onunmute = update;
    track.onmute = update;
    track.onended = update;
    update();
    return;
  }
  const audio = session.audio ?? el('audio');
  session.audio = audio;
  audio.autoplay = true;
  audio.muted = session.silent;
  audio.srcObject = remote;
  void audio.play().catch(() => {
    if (!session.closing.signal.aborted) session.state('failed');
  });
}

export async function peerConnect(
  session: PeerSession,
  servers: string,
  relayOnly: boolean,
): Promise<void> {
  check(session);
  if (!session.local || session.pc) throw new Error('invalid_media_state');
  const pc = new RTCPeerConnection({
    iceServers: iceServers(servers, relayOnly),
    iceTransportPolicy: relayOnly ? 'relay' : 'all',
    bundlePolicy: 'max-bundle',
  });
  session.pc = pc;
  pc.onconnectionstatechange = () => {
    if (session.closing.signal.aborted) return;
    const state = pc.connectionState;
    if (state !== 'new') session.state(state);
  };
  pc.ontrack = (event) => playRemote(session, event.track);
  for (const track of session.local.getTracks()) {
    const sender = pc.addTrack(track, session.local);
    if (track.kind === 'video') session.sender = sender;
  }
}

function connection(session: PeerSession): RTCPeerConnection {
  check(session);
  if (!session.pc) throw new Error('invalid_media_state');
  return session.pc;
}

function authenticated(sdp: string): string {
  // The signalling host authenticates the description. WebRTC verifies
  // the certificate against its fingerprint during the DTLS handshake.
  if (
    !sdp ||
    sdp.length > 64000 ||
    !/^a=fingerprint:sha-(?:256|384|512) [A-F0-9:]+\r?$/im.test(sdp)
  ) {
    throw new Error('invalid_description');
  }
  return sdp;
}

// One authenticated message per description. Include gathered candidates in
// that message so a remote device never receives candidates before the offer.
async function describe(
  session: PeerSession,
  description: RTCSessionDescriptionInit,
): Promise<string> {
  const pc = connection(session);
  await pc.setLocalDescription(description);
  check(session);
  // A mobile network change can complete a round without any route. Wait
  // for the first usable description within the same overall deadline.
  const gathered = () =>
    pc.iceGatheringState === 'complete' && /^a=candidate:/m.test(pc.localDescription?.sdp ?? '');
  if (!gathered()) {
    await new Promise<void>((resolve, reject) => {
      const signal = session.closing.signal;
      function finish() {
        clearTimeout(deadline);
        signal.removeEventListener('abort', finish);
        pc.removeEventListener('icegatheringstatechange', progress);
        pc.removeEventListener('icecandidate', progress);
        if (signal.aborted) reject(new Error('call_closed'));
        else resolve();
      }
      function progress() {
        if (gathered()) finish();
      }
      const deadline = setTimeout(finish, 8500);
      pc.addEventListener('icegatheringstatechange', progress);
      pc.addEventListener('icecandidate', progress);
      signal.addEventListener('abort', finish, { once: true });
      progress();
    });
  }
  check(session);
  const sdp = authenticated(pc.localDescription?.sdp ?? '');
  if (!/^a=candidate:/m.test(sdp)) throw new Error('no_candidates');
  return sdp;
}

export async function peerOffer(session: PeerSession): Promise<string> {
  return describe(session, await connection(session).createOffer());
}

export async function peerAnswer(session: PeerSession, offer: string): Promise<string> {
  const pc = connection(session);
  await pc.setRemoteDescription({ type: 'offer', sdp: authenticated(offer) });
  check(session);
  return describe(session, await pc.createAnswer());
}

export async function peerAccept(session: PeerSession, answer: string): Promise<void> {
  await connection(session).setRemoteDescription({ type: 'answer', sdp: authenticated(answer) });
}

export function peerMuted(session: PeerSession, muted: boolean): void {
  session.muted = muted;
  for (const track of session.local?.getAudioTracks() ?? []) track.enabled = !muted;
}

export function peerOutputMuted(session: PeerSession, muted: boolean): void {
  session.silent = muted;
  if (session.audio) session.audio.muted = muted;
}

export function peerSpeaker(_session: PeerSession, _enabled: boolean): boolean {
  // The browser owns output routing.
  return false;
}

export async function peerCamera(session: PeerSession, enabled: boolean): Promise<void> {
  check(session);
  const { local, sender } = session;
  if (!local || !sender || session.changing) throw new Error('camera_unavailable');
  const previous = local.getVideoTracks()[0];
  if (Boolean(previous) === enabled) return;
  session.changing = true;
  try {
    if (previous) {
      local.removeTrack(previous);
      previous.stop();
      show(session, 'local');
      await sender.replaceTrack(null);
    } else {
      const stream = await capture(session, false, true);
      const next = stream.getVideoTracks()[0];
      try {
        check(session);
        if (!next) throw new Error('camera_unavailable');
        await sender.replaceTrack(next);
        check(session);
        local.addTrack(next);
        show(session, 'local', next);
      } catch (error) {
        stop(stream);
        throw error;
      }
    }
  } finally {
    session.changing = false;
  }
}

export function peerClose(session: PeerSession): void {
  if (session.closing.signal.aborted) return;
  session.closing.abort();
  stop(session.local);
  stop(session.remote);
  show(session, 'local');
  show(session, 'remote');
  if (session.audio) session.audio.srcObject = null;
  if (session.pc) {
    session.pc.ontrack = null;
    session.pc.onconnectionstatechange = null;
    session.pc.close();
  }
  session.state('closed');
}
