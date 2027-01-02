import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Text } from '../typography';
import { SuggestionStack } from './index';

const meta = {
  title: 'Components/Conversation/Suggestion stack',
  component: SuggestionStack,
  args: {
    greeting: 'Welcome back',
    subtitle: 'Updates from your team',
    items: [
      {
        id: 'release',
        icon: <Text>🚀</Text>,
        title: 'Release notes',
        body: 'The latest build is ready to review.',
        actionLabel: 'View release',
      },
      {
        id: 'design',
        icon: <Text>🎨</Text>,
        title: 'Design review',
        body: 'Two new concepts are ready for feedback.',
        actionLabel: 'View concepts',
      },
    ],
    onSelect: fn(),
    embedded: true,
    style: { height: 480, flex: 0, flexBasis: 480 },
  },
} satisfies Meta<typeof SuggestionStack>;
export default meta;
export const Welcome: StoryObj<typeof meta> = {};
export const Reading: StoryObj<typeof meta> = {
  args: { actionDisabled: true, footer: <Text>Recent conversations</Text> },
};
