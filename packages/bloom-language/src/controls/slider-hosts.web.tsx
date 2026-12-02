/**
 * The web: Bloom's sliders load with the first slider drawn, not with the page. A page's bundle
 * holds every control its views might draw, so `@oxy.so/bloom/slider` (about 15 KB minified)
 * sat in the boot chunk of an app whose settings draw one (Mention's `__common`). An app that
 * draws Bloom's slider itself loads it with `import('@oxy.so/bloom/slider')` too, so both share
 * one chunk.
 *
 * Until the chunk is in, a slider draws its box: the label, and the track region with the
 * value's room above it, at their sizes (`Slider.tsx`'s `TRACK_REGION`, `BUBBLE_SPACE` and
 * 8 between them), so nothing moves when the track arrives.
 */
import { type ComponentProps, createElement, useEffect, useState } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import type { RangeSlider, Slider } from '@oxy.so/bloom/slider';
import { Text } from '@oxy.so/bloom/typography';

type SliderModule = typeof import('@oxy.so/bloom/slider');

const TRACK_REGION = 32;
const BUBBLE_SPACE = 32;

let loading: Promise<SliderModule> | undefined;
let loaded: SliderModule | undefined;

function sliders(): Promise<SliderModule> {
  loading ??= import('@oxy.so/bloom/slider').then((module) => {
    loaded = module;
    return module;
  });
  return loading;
}

/** Loads Bloom's slider module, so a slider drawn after it draws at once. */
export function loadSliders(): Promise<void> {
  return sliders().then(() => undefined);
}

/** Bloom's slider module once it is in (at once when it already is); loads it otherwise. */
function useSliders(): SliderModule | undefined {
  const [module, setModule] = useState(loaded);
  useEffect(() => {
    if (module === undefined) sliders().then(setModule);
  }, [module]);
  return module;
}

interface BoxProps {
  label?: string;
  showTooltip?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A slider's box while its chunk loads: its label and its track's room, with no track. */
function SliderBox({ label, showTooltip = true, disabled, style, testID }: BoxProps) {
  return createElement(
    View,
    {
      testID,
      style: [{ width: '100%', minWidth: 0, flexDirection: 'column', gap: 8 }, style],
    },
    label == null
      ? null
      : createElement(
          Text,
          {
            variant: 'body-medium',
            style: disabled ? { opacity: 0.5 } : undefined,
            importantForAccessibility: 'no',
            accessibilityElementsHidden: true,
          },
          label,
        ),
    createElement(View, {
      style: { width: '100%', height: TRACK_REGION, marginTop: showTooltip ? BUBBLE_SPACE : 0 },
    }),
  );
}

/** Bloom's `Slider`, loaded with the first one drawn. */
export function SliderHost(props: ComponentProps<typeof Slider>) {
  const module = useSliders();
  return module === undefined
    ? createElement(SliderBox, props as BoxProps)
    : createElement(module.Slider, props);
}

/** Bloom's `RangeSlider`, loaded with the first slider drawn. */
export function RangeSliderHost(props: ComponentProps<typeof RangeSlider>) {
  const module = useSliders();
  return module === undefined
    ? createElement(SliderBox, props as BoxProps)
    : createElement(module.RangeSlider, props);
}
