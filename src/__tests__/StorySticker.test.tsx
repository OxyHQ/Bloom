import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';
import {
  StorySticker,
  StoryStickerChip,
  type StoryStickerChipKind,
  type StoryStickerProps,
} from '../chat-people';
import { storyCountdown, storyLettering } from '../chat-people/story-sticker';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

const node = (props: StoryStickerProps) => (
  <BloomThemeProvider mode="dark">
    <StorySticker {...props} />
  </BloomThemeProvider>
);

describe('Story artwork', () => {
  it.each(['link', 'location', 'mention', 'hashtag'] as const)(
    'presents an actionable %s only if granted',
    (kind) => {
      const open = jest.fn();
      const prefix = kind === 'mention' ? '@' : kind === 'hashtag' ? '#' : '';
      const name = `${prefix}Oxy`;
      const props = { layer: { kind, text: prefix + name }, onOpen: open };
      const tree = render(node(props));
      expect(tree.queryByRole('link')).toBeNull();
      tree.rerender(node({ ...props, interactive: true }));
      fireEvent.press(tree.getByRole('link', { name }));
      expect(open).toHaveBeenCalledTimes(1);
      tree.rerender(node({ ...props, interactive: true, onOpen: undefined }));
      expect(tree.queryByRole('link')).toBeNull();
    },
  );
  it('shows a real fallback label for a link and the location name when its title is empty', () => {
    const tree = render(node({ layer: { kind: 'link' }, accessibilityLabel: 'example.org' }));
    expect(tree.getByText('example.org')).toBeTruthy();
    tree.rerender(node({ layer: { kind: 'location', location: { name: 'Barcelona' } } }));
    expect(tree.getByText('Barcelona')).toBeTruthy();
    tree.rerender(node({ layer: { kind: 'hashtag', text: '#' } }));
    expect(tree.queryByText('#')).toBeNull();
  });
  it('distinguishes a credited reply from a shared answer, and keeps only the latter anonymous', () => {
    const props = {
      layer: { kind: 'reply' as const, subtitle: 'Ada', text: 'What did you think?' },
    };
    const tree = render(node(props));
    expect(tree.getByLabelText('Ada, What did you think?')).toBeTruthy();
    tree.rerender(
      node({
        layer: { ...props.layer, kind: 'question', question: { answer: 'Lovely' } },
        interactive: true,
        own: true,
        onAnswer: jest.fn(),
        onResponses: jest.fn(),
      }),
    );
    expect(tree.getByText('Lovely')).toBeTruthy();
    expect(tree.queryByText(/Ada/)).toBeNull();
    expect(tree.queryByRole('button')).toBeNull();
  });
  it('renders authored faces, alignment and ink independently of the surrounding theme', () => {
    const style = {
      font: 'strong' as const,
      color: '#ffeacc',
      background: 'solid' as const,
      align: 'end' as const,
    };
    expect(storyLettering({ kind: 'text', style }, true)).toMatchObject({
      textAlign: 'left',
      fontWeight: '800',
      textTransform: 'uppercase',
      color: '#111111',
    });
    expect(
      storyLettering({ kind: 'text', style: { ...style, color: '#110033' } }, false),
    ).toMatchObject({ textAlign: 'right', color: '#ffffff' });
    expect(
      storyLettering(
        { kind: 'text', style: { ...style, font: 'neon', background: 'none' } },
        false,
      ),
    ).toMatchObject({ textShadowColor: style.color, textShadowRadius: 6 });
    expect(storyLettering({ kind: 'text', x: 0.9 }, true).textAlign).toBe('left');
    expect(storyLettering({ kind: 'text', x: 0.1 }, true).textAlign).toBe('right');
    const tree = render(node({ layer: { kind: 'text', text: 'Loud', style } }));
    expect(StyleSheet.flatten<TextStyle>(tree.getByText('Loud').props.style)).toMatchObject({
      textTransform: 'uppercase',
      backgroundColor: style.color,
    });
  });
  it('keeps a print passive in the editor and develops once by touch or assistive activation', () => {
    const layer = {
      kind: 'photo' as const,
      image: 'file:///demo',
      photo: { frame: 'polaroid' as const, caption: 'Seascape' },
    };
    const props = { layer, createdAt: '2014-07-03T12:15:00Z' };
    const tree = render(node(props));
    expect(tree.queryByRole('button')).toBeNull();
    tree.rerender(node({ ...props, interactive: true }));
    expect(tree.getByRole('button').props.accessibilityLabel).toMatch(
      /Seascape.*2014.*Hold to reveal/,
    );
    fireEvent(tree.getByTestId('story-print'), 'longPress');
    expect(tree.queryByRole('button')).toBeNull();
    expect(tree.getByTestId('story-print').props.pointerEvents).toBe('none');
    tree.rerender(
      node({ ...props, interactive: true, layer: { ...layer, image: 'file:///other' } }),
    );
    fireEvent.press(tree.getByTestId('story-print'));
    expect(tree.queryByRole('button')).toBeNull();
  });
  it('shows a song title and artist without launching a player', () => {
    const tree = render(
      node({ layer: { kind: 'music', music: { title: 'Sunset', artist: 'Sam' } } }),
    );
    expect(tree.getByLabelText('Sunset, Sam')).toBeTruthy();
    expect(tree.queryByRole('button')).toBeNull();
  });
});

