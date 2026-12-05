import { Text } from 'react-native';
import { TopToolbar, TopToolbarTitleInput } from '@bloom/top-toolbar';
import type { Cases } from '../support/cases';

export const CASES: Cases = {
  'TopToolbar plain': () => <TopToolbar title="Inbox" testID="h" />,
  'TopToolbar compact': () => <TopToolbar title="Inbox" density="compact" onBack={() => {}} />,
  'TopToolbar navigation, loaded': () => (
    <TopToolbar
      title="Projects"
      subtitle="12 open"
      overline={<Text>Team</Text>}
      presentation="navigation"
      onBack={() => {}}
      actions={<Text>Act</Text>}
      accessory={<Text>12 records</Text>}
      testID="h"
    />
  ),
  'TopToolbar with accessory': () => (
    <TopToolbar
      title="Board"
      accessory={<Text>12 records</Text>}
      border="always"
      presentation="bar"
    />
  ),
  TopToolbarTitleInput: () => <TopToolbarTitleInput label="Title" value="Projects" />,
};
