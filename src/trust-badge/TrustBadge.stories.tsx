import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { TrustBadge } from './TrustBadge';

const meta: Meta<typeof TrustBadge> = {
  id: 'base-trust-badge',
  title: 'Components/Feedback/Trust Badge',
  component: TrustBadge,
  args: { score: 100, size: 'md' },
  argTypes: {
    score: { control: { type: 'range', min: 0, max: 100, step: 1 } },
    size: { control: 'inline-radio', options: ['xs', 'sm', 'md', 'lg'] },
  },
};

export default meta;

type Story = StoryObj<typeof TrustBadge>;

/** One badge, driven by the controls. */
export const Playground: Story = {};

function MatrixBody() {
  const theme = useTheme();
  return (
    <View style={{ gap: 16, padding: 24, backgroundColor: theme.colors.background }}>
      {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
        <View key={size} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="caption-1-medium" style={{ width: 24, color: theme.colors.textSecondary }}>
            {size}
          </Text>
          {[0, 1, 25, 50, 75, 100].map((score) => (
            <TrustBadge key={score} score={score} size={size} testID={`trust-${size}-${score}`} />
          ))}
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text variant="body-2-semibold">Nate</Text>
        <TrustBadge score={60} onPress={() => undefined} testID="trust-pressable" />
      </View>
    </View>
  );
}

/** Every size across scores 0 to 100, and a pressable one beside a name. */
export const Matrix: Story = {
  render: () => <MatrixBody />,
};
