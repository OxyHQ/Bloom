// Native: Bloom's sliders as they are. A native bundle has no async chunks to split them into.
export { RangeSlider as RangeSliderHost, Slider as SliderHost } from '@oxy.so/bloom/slider';

/** Bloom's slider module, already loaded on native. */
export function loadSliders(): Promise<void> {
  return Promise.resolve();
}
