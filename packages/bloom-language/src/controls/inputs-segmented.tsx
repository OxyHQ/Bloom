/** Bloom `SegmentedControl` (the input family's `Segmented`, re-exported by controls/inputs.tsx). */
import {
  SegmentedControl,
  SegmentedControlItem,
  SegmentedControlItemText,
} from '@oxy.so/bloom/segmented-control';

import type { Binding } from '../binding';
import { type Child, Node } from '../node';
import { type ControlRenderer, defineControl } from './draw';
import type { OptionChild, SegmentedView } from './inputs';
import { type ChoiceProps, optionsOf, optionValue } from './inputs-options';

/** Bloom `SegmentedControl`: the selection is one of its options' values. */
export function Segmented<V extends string>(
  selection: Binding<V>,
  ...options: OptionChild<V>[]
): SegmentedView {
  defineControl('segmented', segmented);
  return new Node('segmented', { selection } satisfies ChoiceProps<V>, options as Child[]);
}

const segmented: ControlRenderer = (d) => {
  const [value, setValue] = (d.node.props as ChoiceProps).selection;
  return d.component(
    SegmentedControl,
    {
      key: d.key,
      label: d.label,
      type: d.own('tabs') === undefined ? 'radio' : 'tabs',
      value,
      onValueChange: setValue,
      variant: d.own('style')?.value,
      size: d.own('size')?.value,
      disabled: d.own('disabled')?.value,
      accessibilityHint: d.hint,
      testID: d.testID,
    },
    ...optionsOf(d.node.children).map(({ node, props }) => (
      <SegmentedControlItem
        key={props.value}
        value={props.value}
        disabled={optionValue(node, 'disabled') as boolean | undefined}
        testID={optionValue(node, 'testID') as string | undefined}
      >
        <SegmentedControlItemText>{props.label}</SegmentedControlItemText>
      </SegmentedControlItem>
    )),
  );
};
