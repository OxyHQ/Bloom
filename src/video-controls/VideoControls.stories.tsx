import { useState } from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { VideoControls } from './index';
import { Text } from '../typography';

const meta: Meta<typeof VideoControls> = {
  id: 'base-video-controls',
  title: 'Components/Media/Video Controls',
  component: VideoControls,
  parameters: { controls: { disable: true } },
};

export default meta;
type Story = StoryObj<typeof VideoControls>;

function Preview({ compact = false, ended = false }) {
  const [playing, play] = useState(false);
  const [muted, mute] = useState(false);
  const [position, seek] = useState(ended ? 120 : 15);
  const [rate, changeRate] = useState(1);
  const [volume, changeVolume] = useState(0.75);
  const [autoplay, changeAutoplay] = useState(true);

  return (
    <View
      style={{
        width: compact ? 320 : 760,
        maxWidth: '100%',
        aspectRatio: 16 / 9,
        backgroundColor: '#254250',
      }}
    >
      <VideoControls
        playing={playing}
        muted={muted}
        onPlayingChange={play}
        onMutedChange={mute}
        currentTime={position}
        onSeek={seek}
        duration={120}
        buffered={94}
        volume={volume}
        onVolumeChange={changeVolume}
        playbackRate={rate}
        onPlaybackRateChange={changeRate}
        chapters={[
          { start: 0, title: 'Arrival' },
          { start: 40, title: 'Departure' },
        ]}
        skipRanges={[{ start: 0, end: 20, label: 'Skip intro' }]}
        caption={
          position < 20 ? <Text style={{ color: 'white' }}>A line of dialogue</Text> : undefined
        }
        ended={position === 120}
        autoplay={autoplay}
        onAutoplayChange={changeAutoplay}
        suggestions={[
          { id: 'second', title: 'The next episode in a long series' },
          { id: 'third', title: 'The finale' },
        ]}
        onSuggestionPress={() => seek(0)}
      />
    </View>
  );
}

export const Playback: Story = { render: () => <Preview /> };
export const Compact: Story = { render: () => <Preview compact /> };
export const UpNext: Story = { render: () => <Preview compact ended /> };
