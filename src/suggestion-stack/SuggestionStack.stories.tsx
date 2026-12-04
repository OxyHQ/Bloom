import { action } from 'storybook/actions';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { View } from 'react-native';
import { Screen } from '../screen';
import { SuggestionStack } from './index';

const meta = {
  title: 'Components/Navigation/Suggestion Stack',
  component: SuggestionStack,
  args: {
    greeting: 'Good morning',
    subtitle: 'What would you like to do?',
    items: [
      {
        id: 'meeting',
        icon: '🗓️',
        title: 'Prepare for the team meeting',
        body: 'Review the agenda and the questions left over from last week.',
        actionLabel: 'Review agenda',
      },
      {
        id: 'notes',
        icon: '📝',
        title: 'Catch up on shared notes',
        body: 'Read the latest updates from the team.',
        actionLabel: 'Open notes',
      },
      {
        id: 'trip',
        icon: '🚆',
        title: 'Plan your journey',
        body: 'Compare the morning connections before you leave.',
        actionLabel: 'Compare routes',
      },
    ],
    onSelect: action('select'),
  },
  decorators: [
    (Story) => (
      <View style={{ height: 580, width: '100%' }}>
        <Screen>
          <Story />
        </Screen>
      </View>
    ),
  ],
} satisfies Meta<typeof SuggestionStack>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
