// The slice of hls.js 1.7.4 (`hls.light.min.js`, vendored) that `video-hls.ts` drives. Not embedded (a declaration file).

export interface HlsLevelInfo {
  readonly width: number;
  readonly height: number;
  readonly bitrate: number;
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
  autoStartLoad?: boolean;
}

export default class Hls {
  static isSupported(): boolean;
  static readonly Events: {
    readonly MANIFEST_PARSED: 'hlsManifestParsed';
    readonly LEVEL_SWITCHED: 'hlsLevelSwitched';
    readonly LEVELS_UPDATED: 'hlsLevelsUpdated';
    readonly MEDIA_ATTACHED: 'hlsMediaAttached';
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
  loadSource(url: string): void;
  attachMedia(media: HTMLMediaElement): void;
  startLoad(startPosition?: number): void;
  stopLoad(): void;
  recoverMediaError(): void;
  destroy(): void;
  on(event: string, listener: (event: string, data: never) => void): void;
}
