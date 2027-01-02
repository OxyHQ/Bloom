import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../typography';
import { PriceChart, type PriceChartProps, type PricePoint } from './price';

const meta: Meta<typeof PriceChart> = {
  id: 'charts-price-chart',
  title: 'Components/Charts/Price Chart',
  component: PriceChart,
};
export default meta;
type Story = StoryObj<typeof PriceChart>;

const day: PricePoint[] = [23, 24, 22, 20, 22, 24, 24, 25, 27, 26, 28].map((value, i) => ({
  label: `${i + 9}:00`,
  value,
  volume: ((i + 2) * 13) % 32,
}));
const week: PricePoint[] = [26, 25, 27, 22, 23, 24, 21].map((value, i) => ({
  label: `Jan ${i + 1}`,
  value,
}));
const currency = (value: number) => `$${value.toFixed(2)}`;

function Quote({ points, ...props }: PriceChartProps) {
  const [range, setRange] = useState('day');
  const [index, setIndex] = useState<number | null>(null);
  const prices = range === 'week' ? week : points;
  const reading = prices[index ?? prices.length - 1];
  return (
    <View style={{ width: '100%', maxWidth: 560 }}>
      {reading ? <Text variant="title-1-medium">{currency(reading.value)}</Text> : null}
      <PriceChart
        {...props}
        points={prices}
        format={currency}
        activeIndex={index}
        onActiveIndexChange={setIndex}
        ranges={[
          { id: 'day', label: 'Day' },
          { id: 'week', label: 'Week' },
        ]}
        range={range}
        onRangeChange={setRange}
      />
    </View>
  );
}

export const Interactive: Story = {
  args: { points: day, previousClose: 23 },
  render: (args) => <Quote {...args} />,
};
export const Loading: Story = { args: { points: [], loading: true } };
export const Empty: Story = { args: { points: [] } };
