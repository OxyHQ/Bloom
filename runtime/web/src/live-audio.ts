// `LiveAudioRoom` (LiveAudio.bloom) on the web: a live audio room on a LiveKit server (an SFU over WebRTC), through livekit-client
// 2.26.2, the library Mention's web app ran its live rooms on (`@syra.fm/sdk`'s `useRoomAudio`). It is vendored (`vendor/livekit-client.min.js`,
// its licence beside it) and loaded only when a program joins a room, as a chunk of its own: a page that never joins one never fetches it.
//
// One room per `liveAudioOpen`: it connects with the server's URL and the participant's token (the app's backend mints it; this file
// never sees how), plays every remote participant's audio through an `<audio>` element of its own, and tells the program its state
// (`connecting`, `connected`, `reconnecting`, `disconnected`, the last once and last), who else is in the room (their identities) and who
// is speaking now. The microphone is published only when the program asks (`liveAudioMicrophone`), so a listener never opens it.

import type { RemoteTrack, Room } from './vendor/livekit-client.min.js';

type RoomClass = typeof import('./vendor/livekit-client.min.js').Room;

/** What the runtime keeps of one room. */
export interface LiveAudioSession {
  room: Room | undefined;
  /** `connecting`, `connected`, `reconnecting` or `disconnected` (said once, last). */
  state: string;
  /** The program left (or its task's signal ended): nothing more is told but `disconnected`. */
  left: boolean;
  /** The `<audio>` playing each remote track, by its id. */
  audio: Map<string, HTMLMediaElement>;
  /** Ends the room for the program: `disconnected`, told once. */
  end: () => void;
}

const importRoom = (): Promise<RoomClass> =>
  import('./vendor/livekit-client.min.js').then((module) => module.Room);
let loader: () => Promise<RoomClass> = importRoom;

/** Tests: what loads livekit-client's `Room` (`null` restores the vendored chunk). */
export function setLiveKitLoader(next: (() => Promise<RoomClass>) | null): void {
  loader = next ?? importRoom;
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message || error.name : String(error);

function stopAudio(session: LiveAudioSession): void {
  for (const element of session.audio.values()) {
    element.pause();
    element.srcObject = null;
    element.remove();
  }
  session.audio.clear();
}

/** Joins the room at `url` with `token`; every event reaches its closure, `disconnected` last and once. */
export function liveAudioOpen(
  url: string,
  token: string,
  signal: AbortSignal | undefined,
  onState: (state: string) => void,
  onParticipants: (identities: string[]) => void,
  onSpeakers: (identities: string[]) => void,
  onError: (message: string) => void,
): LiveAudioSession {
  const session: LiveAudioSession = {
    room: undefined,
    state: 'connecting',
    left: false,
    audio: new Map(),
    end: () => tell('disconnected'),
  };
  const tell = (state: string) => {
    if (session.state === 'disconnected' || session.state === state) return;
    session.state = state;
    if (state === 'disconnected') {
      stopAudio(session);
      signal?.removeEventListener('abort', leave);
    }
    onState(state);
  };
  const leave = () => liveAudioLeave(session);
  if (signal?.aborted) {
    session.left = true;
    queueMicrotask(session.end);
    return session;
  }
  signal?.addEventListener('abort', leave, { once: true });
  // Told after the call returns, never inside it: a program that draws what it is told would draw again mid-call.
  queueMicrotask(() => {
    if (!session.left) onState('connecting');
  });
  loader()
    .then((RoomOf) => {
      if (session.left) return;
      const room = new RoomOf({ adaptiveStream: true, dynacast: true });
      session.room = room;
      const people = () => {
        if (!session.left)
          onParticipants([...room.remoteParticipants.values()].map((p) => p.identity));
      };
      room
        .on('connected', () => {
          if (session.left) return;
          tell('connected');
          people();
        })
        .on('reconnecting', () => {
          if (!session.left) tell('reconnecting');
        })
        .on('reconnected', () => {
          if (!session.left) tell('connected');
        })
        .on('disconnected', () => tell('disconnected'))
        .on('participantConnected', people)
        .on('participantDisconnected', people)
        .on('activeSpeakersChanged', (speakers: { identity: string }[]) => {
          if (!session.left) onSpeakers(speakers.map((speaker) => speaker.identity));
        })
        .on('trackSubscribed', (track: RemoteTrack) => {
          if (track.kind !== 'audio' || session.left) return;
          session.audio.set(track.sid ?? '', track.attach());
        })
        .on('trackUnsubscribed', (track: RemoteTrack) => {
          if (track.kind !== 'audio') return;
          track.detach();
          session.audio.delete(track.sid ?? '');
        });
      return room.connect(url, token);
    })
    .catch((error: unknown) => {
      if (session.left) return;
      onError(errorMessage(error));
      session.room = undefined;
      tell('disconnected');
    });
  return session;
}

/**
 * Publishes the microphone (`on`) or stops it: `on` or `off` once done, `denied` when the person refused the microphone, `unavailable`
 * when the room is not connected or the device has none.
 */
export async function liveAudioMicrophone(session: LiveAudioSession, on: boolean): Promise<string> {
  const room = session.room;
  if (!room || session.left || session.state !== 'connected') return on ? 'unavailable' : 'off';
  try {
    await room.localParticipant.setMicrophoneEnabled(on);
    return on ? 'on' : 'off';
  } catch (error) {
    return error instanceof Error && error.name === 'NotAllowedError' ? 'denied' : 'unavailable';
  }
}

/** Leaves the room: its audio stops, the microphone closes, and `disconnected` is told once, after the call returns. */
export function liveAudioLeave(session: LiveAudioSession): void {
  if (session.left) return;
  session.left = true;
  const room = session.room;
  if (room) void room.disconnect(true).catch(() => undefined);
  stopAudio(session);
  queueMicrotask(session.end);
}

/** The room's state now. */
export function liveAudioState(session: LiveAudioSession): string {
  return session.left ? 'disconnected' : session.state;
}
