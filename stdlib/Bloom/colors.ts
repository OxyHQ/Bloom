// `ColorPresets.bloom`'s: Bloom's colour presets by name, the runtime's own registry (the paint engine's lists, `theme.ts`), which
// every DOM build, `bloom dev web` and `bloom test` resolve to the copy embedded in the compiler: nothing installed is read.
export {
  colorPresetNamed,
  colorPresetNames,
  handleColorPresetNames,
  premiumColorPresetNames,
} from '@oxy.so/bloom-language/dom';
