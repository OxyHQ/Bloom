/** Bloom `Checkbox` (the input family's, re-exported by controls/inputs.tsx). */
import { Checkbox as BloomCheckbox } from '@oxy.so/bloom/checkbox';

import type { Binding } from '../binding';
import { type Child, Node } from '../node';
import { type ControlRenderer, defineControl } from './draw';
import type { CheckboxView } from './inputs';

interface CheckboxProps {
  readonly isOn: Binding<boolean>;
  readonly label: string | undefined;
}

const NO_CHILDREN: readonly Child[] = [];

/** Bloom `Checkbox`, with its label beside the box when given. */
export function Checkbox(isOn: Binding<boolean>, label?: string): CheckboxView {
  defineControl('checkbox', checkbox);
  return new Node('checkbox', { isOn, label } satisfies CheckboxProps, NO_CHILDREN);
}

const checkbox: ControlRenderer = (d) => {
  const { isOn, label } = d.node.props as CheckboxProps;
  return d.component(BloomCheckbox, {
    key: d.key,
    checked: isOn[0],
    onCheckedChange: isOn[1],
    label,
    description: d.own('description')?.value,
    size: d.own('size')?.value,
    tone: d.own('tint')?.value,
    disabled: d.own('disabled')?.value,
    readOnly: d.own('readOnly') === undefined ? undefined : true,
    indeterminate: d.own('indeterminate')?.value,
    accessibilityLabel: d.label,
    testID: d.testID,
  });
};
