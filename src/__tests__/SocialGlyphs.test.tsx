import { createHash } from 'node:crypto';
import { render } from '@testing-library/react-native';
import { Path } from 'react-native-svg';
import type { BloomIconComponent } from '../icons/icon-component';
import { MediaAttachmentIcon } from '../icons/social/MediaAttachmentIcon';
import { GifAttachmentIcon } from '../icons/social/GifAttachmentIcon';
import { ReplyIcon } from '../icons/social/ReplyIcon';
import { RepostIcon } from '../icons/social/RepostIcon';
import { LikeIcon } from '../icons/social/LikeIcon';
import { LikeFillIcon } from '../icons/social/LikeFillIcon';
import { BookmarkIcon } from '../icons/social/BookmarkIcon';
import { BookmarkFillIcon } from '../icons/social/BookmarkFillIcon';
import { ShareIcon } from '../icons/social/ShareIcon';
import { MenuIcon } from '../icons/social/MenuIcon';

// Exercise the shared SVG renderer, with only the theme environment fixed.
jest.mock('../theme/use-theme', () => ({
  useTheme: () => ({ colors: { primary: '#345678' } }),
}));

// Product glyphs carry their outline geometry on a 24-unit canvas. Preserve
// the drawing independently of host size and theme paint. For multi-path
// glyphs the fingerprint covers each path in drawing order, joined by a space.
const glyphs = [
  {
    name: 'MediaAttachmentIcon',
    Icon: MediaAttachmentIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: '795f5d592b3661f6bf99436dc7338de814662300a9617713ce992f62daa8ef8d',
  },
  {
    name: 'GifAttachmentIcon',
    Icon: GifAttachmentIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: 'ed703dc5477afa0eba52501c8135a05c7b09aa51ef4ebbd2f015775fd63bc9e5',
  },
  {
    name: 'ReplyIcon',
    Icon: ReplyIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: 'e07b1f6679c496baea67bf653043ad5d8c7a3a8c07c8e053bd38b7a3fabd87cd',
  },
  {
    name: 'RepostIcon',
    Icon: RepostIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: 'c68070b21039b7635b45fa9db6c617b02a0f45ac8686ad7892471f6452a330e4',
  },
  {
    name: 'LikeIcon',
    Icon: LikeIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: '53a8e85d8a901f370ed3e94526b9ec92add3513cd5e1476e52bb9df294d0794b',
  },
  {
    name: 'LikeFillIcon',
    Icon: LikeFillIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: 'd5c00ab278b9976a8d195153cff3107029228d40af87d49e1d15426fa7fc08bd',
  },
  {
    name: 'BookmarkIcon',
    Icon: BookmarkIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: '807b709311f1a93f108e30a8e53f02c8013a1269302a69a15d96efcc56352fa6',
  },
  {
    name: 'BookmarkFillIcon',
    Icon: BookmarkFillIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: 'da1f909d1536de1bb1bc1d3927be45c4dc395bc18b4a06d919f1e6091133c729',
  },
  {
    name: 'ShareIcon',
    Icon: ShareIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: '43c945a114091404523d8950a801ae728a9ae6f60b861e82141b882f45786546',
  },
  {
    name: 'MenuIcon',
    Icon: MenuIcon,
    viewBox: '0 0 24 24',
    strokeWidth: 0,
    fingerprint: '47978256897eb9766a3a412781f1520623b5220171258c1fb06af0039b094ccf',
  },
] satisfies Array<{
  name: string;
  Icon: BloomIconComponent;
  viewBox: string;
  strokeWidth: number;
  fingerprint: string;
}>;

describe('social glyphs', () => {
  it.each(glyphs)(
    'preserves $name while following the control paint and size',
    ({ Icon, viewBox, strokeWidth, fingerprint }) => {
      const screen = render(<Icon width={28} height={28} fill="#abcdef" />);
      const svg = screen.toJSON();
      if (!svg || Array.isArray(svg)) throw new Error('Expected one SVG host');
      expect(svg.props).toMatchObject({ width: 28, height: 28, viewBox });
      const d = screen
        .UNSAFE_getAllByType(Path)
        .map((path) => path.props.d)
        .join(' ');
      expect(createHash('sha256').update(d).digest('hex')).toBe(fingerprint);
      expectPaint('#abcdef');
      screen.rerender(<Icon width={20} height={20} fill="#fedcba" />);
      expectPaint('#fedcba');

      // Every path follows the control's paint: a filled glyph fills and never
      // strokes (an absent stroke is none), an outlined one strokes and never fills.
      function expectPaint(color: string) {
        for (const { props } of screen.UNSAFE_getAllByType(Path)) {
          expect({
            fill: props.fill,
            stroke: props.stroke ?? 'none',
            strokeWidth: props.strokeWidth ?? 0,
          }).toEqual({
            fill: strokeWidth ? 'none' : color,
            stroke: strokeWidth ? color : 'none',
            strokeWidth,
          });
        }
      }
    },
  );
});
