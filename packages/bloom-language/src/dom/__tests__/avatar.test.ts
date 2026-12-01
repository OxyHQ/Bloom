/**
 * @jest-environment jsdom
 */
// The DOM's Avatar against Bloom's own (`avatar/Avatar.tsx`, `initials.ts`, `account.ts`): what it
// draws at each stage, and the ports of Bloom's rules it draws with.
// Bloom's initials module reaches its web font loader, whose font files jest cannot load.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));
import { Avatar, defineTokens, m$cornerRadius, m$label, m$shape, m$size, m$tint } from '../index';
import { $signal } from '../reactive';
import { AVATAR_TYPE } from '../avatar.generated';

// Bloom's own rules, loaded as jest loads them: a static import would typecheck Bloom's sources
// under this package's config.
const initials: {
  avatarInitialsType: (size: number) => { fontSize?: number; lineHeight?: number };
  avatarTintForName: (name: string) => string;
  getInitial: (name: string) => string;
} = jest.requireActual('../../../../../src/avatar/initials');
const { avatarInitialsType, avatarTintForName, getInitial } = initials;
const { accountName }: { accountName: (account: unknown) => string | undefined } =
  jest.requireActual('../../../../../src/avatar/account');

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const PHOTO = 'https://example.test/a.png';

describe("Avatar: Bloom's Avatar on the DOM", () => {
  test('a photo is a round box, the picture its background, a hidden <img> naming it', async () => {
    const a = m$label(m$size(Avatar(PHOTO), 'md'), 'Ana');
    await flush();
    expect(a.style.width).toBe('32px');
    const box = a.querySelector('.bl-avatar-photo') as HTMLElement;
    expect(box.style.borderRadius).toBe('16px');
    expect(box.style.backgroundColor).toBe('var(--bl-avatar-loading)');
    expect(box.getAttribute('aria-label')).toBe('Ana');
    expect((box.querySelector('.bl-avatar-image') as HTMLElement).style.backgroundImage).toBe(
      `url("${PHOTO}")`,
    );
    const img = box.querySelector('img') as HTMLImageElement;
    expect(img.alt).toBe('Ana');
    expect(img.getAttribute('src')).toBe(PHOTO);
  });

  test("with no photo, the name's initial on its own tint; initials win and go neutral", async () => {
    const named = Avatar('', { name: 'Ana Pérez' });
    const initials = Avatar('', { name: 'Ana', initials: ' Z ' });
    await flush();
    const tint = avatarTintForName('Ana Pérez');
    expect(named.querySelector('.bl-avatar-initials')?.textContent).toBe(getInitial('Ana Pérez'));
    expect((named.querySelector('.bl-avatar-disc') as HTMLElement).style.backgroundColor).toBe(
      `var(--bl-avatar-${tint})`,
    );
    expect(initials.querySelector('.bl-avatar-initials')?.textContent).toBe('Z');
    expect((initials.querySelector('.bl-avatar-disc') as HTMLElement).style.backgroundColor).toBe(
      'var(--bl-avatar-neutral)',
    );
  });

  test("the app's placeholder colour takes a white letter, unless a tint is named", async () => {
    const own = Avatar('', { name: 'Ivo', placeholderColor: '#7C3AED' });
    const tinted = m$tint(Avatar('', { name: 'Ivo', placeholderColor: '#7C3AED' }), 'lime');
    await flush();
    const ink = (a: HTMLElement) =>
      (a.querySelector('.bl-avatar-initials') as HTMLElement).style.color;
    expect(ink(own)).toBe('rgb(255, 255, 255)');
    expect(ink(tinted)).toBe('var(--bl-avatar-lime-fg)');
    expect((own.querySelector('.bl-avatar-disc') as HTMLElement).style.backgroundColor).toBe(
      'rgb(124, 58, 237)',
    );
  });

  test('an account names it; its photo is drawn only where no source is given', async () => {
    const account = { name: { displayName: 'Kai' }, avatar: PHOTO };
    const given = Avatar('', { account });
    const none = Avatar(null, { account });
    await flush();
    expect(given.querySelector('.bl-avatar-initials')?.textContent).toBe('K');
    expect(none.querySelector('.bl-avatar-image')).not.toBeNull();
    expect(accountName(account)).toBe('Kai');
  });

  test('a failed photo shows its fallback, then the initials', async () => {
    const a = Avatar('/missing.png', { name: 'Jo', fallbackSource: { uri: '/other.png' } });
    await flush();
    a.querySelector('img')?.dispatchEvent(new Event('error'));
    await flush();
    expect(a.querySelector('img')?.getAttribute('src')).toBe('/other.png');
    a.querySelector('img')?.dispatchEvent(new Event('error'));
    await flush();
    expect(a.querySelector('.bl-avatar-initials')?.textContent).toBe('J');
  });

  test("no photo, name or initials: Bloom's default picture", async () => {
    const a = Avatar('');
    await flush();
    expect(a.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
  });

  test('a shape clips the photo with its outline; its disc is that outline', async () => {
    const photo = m$shape(m$size(Avatar(PHOTO), 'xl'), 'squircle');
    const disc = m$shape(Avatar('', { name: 'Mo' }), 'heart');
    await flush();
    const svg = photo.querySelector('svg') as SVGSVGElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 1 1');
    expect(svg.querySelector('image')?.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');
    expect(photo.querySelector('img.bl-avatar-detector')).not.toBeNull();
    expect(disc.querySelector('svg.bl-avatar-disc path')).not.toBeNull();
  });

  test('a size in points (an app token) and a corner', async () => {
    const sizes = defineTokens({ avatarSize: { card: 36 }, leading: { roomy: 1.4 } });
    expect(sizes.leading.roomy).toBe('1.4');
    const a = m$cornerRadius(m$size(Avatar('', { name: 'Ana' }), sizes.avatarSize.card), 'sm');
    await flush();
    expect(a.style.width).toBe('36px');
    expect(a.style.borderRadius).toBe('8px');
  });

  test('a source that changes starts the stages over', async () => {
    const [src, setSrc] = $signal<string>('');
    const a = Avatar(src, { name: 'Eva' });
    await flush();
    expect(a.querySelector('.bl-avatar-initials')).not.toBeNull();
    setSrc(PHOTO);
    await flush();
    expect(a.querySelector('.bl-avatar-image')).not.toBeNull();
  });

  test("the initials' type is Bloom's at every disc", () => {
    for (let side = 8; side <= 96; side++) {
      const bloom = avatarInitialsType(side);
      const row = AVATAR_TYPE.find(([max]) => side <= max);
      const [font, leading] = row
        ? [row[1], row[2]]
        : [Math.round(side * 0.45), Math.round(side * 0.6)];
      expect([font, leading]).toEqual([bloom.fontSize, bloom.lineHeight]);
    }
  });
});
