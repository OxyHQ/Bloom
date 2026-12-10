// The slice of livekit-client 2.26.2 (`livekit-client.min.js`, vendored) that `live-audio.ts` drives. Not embedded (a declaration file).

export interface Participant {
  readonly identity: string;
}

export interface LocalParticipant extends Participant {
  setMicrophoneEnabled(enabled: boolean): Promise<unknown>;
}

export interface RemoteTrack {
  readonly kind: string;
  readonly sid?: string;
  attach(): HTMLMediaElement;
  detach(): HTMLMediaElement[];
}

export interface RoomOptions {
  adaptiveStream?: boolean;
  dynacast?: boolean;
}

export declare class Room {
  constructor(options?: RoomOptions);
  readonly state: string;
  readonly remoteParticipants: Map<string, Participant>;
  readonly localParticipant: LocalParticipant;
  on(event: string, listener: (...args: never[]) => void): this;
  connect(url: string, token: string): Promise<void>;
  disconnect(stopTracks?: boolean): Promise<void>;
}
