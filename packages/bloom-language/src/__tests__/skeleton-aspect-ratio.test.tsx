import { Skeleton } from '../primitives';
import { toElement } from '../render';
import { mount } from './support/mount';

describe('Skeleton("box").aspectRatio(r)', () => {
  it('hands Bloom’s box its aspect ratio, its height from its width', () => {
    const root = mount(
      toElement(
        Skeleton('box')
          .frame({ width: 'full' })
          .aspectRatio(16 / 9),
      ),
    );
    const box = root.root.findAll((n) => (n.type as unknown) === 'SkeletonBox')[0];
    expect(box?.props.style).toEqual({ aspectRatio: 16 / 9 });
    expect(box?.props.width).toBe('100%');
  });

  it('a box without one has no style of it', () => {
    const root = mount(toElement(Skeleton('box').frame({ width: 'full' })));
    const box = root.root.findAll((n) => (n.type as unknown) === 'SkeletonBox')[0];
    expect(box?.props.style).toBeUndefined();
  });
});
