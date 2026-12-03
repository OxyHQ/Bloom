/**
 * `toElement(Embed(<X a="b" />))` with no modifiers is the element itself, so a TS consumer
 * that reads a `ReactNode` prop's `props` (Mention's LocalCheckoutPreview `resultIllustration`)
 * sees what TSX gave it. A modifier keeps the language's root around it.
 */
import { createElement, isValidElement } from 'react';
import { Embed } from '../primitives';
import { toElement } from '../render';

function Illustration(props: { name: string }) {
  return createElement('span', null, props.name);
}

describe('toElement of an embedded element', () => {
  it('preserves the React host returned by a DOM-compiled view', () => {
    const element = createElement(Illustration, { name: 'Device', key: 'original' });
    expect(toElement(element)).toBe(element);
    const keyed = toElement(element, 'updated');
    expect(keyed.key).toBe('updated');
    expect(keyed.type).toBe(Illustration);
    expect(keyed.props).toEqual(element.props);
  });

  it('is the element itself, its key kept', () => {
    const element = createElement(Illustration, { name: 'checkoutSuccess' });
    expect(toElement(Embed(element))).toBe(element);
    const keyed = toElement(Embed(element), 'k');
    expect(keyed.key).toBe('k');
    expect((keyed.props as { name: string }).name).toBe('checkoutSuccess');
  });

  it('keeps the root around a modified embed', () => {
    const element = createElement(Illustration, { name: 'a' });
    const drawn = toElement(Embed(element).padding('md'));
    expect(isValidElement(drawn)).toBe(true);
    expect(drawn).not.toBe(element);
  });
});
