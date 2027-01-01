import { fn } from 'storybook/test';
import { useState } from 'react';
import { View, Text } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { EngagementAction, EngagementBar, EngagementGroup } from './index';
import { PageHeader } from '../page-header';
import { RiArrowDownSLine } from '../icons/remix/RiArrowDownSLine';
import { RiArrowUpSLine } from '../icons/remix/RiArrowUpSLine';
import { RiBarChartBoxLine } from '../icons/remix/RiBarChartBoxLine';
import { RiBookmarkFill } from '../icons/remix/RiBookmarkFill';
import { RiBookmarkLine } from '../icons/remix/RiBookmarkLine';
import { RiChat3Line } from '../icons/remix/RiChat3Line';
import { RiHeart3Fill } from '../icons/remix/RiHeart3Fill';
import { RiHeart3Line } from '../icons/remix/RiHeart3Line';
import { RiRepeat2Line } from '../icons/remix/RiRepeat2Line';
import { RiTranslate2 } from '../icons/remix/RiTranslate2';
import { OxySendPlaneFill } from '../icons/oxy/OxySendPlaneFill';
import { RiUpload2Line } from '../icons/remix/RiUpload2Line';

const meta: Meta<typeof EngagementBar> = {
  id: 'base-engagement-bar',
  title: 'Components/Actions/Engagement Bar',
  component: EngagementBar,
};

export default meta;

type Story = StoryObj<typeof EngagementBar>;

function MediaRailExample() {
  const [liked, setLiked] = useState(false);
  return (
    <View testID="media-example" style={{ width: 320, height: 480, backgroundColor: '#808080' }}>
      <PageHeader
        testID="media-header"
        title="Video"
        placement="overlay"
        tone="onImage"
        safeArea={false}
        scrim="always"
        scrimColor="#000000"
        scrimFalloff="linear"
      />
      <View style={{ position: 'absolute', right: 8, top: 140 }}>
        <EngagementBar
          testID="media-actions"
          orientation="vertical"
          size="lg"
          tone="onImage"
          showZeroCounts
          trailing={
            <EngagementAction
              testID="media-share"
              icon={RiUpload2Line}
              accessibilityLabel="Share"
              onPress={fn().mockName('Share.onPress')}
            />
          }
        >
          <EngagementAction
            testID="media-like"
            icon={RiHeart3Line}
            activeIcon={RiHeart3Fill}
            accessibilityLabel="Like"
            count={liked ? 1 : 0}
            active={liked}
            tone="error"
            popOnActivate
            rollCount
            onPress={() => setLiked(!liked)}
          />
          <EngagementAction
            testID="media-replies"
            icon={RiChat3Line}
            accessibilityLabel="Replies"
            count={12}
            onPress={fn().mockName('Replies.onPress')}
          />
        </EngagementBar>
      </View>
    </View>
  );
}

export const MediaRail: Story = { render: () => <MediaRailExample /> };

function Post() {
  const [liked, setLiked] = useState(false);
  const [reposted, setReposted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [translating, setTranslating] = useState(false);
  return (
    <View style={{ width: 420, maxWidth: '100%', paddingHorizontal: 16 }}>
      <EngagementBar
        trailing={
          <>
            <EngagementAction
              icon={RiBookmarkLine}
              activeIcon={RiBookmarkFill}
              accessibilityLabel="Save"
              active={saved}
              onPress={() => setSaved((value) => !value)}
            />
            <EngagementAction
              icon={RiTranslate2}
              accessibilityLabel="Translate"
              busy={translating}
              onPress={() => {
                setTranslating(true);
                setTimeout(() => setTranslating(false), 1200);
              }}
            />
            <EngagementAction
              icon={RiBarChartBoxLine}
              accessibilityLabel="Insights"
              onPress={fn().mockName('Insights.onPress')}
            />
          </>
        }
      >
        <EngagementAction
          icon={RiHeart3Line}
          activeIcon={RiHeart3Fill}
          accessibilityLabel="Like"
          count={liked ? 1300 : 1299}
          active={liked}
          tone="error"
          popOnActivate
          rollCount
          onPress={() => setLiked((value) => !value)}
        />
        <EngagementAction
          icon={RiChat3Line}
          accessibilityLabel="Reply"
          count={42}
          onPress={fn().mockName('Reply.onPress')}
        />
        <EngagementAction
          icon={RiRepeat2Line}
          accessibilityLabel="Repost"
          count={reposted ? 8 : 7}
          active={reposted}
          tone="success"
          onPress={() => setReposted((value) => !value)}
        />
        <EngagementAction
          icon={RiUpload2Line}
          accessibilityLabel="Share"
          onPress={fn().mockName('Share.onPress')}
        />
      </EngagementBar>
    </View>
  );
}

/**
 * A post's bar: the like pops and rolls its count, repost and save paint in
 * their tones, and translate spins while it works. Press feedback is the
 * tone's tint; on the web, hover paints the same tint.
 */
export const Default: Story = {
  parameters: { controls: { disable: true } },
  render: () => <Post />,
};

function Vote() {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const score = 12 + (vote === 'up' ? 1 : vote === 'down' ? -1 : 0);
  return (
    <EngagementBar>
      <EngagementGroup>
        <EngagementAction
          icon={RiArrowUpSLine}
          accessibilityLabel="Upvote"
          count={score}
          active={vote === 'up'}
          rollCount
          hitSlop={{ top: 5, bottom: 5, left: 5, right: 0 }}
          onPress={() => setVote((value) => (value === 'up' ? null : 'up'))}
        />
        <EngagementAction
          icon={RiArrowDownSLine}
          accessibilityLabel="Downvote"
          active={vote === 'down'}
          tone="error"
          hitSlop={{ top: 5, bottom: 5, left: 0, right: 5 }}
          onPress={() => setVote((value) => (value === 'down' ? null : 'down'))}
        />
      </EngagementGroup>
    </EngagementBar>
  );
}

/**
 * An up/down vote reads as one control, so its two actions share one pill.
 * Neither arrow's hit slop grows toward the other, or it would swallow its taps.
 */
export const VotePill: Story = {
  parameters: { controls: { disable: true } },
  render: () => <Vote />,
};

function SendExample() {
  const [selection, setSelection] = useState('Tap to share, or hold and slide to a person');
  return (
    <View style={{ paddingTop: 96, alignItems: 'center', gap: 16 }}>
      <EngagementBar>
        <EngagementAction
          icon={OxySendPlaneFill}
          accessibilityLabel="Share"
          onPress={() => setSelection('Open the share sheet')}
          quickSend={{
            label: 'Quick send',
            recent: () =>
              ['Alex', 'Bea', 'Carlo', 'Daria'].map((name) => ({
                id: name,
                name,
                onSend: () => setSelection(`Selected ${name}`),
              })),
          }}
        />
      </EngagementBar>
      <Text accessibilityLiveRegion="polite">{selection}</Text>
    </View>
  );
}

/** The same action supports a normal press, slide-to-select and an accessible picker. */
export const QuickSend: Story = {
  parameters: { controls: { disable: true } },
  render: () => <SendExample />,
};
