/**
 * @jest-environment jsdom
 */
// The DOM's AvatarGroup against Bloom's (`avatar-group/AvatarGroupBase.tsx`): its layouts, its
// overflow, and the ported cluster geometry, checked against Bloom's own.
import {
  AvatarGroup,
  m$initials,
  m$label,
  m$layout,
  m$max,
  m$overflow,
  m$ringColor,
  m$shape,
  m$size,
  m$spacing,
  m$total,
} from '../index';
import { clusterLayout, conversationLayout } from '../avatar-group';

// Bloom's geometry, loaded as jest loads it: a static import would typecheck Bloom's sources here.
const { computeClusterLayout }: { computeClusterLayout: (n: number) => unknown } =
  jest.requireActual('../../../../../src/avatar-group/cluster-layout');
const {
  computeConversationLayout,
}: {
  computeConversationLayout: (n: number, size: number, ring: number) => unknown;
} = jest.requireActual('../../../../../src/avatar-group/conversation-layout');

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const people = ['Ana', 'Bea', 'Carla', 'Dani', 'Eva', 'Fran', 'Gus'].map((name, i) => ({
  id: String(i),
  name,
}));
const members = (g: HTMLElement) => [...g.querySelectorAll<HTMLElement>('.bl-avatar-group-member')];
const count = (g: HTMLElement) => g.querySelector('.bl-avatar-group-count')?.textContent;

describe("AvatarGroup: Bloom's AvatarGroup on the DOM", () => {
  test('a stack: five ringed members, each over the next, pulled left; the rest a +N disc', async () => {
    const g = AvatarGroup(people);
    await flush();
    const shown = members(g);
    expect(shown).toHaveLength(6);
    expect(shown[0]?.style.zIndex).toBe('5');
    expect(shown[1]?.style.marginLeft).toBe('-13px');
    const cell = shown[0]?.firstElementChild as HTMLElement;
    expect(cell.style.borderWidth).toBe('1px');
    expect(cell.style.borderColor).toBe('var(--background)');
    expect((cell.querySelector('.bl-avatar') as HTMLElement).style.width).toBe('30px');
    expect(count(g)).toBe('+2');
  });

  test('a row: apart by its spacing, no ring; initials name its members', async () => {
    const g = m$initials(m$spacing(m$layout(AvatarGroup(people), 'row'), 'xs'));
    await flush();
    const shown = members(g);
    expect(shown[1]?.style.marginLeft).toBe('4px');
    expect((shown[0]?.firstElementChild as HTMLElement).style.borderWidth).toBe('');
    expect(shown[0]?.querySelector('.bl-avatar-initials')?.textContent).toBe('A');
  });

  test('max, total, truncate and the ring colour', async () => {
    const counted = m$total(m$max(AvatarGroup(people), 3), 42);
    const cut = m$overflow(AvatarGroup(people), 'truncate');
    const ringed = m$ringColor(AvatarGroup(people), 'primary');
    await flush();
    expect(count(counted)).toBe('+39');
    expect(count(cut)).toBeUndefined();
    expect(members(cut)).toHaveLength(5);
    expect((members(ringed)[0]?.firstElementChild as HTMLElement).style.borderColor).toBe(
      'var(--primary)',
    );
  });

  test('a shape: its members unringed boxes, each with its ring over its own edge', async () => {
    const g = m$shape(m$size(AvatarGroup(people), 'xl'), 'squircle');
    await flush();
    const cell = members(g)[0]?.firstElementChild as HTMLElement;
    expect(cell.style.borderWidth).toBe('0px');
    expect(cell.style.overflow).toBe('visible');
    expect(cell.querySelector('svg.bl-avatar-ring')).not.toBeNull();
    expect((cell.querySelector('.bl-avatar') as HTMLElement).style.width).toBe('40px');
  });

  test("a cluster's and a conversation's bubbles; an unnamed conversation is hidden", async () => {
    const cluster = m$size(m$layout(AvatarGroup(people), 'cluster'), 64);
    const thread = m$size(m$layout(AvatarGroup(people), 'conversation'), 48);
    const named = m$label(m$layout(AvatarGroup(people), 'conversation'), 'Ana and 6 more');
    await flush();
    expect(cluster.style.width).toBe('64px');
    expect(members(cluster)).toHaveLength(7);
    expect(members(thread)).toHaveLength(4);
    expect(count(thread)).toBeUndefined();
    expect(thread.getAttribute('aria-hidden')).toBe('true');
    expect(named.getAttribute('aria-hidden')).toBeNull();
    expect(named.getAttribute('role')).toBe('img');
  });

  test("the ported geometry is Bloom's, bubble for bubble", () => {
    for (let n = 0; n <= 25; n++) expect(clusterLayout(n)).toEqual(computeClusterLayout(n));
    for (const size of [32, 48, 64])
      for (const ring of [0, 1.5, 2])
        for (let n = 0; n <= 4; n++)
          expect(conversationLayout(n, size, ring)).toEqual(
            computeConversationLayout(n, size, ring),
          );
  });
});