describe('Reader actions', () => {
  it('withholds tallies until confirmed, apportions all votes and keeps an absent count distinct from zero', () => {
    const layer = {
      kind: 'poll' as const,
      text: 'Pick one',
      poll: { options: ['Sun', 'Sky', 'Sea'] },
      state: { counts: [4, 5, 1], voted: 0 },
    };
    const onVote = jest.fn();
    const props = { layer, onVote, interactive: true };
    const tree = render(node({ ...props, state: { counts: [1, 1, 1] } }));
    expect(tree.queryByRole('progressbar')).toBeNull();
    fireEvent.press(tree.getByLabelText('Sky'));
    expect(onVote).toHaveBeenCalledWith(1);
    tree.rerender(node({ ...props, state: { voted: 1 } }));
    expect(tree.queryByRole('progressbar')).toBeNull();
    expect(tree.queryByTestId('story-poll-option-1')?.props.role).not.toBe('radio');
    tree.rerender(node({ ...props, state: { voted: 1, counts: [1, 1, 1] } }));
    expect(
      [0, 1, 2].map((i) => tree.getByTestId(`story-poll-option-${i}`).props['aria-valuenow']),
    ).toEqual([34, 33, 33]);
    expect(tree.getByTestId('story-poll-option-1').props.accessibilityLabel).toContain(
      'your answer',
    );
    const onResponses = jest.fn();
    tree.rerender(
      node({ ...props, own: true, onResponses, state: { counts: [0, 0, 0], responders: 0 } }),
    );
    expect(tree.getByTestId('story-poll-option-1').props['aria-valuenow']).toBe(0);
    fireEvent.press(tree.getByTestId('story-responses'));
    expect(onResponses).toHaveBeenCalledTimes(1);
  });
  it('does not send a drag or cancelled slide and places the average only after confirmation', () => {
    const onSlide = jest.fn(),
      onSlidingChange = jest.fn();
    const props = {
      layer: { kind: 'slider' as const, slider: { emoji: '🌊' } },
      onSlide,
      onSlidingChange,
      interactive: true,
    };
    const tree = render(node({ ...props, state: { average: 0.6 } }));
    const track = tree.getByTestId('story-slider');
    expect(track.props['aria-valuenow']).toBe(0.15);
    expect(tree.queryByText(/Average/)).toBeNull();
    for (let n = 0; n < 3; n++)
      fireEvent(track, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(track.props['aria-valuenow']).toBe(0);
    expect(onSlidingChange.mock.calls).toEqual([[true], [false], [true], [false], [true], [false]]);
    expect(onSlide).not.toHaveBeenCalled();
    fireEvent.press(tree.getByTestId('story-slider-send'));
    expect(onSlide).toHaveBeenCalledWith(0);
    tree.rerender(node({ ...props, state: { average: 0.42, value: 0 } }));
    expect(tree.getByTestId('story-slider-average', { includeHiddenElements: true })).toBeTruthy();
    expect(tree.getByText('Average 42%')).toBeTruthy();
    expect(tree.getByTestId('story-slider').props['aria-disabled']).toBe(true);
    expect(tree.queryByTestId('story-slider-send')).toBeNull();
  });
  it('counts up to the next whole minute and never sends reminders after expiry', () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(0);
      expect(storyCountdown(86_400_001, 0)).toMatchObject({
        days: 1,
        hours: 0,
        minutes: 1,
        next: 1,
      });
      const onRemind = jest.fn();
      const props = {
        layer: { kind: 'countdown' as const, countdown: { endsAt: new Date(60001).toISOString() } },
        interactive: true,
        onRemind,
      };
      const tree = render(node(props));
      expect(tree.getByText('02')).toBeTruthy();
      act(() => jest.advanceTimersByTime(1));
      expect(tree.getByText('01')).toBeTruthy();
      fireEvent.press(tree.getByTestId('story-remind'));
      expect(onRemind).toHaveBeenCalledWith(true);
      tree.rerender(node({ ...props, state: { reminded: true } }));
      fireEvent.press(tree.getByTestId('story-remind'));
      expect(onRemind).toHaveBeenLastCalledWith(false);
      act(() => jest.advanceTimersByTime(60000));
      expect(tree.queryByTestId('story-remind')).toBeNull();
      expect(tree.getByText('Countdown ended')).toBeTruthy();
      tree.unmount();
    } finally {
      jest.useRealTimers();
    }
  });
  it('uses the visible question for answering and never invites an author to answer their own question', () => {
    const onAnswer = jest.fn();
    const props = {
      layer: { kind: 'question' as const, text: 'Anything?' },
      interactive: true,
      onAnswer,
    };
    const tree = render(node({ ...props, state: { answered: true } }));
    fireEvent.press(tree.getByTestId('story-question'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    tree.rerender(node({ ...props, own: true }));
    expect(tree.queryByTestId('story-question')).toBeNull();
  });
  it.each(['prompt', 'music', 'template'] as const)(
    'lets a reader view a %s chain separately from adding a story',
    (variant) => {
      const onAddYours = jest.fn(),
        onResponses = jest.fn();
      const props = {
        layer: {
          kind: 'add_yours' as const,
          addYours: { variant },
          text: 'Today',
          subtitle: 'Song',
        },
        interactive: true,
        onAddYours,
        onResponses,
        state: { responders: 4 },
      };
      const tree = render(node(props));
      expect(!!tree.queryByText('Song')).toBe(variant === 'music');
      fireEvent.press(tree.getByTestId('story-add-yours'));
      fireEvent.press(tree.getByTestId('story-responses'));
      expect(onAddYours).toHaveBeenCalledTimes(1);
      expect(onResponses).toHaveBeenCalledTimes(1);
      tree.rerender(node({ ...props, own: true }));
      expect(tree.queryByTestId('story-add-yours')).toBeNull();
    },
  );
  it('reports an explicit reveal request and a reaction only for a permitted viewer', () => {
    const onReveal = jest.fn(),
      onReact = jest.fn();
    const tree = render(
      node({ layer: { kind: 'reveal' }, locale: 'es', onReveal, interactive: true }),
    );
    fireEvent.press(tree.getByRole('button', { name: 'Envía un mensaje para revelar' }));
    expect(onReveal).toHaveBeenCalledTimes(1);
    const props = { layer: { kind: 'emoji' as const, text: '✨' }, onReact, interactive: true };
    tree.rerender(node(props));
    fireEvent.press(tree.getByTestId('story-react'));
    expect(onReact).toHaveBeenCalledWith('✨');
    tree.rerender(node({ ...props, own: true }));
    expect(tree.queryByRole('button')).toBeNull();
  });
});

const tools: StoryStickerChipKind[] = [
  'location',
  'mention',
  'music',
  'photo',
  'gif',
  'addYours',
  'frames',
  'reveal',
  'addYoursMusic',
  'question',
  'avatar',
  'addYoursTemplate',
  'emoji',
  'poll',
  'link',
  'slider',
  'hashtag',
  'countdown',
];
it.each(tools)(
  'shows the %s chip with its translated tool name and honours disabling it',
  (kind) => {
    const action = jest.fn();
    const chip = (disabled: boolean) => (
      <BloomThemeProvider mode="dark">
        <StoryStickerChip kind={kind} label="Sticker" onPress={action} disabled={disabled} />
      </BloomThemeProvider>
    );
    const tree = render(chip(false));
    fireEvent.press(tree.getByRole('button', { name: 'Sticker' }));
    tree.rerender(chip(true));
    const control = tree.getByRole('button', { name: 'Sticker' });
    expect(control.props.disabled).toBe(true);
    expect(control.props.onPress).toBeUndefined();
    expect(action).toHaveBeenCalledTimes(1);
  },
);
