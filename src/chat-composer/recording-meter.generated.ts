// Generated from RecordingMeter.bloom by scripts/generate-chat-composer.mjs.

export interface RecordingBand {
  readonly height: number;
  readonly periodMS: number;
  readonly webOffsetMS: number;
}

export const bandWidth = 2.5;

export const bandGap = 2.5;

export const minimumScale = 0.4;

export const restingScale = 0.7;

export const recordingBands: readonly RecordingBand[] = [{ height: 8.0, periodMS: 900, webOffsetMS: -400 }, { height: 15.0, periodMS: 700, webOffsetMS: -150 }, { height: 11.0, periodMS: 1050, webOffsetMS: -600 }, { height: 14.0, periodMS: 800, webOffsetMS: -300 }];
