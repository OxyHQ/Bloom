import { useState } from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { MiniPlayer } from './MiniPlayer';
import { RiMusic2Fill } from '../icons/remix/RiMusic2Fill';

const meta: Meta = {
  id: 'base-audio-player',
  title: 'Components/Media/Audio Player',
};
export default meta;
type Story = StoryObj;

const expand = fn();

function Accessory() {
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(0);
  return (
    <View style={{ width: '100%', maxWidth: 400 }}>
      <MiniPlayer
        title={index === 0 ? 'Winter garden' : 'The path along the river'}
        subtitle="Field recordings"
        playing={playing}
        onExpand={expand}
        onPlayPause={() => setPlaying((value) => !value)}
        onNext={() => setIndex((value) => 1 - value)}
      />
    </View>
  );
}

function Preview() {
  const [playing, setPlaying] = useState(false);
  return (
    <View style={{ width: '100%', maxWidth: 320 }}>
      <MiniPlayer
        layout="inline"
        artwork={<RiMusic2Fill size="sm" />}
        title="Blue hour"
        subtitle="Field recordings"
        playing={playing}
        onPlayPause={() => setPlaying((value) => !value)}
      />
    </View>
  );
}

export const BottomBar: Story = { render: () => <Accessory /> };
export const InlinePreview: Story = { render: () => <Preview /> };
