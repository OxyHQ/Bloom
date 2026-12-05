import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { Composer } from './Composer';

const meta = {
  title: 'Components/Inputs/Composer',
  component: Composer,
  args: { onSubmit: fn(), onVoiceStateChange: fn(), autoGrow: true, maxLines: 6 },
  argTypes: {
    layout: { control: 'inline-radio', options: ['chat', 'pill'] },
    autoGrow: { control: 'boolean' },
    maxLines: { control: { type: 'number', min: 1 } },
  },
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Chat: Story = { args: { layout: 'chat' } };
export const Pill: Story = { args: { layout: 'pill' } };
