import type { Meta, StoryObj } from '@storybook/react-vite';

import { GetTheAppQR } from './index.web';

const meta: Meta<typeof GetTheAppQR> = {
  title: 'Components/Navigation/GetTheAppQR',
  component: GetTheAppQR,
  args: {
    link: 'https://example.org/app',
    title: 'Get the app',
    label: 'Scan to get the app',
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Desktop: Story = {};
export const WideOnly: Story = { args: { wideOnly: true } };
