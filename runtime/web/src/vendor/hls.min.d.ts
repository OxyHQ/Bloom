// The slice of hls.js 1.7.4 (`hls.min.js`, vendored) that `video-hls.ts` drives. Not embedded (a declaration file).

export interface HlsLevelInfo {
  readonly width: number;
  readonly height: number;
  readonly bitrate: number;
}

export interface HlsAudioTrackInfo {
  readonly name?: string;
  readonly lang?: string;
  readonly default?: boolean;
}

export interface HlsErrorData {
  readonly type: string;
  readonly details: string;
  readonly fatal: boolean;
}

export interface HlsConfig {
  maxBufferLength?: number;
  maxMaxBufferLength?: number;
  startPosition?: number;
  capLevelToPlayerSize?: boolean;
  enableWorker?: boolean;
  enableCEA708Captions?: boolean;
  enableWebVTT?: boolean;
  enableIMSC1?: boolean;
  autoStartLoad?: boolean;
}

export default class Hls {
  static isSupported(): boolean;
  static readonly Events: {
    readonly MANIFEST_PARSED: 'hlsManifestParsed';
    readonly LEVEL_SWITCHED: 'hlsLevelSwitched';
    readonly LEVELS_UPDATED: 'hlsLevelsUpdated';
    readonly MEDIA_ATTACHED: 'hlsMediaAttached';
    readonly AUDIO_TRACKS_UPDATED: 'hlsAudioTracksUpdated';
    readonly AUDIO_TRACK_SWITCHED: 'hlsAudioTrackSwitched';
    readonly ERROR: 'hlsError';
  };
  static readonly ErrorTypes: {
    readonly NETWORK_ERROR: 'networkError';
    readonly MEDIA_ERROR: 'mediaError';
  };
  constructor(config?: HlsConfig);
  readonly levels: readonly HlsLevelInfo[];
  currentLevel: number;
  nextLevel: number;
  readonly autoLevelEnabled: boolean;
  /** The audio renditions of the audio group of the level playing, and the index of the one heard (-1 before one is). */
  readonly audioTracks: readonly HlsAudioTrackInfo[];
  audioTrack: number;
  loadSource(url: string): void;
  attachMedia(media: HTMLMediaElement): void;
  startLoad(startPosition?: number): void;
  stopLoad(): void;
  recoverMediaError(): void;
  destroy(): void;
  on(event: string, listener: (event: string, data: never) => void): void;
}
