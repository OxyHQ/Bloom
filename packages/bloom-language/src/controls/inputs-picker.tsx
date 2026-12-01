/** Bloom `Select` (the input family's `Picker`, re-exported by controls/inputs.tsx). */
import type { ReactElement } from 'react';
import type { BloomSize } from '@oxy.so/bloom/appearance';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@oxy.so/bloom/select';

import { type Child, Node } from '../node';
import { type ControlRenderer, defineControl, lastOf, slot } from './draw';
import type { OptionChild, PickerView, Selection } from './inputs';
import { type ChoiceProps, type OptionProps, optionsOf, optionValue } from './inputs-options';

/** Bloom `Select`: the selection is one of its options' values, or none yet. */
export function Picker<V extends string>(
  selection: Selection<V>,
  ...options: OptionChild<V>[]
): PickerView {
  defineControl('picker', picker);
  return new Node('picker', { selection } satisfies ChoiceProps<V>, options as Child[]);
}

/** A picker's option as Bloom's list item: its value, label, state, mark and group. */
interface PickerItem extends OptionProps {
  readonly disabled: boolean | undefined;
  readonly leading: ReactElement | undefined;
  readonly group: string | undefined;
}

/**
 * A picker's row in Bloom's list: its mark, the indicator, then the label. The
 * first row of a group carries the group's heading, as Bloom's grouped select
 * draws it (`SelectContent` keeps a flat list of items).
 */
function pickerRow(item: PickerItem, index: number, items: readonly PickerItem[]): ReactElement {
  const row = (
    <SelectItem
      value={item.value}
      label={item.label}
      disabled={item.disabled}
      leading={item.leading}
    >
      <SelectItemIndicator />
      <SelectItemText>{item.label}</SelectItemText>
    </SelectItem>
  );
  if (item.group === undefined || items[index - 1]?.group === item.group) return row;
  return (
    <SelectGroup>
      <SelectLabel>{item.group}</SelectLabel>
      {row}
    </SelectGroup>
  );
}

/** The trigger's mark: the chosen option's, as `SelectValue` takes a mark that follows the value. */
const chosenMark = (item: unknown) => (item as PickerItem | undefined)?.leading ?? null;

const picker: ControlRenderer = (d) => {
  const [value, setValue] = (d.node.props as ChoiceProps).selection;
  // A picker's placeholder is a text (`PickerView.placeholder`); only a text field's takes `null`.
  const placeholder = d.own('placeholder')?.value as string | undefined;
  const presented = d.own('presented')?.value;
  const items = optionsOf(d.node.children).map(({ node, props, group }): PickerItem => {
    const leading = lastOf(node, 'leadingView')?.value;
    return {
      ...props,
      disabled: optionValue(node, 'disabled') as boolean | undefined,
      leading: leading === undefined ? undefined : (slot(d, leading) as ReactElement),
      group,
    };
  });
  const marked = items.some((item) => item.leading !== undefined);
  return (
    <Select
      key={d.key}
      value={value}
      onValueChange={setValue}
      // Bloom's select is controlled only when `open` is given at all.
      {...(presented === undefined ? null : { open: presented[0], onOpenChange: presented[1] })}
      size={d.own('size')?.value as BloomSize | undefined}
      disabled={d.own('disabled')?.value}
    >
      {d.component(
        SelectTrigger,
        { label: d.label, testID: d.testID },
        <SelectValue placeholder={placeholder} leading={marked ? chosenMark : undefined} />,
        <SelectIcon />,
      )}
      <SelectContent
        label={d.label}
        items={items}
        renderItem={(item, index) => pickerRow(item, index, items)}
      />
    </Select>
  );
};
