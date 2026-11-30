// JS's number of a regex group that is digits whenever the match is (`m[1]` of `(\d\d)`): an `Int`.
import { Text } from '@oxy.so/bloom-language';

export const Label = () => Text('x');

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function minutes(text: string): number | null {
  const match = TIME.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}
