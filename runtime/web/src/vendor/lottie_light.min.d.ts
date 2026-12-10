// The slice of lottie-web 5.13.0's light player (`lottie_light.min.js`, vendored) that `lottie.ts` drives. Not embedded (a declaration file).

export type LottieEventName = 'DOMLoaded' | 'complete' | 'data_failed' | 'error' | 'destroy';

export interface LottieAnimation {
  readonly isLoaded: boolean;
  readonly isPaused: boolean;
  readonly totalFrames: number;
  loop: boolean | number;
  play(): void;
  pause(): void;
  setSpeed(speed: number): void;
  goToAndStop(value: number, isFrame?: boolean): void;
  addEventListener(name: LottieEventName, callback: () => void): () => void;
  destroy(): void;
}

export interface LottieOptions {
  container: Element;
  renderer: 'svg';
  loop: boolean;
  autoplay: boolean;
  animationData: unknown;
  rendererSettings?: {
    preserveAspectRatio?: string;
    progressiveLoad?: boolean;
    hideOnTransparent?: boolean;
  };
}

declare const lottie: {
  loadAnimation(options: LottieOptions): LottieAnimation;
};

export default lottie;
