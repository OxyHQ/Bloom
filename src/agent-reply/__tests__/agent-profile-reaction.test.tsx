import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BloomThemeProvider } from '../../theme/BloomThemeProvider';
import { AgentProfile } from '..';

const reactions: Array<number | undefined> = [];
jest.mock('../../agent-avatar/AgentAvatar', () => ({
  AgentAvatar: ({ reactionKey }: { reactionKey?: number }) => {
    reactions.push(reactionKey);
    return null;
  },
}));

const agent = (id: string) => ({ id, name: id, avatar: { preset: 'blue_beret' as const } });

describe('AgentProfile reaction', () => {
  beforeEach(() => {
    reactions.length = 0;
  });

  it('makes every avatar in it wave when pressed, then calls onPress', async () => {
    const onPress = jest.fn();
    const view = render(
      <BloomThemeProvider mode="light">
        <AgentProfile agents={[agent('a'), agent('b'), agent('c')]} onPress={onPress} />
      </BloomThemeProvider>,
    );
    await waitFor(() => expect(reactions.slice(-3)).toEqual([0, 0, 0]));
    reactions.length = 0;

    fireEvent.press(view.getByLabelText('a + b + c'));

    expect(onPress).toHaveBeenCalledTimes(1);
    // The last render of each of the three avatars carries the same, advanced key.
    expect(reactions.slice(-3)).toEqual([1, 1, 1]);
  });
});
