import { View, type ViewProps } from 'react-native';

export function ComposerBackFrame({
  editing: _editing,
  ...props
}: ViewProps & { editing: boolean }) {
  return <View {...props} />;
}
