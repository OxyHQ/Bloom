import { PortablePowerSelector, type PortablePowerSelectorProps } from './power-selector.generated';
import { $v, type Value } from './reactive';

export function PowerSelector(
  level: PortablePowerSelectorProps['level'],
  labels: Value<readonly string[]>,
  title: Value<string>,
  onCommit: () => void,
) {
  return PortablePowerSelector({
    level,
    onCommit,
    get labels() {
      return $v(labels);
    },
    get title() {
      return $v(title);
    },
  });
}
