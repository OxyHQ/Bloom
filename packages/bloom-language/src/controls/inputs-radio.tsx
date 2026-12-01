/** Bloom `RadioGroup` (the input family's, re-exported by controls/inputs.tsx). */
import { createElement, type ReactElement } from 'react';
import { RadioGroup as BloomRadioGroup } from '@oxy.so/bloom/radio';
import type { ThemeColors } from '@oxy.so/bloom/theme';

import type { Binding } from '../binding';
import {
  isSurfaceFill,
  type Palette,
  paletteColor,
  type Surface,
  surfaced,
  withSurface,
} from '../paint';
import { type Child, Node } from '../node';
import type { ColorName } from '../tokens';
import { type ControlRenderer, defineControl, lastOf } from './draw';
import type { OptionChild, RadioGroupView, Selection } from './inputs';
import { type ChoiceProps, optionsOf, optionValue } from './inputs-options';

/** Bloom `RadioGroup`: the selection is one of its options' values. */
export function RadioGroup<V extends string>(
  selection: Binding<V> | Selection<V>,
  ...options: OptionChild<V>[]
): RadioGroupView {
  defineControl('radioGroup', radioGroup);
  return new Node('radioGroup', { selection } satisfies ChoiceProps<V>, options as Child[]);
}

/** A radio option as data, its swatch colours as roles the theme paints. */
interface RadioOptionOf {
  readonly value: string;
  readonly label: string;
  readonly description: string | undefined;
  readonly disabled: boolean | undefined;
  readonly testID: string | undefined;
  readonly tint?: ColorName;
  readonly foreground?: ColorName;
}

/** A group's options with their swatches' colours painted from a palette, as an app hands Bloom them. */
function paintedOptions(options: readonly RadioOptionOf[], colors: ThemeColors) {
  return options.map(({ tint, foreground, ...option }) => ({
    ...option,
    color: tint === undefined ? undefined : paletteColor(colors, tint),
    foreground: foreground === undefined ? undefined : paletteColor(colors, foreground),
  }));
}

/**
 * Bloom's `RadioGroup` whose swatches paint the surface fill, drawn under
 * `OnSurface`, which hands it the fill: its options painted in its tree's palette.
 */
function SurfaceRadioGroup({
  options,
  palette,
  surface,
  ...props
}: Record<string, unknown> & {
  options: readonly RadioOptionOf[];
  palette: Palette;
  surface?: Surface;
}): ReactElement {
  return createElement(BloomRadioGroup, {
    ...props,
    options: paintedOptions(options, withSurface(palette.paint, surface)),
  });
}

const radioGroup: ControlRenderer = (d) => {
  const [value, setValue] = (d.node.props as ChoiceProps).selection;
  const options = optionsOf(d.node.children).map(({ node, props }): RadioOptionOf => {
    const tint = lastOf(node, 'tint')?.value as ColorName | undefined;
    const foreground = lastOf(node, 'foreground')?.value as ColorName | undefined;
    return {
      value: props.value,
      label: props.label,
      description: optionValue(node, 'description') as string | undefined,
      disabled: optionValue(node, 'disabled') as boolean | undefined,
      testID: optionValue(node, 'testID') as string | undefined,
      ...(tint === undefined ? null : { tint }),
      ...(foreground === undefined ? null : { foreground }),
    };
  });
  const painted = options.some(
    (option) => option.tint !== undefined || option.foreground !== undefined,
  );
  // A swatch of the surface fill reads it where the group is drawn (`OnSurface`).
  const onSurface = options.some(
    (option) => isSurfaceFill(option.tint) || isSurfaceFill(option.foreground),
  );
  const props = {
    key: d.key,
    label: d.label,
    value,
    onValueChange: setValue,
    options,
    variant: d.own('style')?.value,
    size: d.own('size')?.value,
    tone: d.own('tint')?.value,
    disabled: d.own('disabled')?.value,
    testID: d.testID,
  };
  if (onSurface)
    return d.component(...surfaced(SurfaceRadioGroup, { ...props, palette: d.palette }, true));
  // Swatches of the theme's roles are painted from the tree's palette, as an app paints them.
  return d.component(
    BloomRadioGroup,
    painted ? { ...props, options: paintedOptions(options, d.palette.paint) } : props,
  );
};
