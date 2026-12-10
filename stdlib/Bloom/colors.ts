// `ColorPresets.bloom`'s: Bloom's colour presets by name, the runtime's own registry (the paint engine's lists, `theme.ts`), which
// every DOM build, `bloom dev web` and `bloom test` resolve to the copy embedded in the compiler: nothing installed is read.
import { colorPresetNamed as presetNamed } from '@oxy.so/bloom-language/dom';

export {
  colorPresetNames,
  handleColorPresetNames,
  premiumColorPresetNames,
} from '@oxy.so/bloom-language/dom';

/** The preset of that name, as `ColorPresets.bloom`'s `ColorPreset` (whose cases are the registry's names); `undefined` for any other. */
export function colorPresetNamed<P extends string>(name: string): P | undefined {
  return presetNamed(name) as P | undefined;
}
