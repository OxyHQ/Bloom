// A component chosen by a condition, then drawn (`const Glyph = playing ? PauseGlyph : PlayGlyph;
// <Glyph size="sm" />`): each branch's component drawn with those arguments.
import { Embed, VStack, view } from '@oxy.so/bloom-language';
import { PauseGlyph, PlayGlyph } from './glyphs';

export const Playback = view(function Playback({ playing }: { playing: boolean }) {
  const Glyph = playing ? PauseGlyph : PlayGlyph;
  return VStack(Embed(<Glyph size="sm" />));
});
